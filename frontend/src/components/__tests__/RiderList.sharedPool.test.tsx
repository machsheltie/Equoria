/**
 * RiderList: one shared list of riders for hire (Equoria-cs5sh.7).
 *
 * Owner ruling Q-DESK-873 (2026-12-18): every player sees the same riders for hire. The
 * old contract, private offers of each player's own with a paid Refresh, is gone: the list
 * comes only from GET /riders/free-agents, experienced riders first, filtered and paged
 * by the server.
 *
 * Boundary-level: the real hooks and api-client run; only the network is stubbed (MSW),
 * by a small pool that filters and pages the way the server does. MSW fails any request
 * it has no handler for, and every request is recorded.
 */

import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import RiderList from '../rider/RiderList';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const poolUrl = `${base}/api/v1/riders/free-agents`;
const hireUrl = `${base}/api/v1/riders/free-agents/hire`;

const rider = (
  id: number,
  firstName: string,
  starLevel: string,
  personality: string,
  weeklyRate: number
) => ({
  id,
  firstName,
  lastName: 'Vale',
  name: `${firstName} Vale`,
  personality,
  personalityLabel: personality,
  starLevel,
  bio: null,
  weeklyRate,
});
type Rider = ReturnType<typeof rider>;

// In the server's order: experienced riders first.
const mixedPool = [
  rider(3, 'Mara', 'expert', 'daring', 500),
  rider(1, 'Zoe', 'novice', 'methodical', 200),
  rider(2, 'Abel', 'rookie', 'daring', 100),
];

const requested: string[] = [];
const record = ({ request }: { request: Request }) => {
  requested.push(new URL(request.url).pathname);
};
beforeEach(() => {
  requested.length = 0;
  server.events.on('request:start', record);
});
afterEach(() => server.events.removeListener('request:start', record));

/** Answers as the server does: filters, then one page, with the filtered total. */
function servePool(read: () => Rider[]) {
  const queries: URLSearchParams[] = [];
  server.use(
    http.get(poolUrl, ({ request }) => {
      const query = new URL(request.url).searchParams;
      queries.push(query);
      const matching = read().filter(
        (r) =>
          (!query.has('level') || r.starLevel === query.get('level')) &&
          (!query.has('personality') || r.personality === query.get('personality'))
      );
      const offset = Number(query.get('offset') ?? 0);
      const limit = Number(query.get('limit') ?? 20);
      return HttpResponse.json({
        success: true,
        data: { riders: matching.slice(offset, offset + limit), total: matching.length },
      });
    })
  );
  return queries;
}

const refuseHire = (status: number, code?: string) =>
  http.post(hireUrl, () =>
    HttpResponse.json({ success: false, code, message: 'RAW-SERVER-TEXT leak' }, { status })
  );

function renderList(money = 5000) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider userOverrides={{ money }}>
        <RiderList />
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

const names = () =>
  within(screen.getByTestId('rider-grid'))
    .getAllByRole('heading', { level: 3 })
    .map((h) => h.textContent);

describe('RiderList: the shared list (Equoria-cs5sh.7)', () => {
  it('reads only the shared pool, never the private offers, and has no Refresh button', async () => {
    servePool(() => mixedPool);
    renderList();

    await screen.findByTestId('returning-rider-3');
    expect(requested).toContain('/api/v1/riders/free-agents');
    expect(requested.filter((path) => path.includes('/riders/marketplace'))).toEqual([]);
    expect(screen.queryByRole('button', { name: /refresh/i })).not.toBeInTheDocument();
  });

  it('says that everyone sees the same riders and that a new rider hired is replaced', async () => {
    servePool(() => mixedPool);
    renderList();

    expect(await screen.findByText(/every player sees these same riders/i)).toHaveTextContent(
      /when a new rider is hired, another new one takes their place/i
    );
  });

  it('says that new riders who have waited a week move on each Monday', async () => {
    servePool(() => mixedPool);
    renderList();

    expect(await screen.findByText(/every player sees these same riders/i)).toHaveTextContent(
      /each monday, new riders who have waited a week or more move on and others arrive/i
    );
  });

  it('shows the most stars first, and sorts by name and by rate', async () => {
    servePool(() => mixedPool);
    const user = userEvent.setup();
    renderList();

    await screen.findByTestId('returning-rider-3');
    const sort = screen.getByTestId('sort-select');
    expect(sort).toHaveDisplayValue('Stars (High → Low)');
    expect(names()).toEqual(['Mara Vale', 'Zoe Vale', 'Abel Vale']);
    expect(screen.queryByRole('option', { name: 'Most Experienced' })).not.toBeInTheDocument();

    await user.selectOptions(sort, 'name');
    expect(names()).toEqual(['Abel Vale', 'Mara Vale', 'Zoe Vale']);
    await user.selectOptions(sort, 'rate-asc');
    expect(names()).toEqual(['Abel Vale', 'Zoe Vale', 'Mara Vale']);
    await user.selectOptions(sort, 'rate-desc');
    expect(names()).toEqual(['Mara Vale', 'Zoe Vale', 'Abel Vale']);
  });

  it('asks the server for the chosen level and personality', async () => {
    const queries = servePool(() => mixedPool);
    const user = userEvent.setup();
    renderList();

    await screen.findByTestId('returning-rider-3');
    await user.selectOptions(screen.getByTestId('personality-filter'), 'daring');
    await waitFor(() => expect(names()).toEqual(['Mara Vale', 'Abel Vale']));
    await user.selectOptions(screen.getByTestId('star-level-filter'), 'rookie');
    await waitFor(() => expect(names()).toEqual(['Abel Vale']));

    const last = queries[queries.length - 1];
    expect(last.get('level')).toBe('rookie');
    expect(last.get('personality')).toBe('daring');
    expect(queries[0].has('level')).toBe(false);
    expect(queries[0].has('personality')).toBe(false);
  });

  it('says when nobody fits the filters, and one click shows every rider again', async () => {
    servePool(() => mixedPool);
    const user = userEvent.setup();
    renderList();

    await screen.findByTestId('returning-rider-3');
    await user.selectOptions(screen.getByTestId('star-level-filter'), 'advanced');
    expect(
      await screen.findByText('No rider waiting for hire fits those choices.')
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Show All Riders' }));
    expect(await screen.findByTestId('returning-rider-3')).toBeInTheDocument();
    expect(screen.getByTestId('star-level-filter')).toHaveValue('all');
  });
});

describe('RiderList: Show More (Equoria-cs5sh.7)', () => {
  // 130 riders: one Expert, then Rookies, with the first name of the alphabet last of all.
  const longPool = [
    rider(1, 'Mara', 'expert', 'daring', 500),
    ...Array.from({ length: 128 }, (_, i) =>
      rider(i + 2, `Rider${i + 2}`, 'rookie', 'daring', 100)
    ),
    rider(130, 'Abel', 'rookie', 'daring', 100),
  ];

  it('adds the next page below the first, then goes away', async () => {
    const queries = servePool(() => longPool);
    const user = userEvent.setup();
    renderList();

    expect(await screen.findByText('Showing 100 of 130 riders.')).toBeInTheDocument();
    expect(names()).toHaveLength(100);

    await user.click(screen.getByRole('button', { name: 'Show More' }));

    await waitFor(() => expect(names()).toHaveLength(130));
    expect(queries.map((q) => q.get('offset'))).toEqual(['0', '100']);
    expect(screen.queryByRole('button', { name: 'Show More' })).not.toBeInTheDocument();
  });

  it('sorts the whole list, not only the riders already shown', async () => {
    servePool(() => longPool);
    const user = userEvent.setup();
    renderList();

    await screen.findByText('Showing 100 of 130 riders.');
    await user.selectOptions(screen.getByTestId('sort-select'), 'name');

    await waitFor(() => expect(names()[0]).toBe('Abel Vale'));
    expect(names()).toHaveLength(130);
  });

  it('shows a rider once when the list moved between two pages', async () => {
    let pool = longPool;
    servePool(() => pool);
    const user = userEvent.setup();
    renderList();

    await screen.findByText('Showing 100 of 130 riders.');
    // Someone let an Expert go: every rider moves down one, so page two starts with
    // the rider that ended page one.
    pool = [rider(900, 'Nell', 'expert', 'daring', 500), ...longPool];
    await user.click(screen.getByRole('button', { name: 'Show More' }));

    await waitFor(() => expect(names().length).toBeGreaterThan(100));
    expect(new Set(names()).size).toBe(names().length);
  });

  it('keeps the riders shown when the next page fails, and says so', async () => {
    servePool(() => longPool);
    const user = userEvent.setup();
    renderList();

    await screen.findByText('Showing 100 of 130 riders.');
    server.use(
      http.get(poolUrl, () => HttpResponse.json({ message: 'RAW-SERVER-TEXT' }, { status: 500 }))
    );
    await user.click(screen.getByRole('button', { name: 'Show More' }));

    const failure = await screen.findByTestId('rider-pool-error');
    expect(failure).toHaveTextContent("More riders didn't load.");
    expect(names()).toHaveLength(100);
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();

    servePool(() => longPool);
    await user.click(within(failure).getByRole('button', { name: 'Try Again' }));
    await waitFor(() => expect(names()).toHaveLength(130));
  });

  it('misses nobody when another player hired someone from the first page before Show More', async () => {
    let pool = longPool;
    servePool(() => pool);
    const user = userEvent.setup();
    renderList();

    await screen.findByText('Showing 100 of 130 riders.');
    // An experienced rider goes and nobody takes their place, so every rider moves up one:
    // the first of page two is now the last of page one.
    pool = longPool.slice(1);
    await user.click(screen.getByRole('button', { name: 'Show More' }));

    await waitFor(() => expect(names()).toEqual(pool.map((r) => r.name)));
  });

  it('never keeps a hired rider on screen when Show More is pressed during the reload', async () => {
    let pool = longPool;
    servePool(() => pool);
    const user = userEvent.setup();
    renderList();
    await screen.findByText('Showing 100 of 130 riders.');

    // The reload after the hire is slow; Show More is pressed while it is on its way.
    let letReloadGo = () => {};
    const held = new Promise<void>((resolve) => {
      letReloadGo = resolve;
    });
    let reloading = false;
    server.use(
      http.post(hireUrl, () => {
        pool = longPool.filter((r) => r.id !== 5);
        return HttpResponse.json(
          {
            success: true,
            data: { rider: { id: 5, name: 'Rider5 Vale' }, cost: 100, remainingMoney: 4900 },
          },
          { status: 201 }
        );
      }),
      http.get(poolUrl, async ({ request }) => {
        if (new URL(request.url).searchParams.get('offset') !== '0') return undefined;
        reloading = true;
        await held;
        return undefined; // the pool above answers
      })
    );
    await user.click(screen.getByTestId('returning-rider-5-hire'));
    await screen.findByText('Rider5 Vale has joined your riders.');
    await waitFor(() => expect(reloading).toBe(true));

    await user.click(screen.getByRole('button', { name: /Show More|Loading/ }));
    // Time for a wrongly started second page to arrive before the reload does.
    await new Promise((resolve) => setTimeout(resolve, 100));
    letReloadGo();

    await waitFor(() => expect(screen.queryByTestId('returning-rider-5')).not.toBeInTheDocument());
    await user.click(await screen.findByRole('button', { name: 'Show More' }));
    await waitFor(() => expect(names()).toHaveLength(129));
  });
});

describe('RiderList: another player got there first (Equoria-cs5sh.7)', () => {
  /** Zoe is hired away before this player's click. */
  async function loseZoe(status = 409) {
    let pool = mixedPool;
    servePool(() => pool);
    server.use(refuseHire(status));
    const user = userEvent.setup();
    renderList();
    const hire = await screen.findByTestId('returning-rider-1-hire');
    pool = mixedPool.filter((r) => r.id !== 1);
    await user.click(hire);
    await waitFor(() =>
      expect(requested.filter((p) => p.endsWith('/free-agents'))).toHaveLength(2)
    );
    return user;
  }

  it('says so where the Hire button was, on the same card, after the list reloads', async () => {
    const user = await loseZoe();

    await waitFor(() =>
      expect(screen.queryByTestId('returning-rider-1-hire')).not.toBeInTheDocument()
    );
    // jsdom cannot see the screen, so the place is checked in the page: the whole card still
    // stands where it was, and its last line, the button's place, is the message.
    const card = screen.getByTestId('returning-rider-1');
    expect(within(card).getByTestId('returning-staff-reveals')).toBeInTheDocument();
    const alert = within(card).getByRole('alert');
    expect(alert).toHaveTextContent('Another stable hired that rider a moment ago.');
    expect(card.lastElementChild).toContainElement(alert);
    expect(names()).toEqual(['Mara Vale', 'Zoe Vale', 'Abel Vale']);
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();

    // It belongs to that click: choosing something else clears it.
    await user.selectOptions(screen.getByTestId('sort-select'), 'name');
    expect(screen.queryByTestId('returning-rider-1')).not.toBeInTheDocument();
  });

  it('offers no Hire button beside the refusal when the reloaded list still names the rider', async () => {
    servePool(() => mixedPool);
    server.use(refuseHire(409));
    const user = userEvent.setup();
    renderList();
    await user.click(await screen.findByTestId('returning-rider-1-hire'));

    const card = screen.getByTestId('returning-rider-1');
    expect(await within(card).findByRole('alert')).toHaveTextContent(
      'Another stable hired that rider a moment ago.'
    );
    await waitFor(() =>
      expect(requested.filter((p) => p.endsWith('/free-agents'))).toHaveLength(2)
    );
    // The reload has arrived when the pressed card would offer Hire again.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(within(card).getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByTestId('returning-rider-1-hire')).not.toBeInTheDocument();
    expect(names()).toEqual(['Mara Vale', 'Zoe Vale', 'Abel Vale']);

    // The player's next choice: this rider was let go again, so they can be hired.
    await user.selectOptions(screen.getByTestId('sort-select'), 'name');
    expect(screen.getByTestId('returning-rider-1-hire')).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('gives the keyboard the message when the pressed button goes away', async () => {
    await loseZoe(404);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('That rider has already left the hiring list.');
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
    expect(document.activeElement).toContainElement(alert);
    expect(screen.getByTestId('returning-rider-1')).toContainElement(alert);
  });
});

describe('RiderList: the keyboard after a hire (Equoria-cs5sh.7)', () => {
  it("stands on the rider who took the hired one's place, not on their Hire button", async () => {
    let pool = mixedPool;
    servePool(() => pool);
    server.use(
      http.post(hireUrl, () => {
        pool = mixedPool.filter((r) => r.id !== 1);
        return HttpResponse.json(
          {
            success: true,
            data: { rider: { id: 1, name: 'Zoe Vale' }, cost: 200, remainingMoney: 4800 },
          },
          { status: 201 }
        );
      })
    );
    const user = userEvent.setup();
    renderList();

    (await screen.findByTestId('returning-rider-1-hire')).focus();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(screen.queryByTestId('returning-rider-1')).not.toBeInTheDocument());
    // A second Enter must not hire someone else, so it is the name that has focus.
    expect(screen.getByRole('heading', { name: 'Abel Vale' })).toHaveFocus();
    await user.tab();
    expect(screen.getByTestId('returning-rider-2-hire')).toHaveFocus();
  });
});

describe('RiderList: the news of a hire (Equoria-00yz6)', () => {
  /** This player hires Zoe out of the riders given. */
  async function hireZoe(waiting: Rider[]) {
    let pool = waiting;
    servePool(() => pool);
    server.use(
      http.post(hireUrl, () => {
        pool = waiting.filter((r) => r.id !== 1);
        return HttpResponse.json(
          {
            success: true,
            data: { rider: { id: 1, name: 'Zoe Vale' }, cost: 200, remainingMoney: 4800 },
          },
          { status: 201 }
        );
      })
    );
    const user = userEvent.setup();
    renderList();
    await user.click(await screen.findByTestId('returning-rider-1-hire'));
    await waitFor(() => expect(screen.queryByTestId('returning-rider-1')).not.toBeInTheDocument());
    return user;
  }

  it('stands in the list where the hired card stood, with nothing to press', async () => {
    const user = await hireZoe(mixedPool);

    const slip = screen.getByText('Joined your riders.').parentElement as HTMLElement;
    expect(slip).toHaveTextContent('Zoe Vale');
    expect([...screen.getByTestId('rider-grid').children].indexOf(slip)).toBe(1);
    expect(within(slip).queryByRole('button', { hidden: true })).not.toBeInTheDocument();
    // Screen readers hear the sentence once, from the status line, and never the slip.
    expect(slip).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Zoe Vale has joined your riders.')).toHaveAttribute('role', 'status');

    await user.selectOptions(screen.getByTestId('sort-select'), 'name');
    expect(screen.queryByText('Joined your riders.')).not.toBeInTheDocument();
  });

  it('is still there when the hired rider was the last one waiting', async () => {
    await hireZoe(mixedPool.filter((r) => r.id === 1));

    expect(within(screen.getByTestId('rider-grid')).getByText('Joined your riders.')).toBeVisible();
    expect(screen.queryByText('No Riders Available')).not.toBeInTheDocument();
  });
});

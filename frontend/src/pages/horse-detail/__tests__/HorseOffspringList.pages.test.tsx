/**
 * The Progeny tab, 24 foals at a time, each with what it went on to do (Equoria-vdsgk.2;
 * design of 2026-12-22, sections 3 and 6).
 *
 * Real list and hooks; the server is answered by MSW at the HTTP boundary.
 */

import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import HorseOffspringList from '../HorseOffspringList';
import { HorseVisitContext } from '../horseVisitContext';
import type { Horse } from '../HorseDetailPageTypes';
import type { HorseVisit } from '@/lib/api/studs';
import { server } from '@/test/msw/server';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const horse = { id: 41, name: 'Starlit Meadow' } as unknown as Horse;

const foals = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({
    id: 100 + from + i,
    name: `Foal ${from + i}`,
  }));

/** The owner's first page, answered as the server sends it. */
const firstPage = (data: { id: number; name: string }[], total: number, cursor: string | null) =>
  http.get(`${base}/api/v1/horses/41/offspring`, () =>
    HttpResponse.json({
      success: true,
      data,
      total,
      pageInfo: { hasMore: cursor !== null, nextCursor: cursor },
    })
  );

const laterPage = (answer: () => Response | Promise<Response>) =>
  http.get(`${base}/api/v1/horses/41/visit/offspring`, answer);

const lastOfTwentyFive = () =>
  HttpResponse.json({
    success: true,
    data: foals(25, 25),
    total: 25,
    pageInfo: { hasMore: false, nextCursor: null },
  });

/** Records which foals each honors request asked about. */
function honors(rows: object[] = []) {
  const asked: number[][] = [];
  server.use(
    http.get(`${base}/api/v1/horses/41/progeny-honors`, ({ request }) => {
      asked.push(new URL(request.url).searchParams.get('foals')!.split(',').map(Number));
      return HttpResponse.json({ success: true, data: { foals: rows } });
    })
  );
  return asked;
}

function renderList(visit: HorseVisit | null = null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <HorseVisitContext.Provider value={visit}>
          <HorseOffspringList horse={horse} />
        </HorseVisitContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const moreButton = () => screen.queryByRole('button', { name: 'Show more foals' });
const names = () => screen.getAllByRole('link').map((link) => link.textContent);

describe('the Progeny tab shows 24 foals at a time', () => {
  it('shows 24, then all 25, moves focus to the 25th and asks honors for just the new one', async () => {
    let cursorAsked: string | null = null;
    server.use(
      firstPage(foals(1, 24), 25, 'c1:next'),
      http.get(`${base}/api/v1/horses/41/visit/offspring`, ({ request }) => {
        cursorAsked = new URL(request.url).searchParams.get('cursor');
        return lastOfTwentyFive();
      })
    );
    const asked = honors();
    const user = userEvent.setup();
    renderList();

    await screen.findByRole('link', { name: 'Foal 24' });
    expect(names()).toHaveLength(24);
    expect(screen.getByRole('status')).toHaveTextContent('Showing 24 of 25 foals');
    await waitFor(() => expect(asked).toHaveLength(1));

    await user.click(moreButton()!);

    const last = await screen.findByRole('link', { name: 'Foal 25' });
    await waitFor(() => expect(last).toHaveFocus());
    expect(cursorAsked).toBe('c1:next');
    expect(names()).toEqual(foals(1, 25).map((foal) => foal.name));
    expect(screen.getByRole('status')).toHaveTextContent('Showing 25 of 25 foals');
    expect(moreButton()).not.toBeInTheDocument();
    await waitFor(() => expect(asked).toEqual([foals(1, 24).map((f) => f.id), [125]]));
  });

  it('has no button and no count for a family of 24', async () => {
    server.use(firstPage(foals(1, 24), 24, null));
    honors();
    renderList();

    await screen.findByRole('link', { name: 'Foal 24' });
    expect(moreButton()).not.toBeInTheDocument();
    expect(screen.queryByText(/Showing \d+ of/)).not.toBeInTheDocument();
  });

  it('cannot be pressed twice while the next foals load', async () => {
    let calls = 0;
    server.use(
      firstPage(foals(1, 24), 25, 'c1:next'),
      laterPage(async () => {
        calls += 1;
        await delay(80);
        return lastOfTwentyFive();
      })
    );
    honors();
    const user = userEvent.setup();
    renderList();

    await screen.findByRole('link', { name: 'Foal 24' });
    const button = moreButton()!;
    await user.click(button);
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await user.click(button);

    await screen.findByRole('link', { name: 'Foal 25' });
    expect(calls).toBe(1);
  });

  it('keeps the names when the next foals do not load, and Try Again asks again', async () => {
    let calls = 0;
    server.use(
      firstPage(foals(1, 24), 25, 'c1:next'),
      laterPage(() => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ success: false, message: 'boom' }, { status: 500 })
          : lastOfTwentyFive();
      })
    );
    honors();
    const user = userEvent.setup();
    renderList();

    await screen.findByRole('link', { name: 'Foal 24' });
    await user.click(moreButton()!);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("More foals didn't load.");
    expect(names()).toHaveLength(24);
    expect(moreButton()).not.toBeInTheDocument();
    const retry = within(alert).getByRole('button', { name: 'Try Again' });
    await waitFor(() => expect(retry).toHaveFocus());

    await user.click(retry);

    const last = await screen.findByRole('link', { name: 'Foal 25' });
    await waitFor(() => expect(last).toHaveFocus());
    expect(calls).toBe(2);
    expect(screen.queryByText("More foals didn't load.")).not.toBeInTheDocument();
  });

  it('gives a visitor the first page from the visit and the rest the same way', async () => {
    server.use(laterPage(lastOfTwentyFive));
    honors();
    const user = userEvent.setup();
    renderList({
      offspring: foals(1, 24),
      offspringTotal: 25,
      offspringNextCursor: 'c1:next',
    } as unknown as HorseVisit);

    expect(screen.getByRole('status')).toHaveTextContent('Showing 24 of 25 foals');
    await user.click(moreButton()!);

    expect(await screen.findByRole('link', { name: 'Foal 25' })).toHaveAttribute(
      'href',
      '/horses/125'
    );
  });
});

describe('each foal is followed by what it went on to do', () => {
  const rows = [
    {
      id: 101,
      hallOfFame: true,
      conformationTitle: 'Noteworthy',
      result: {
        event: 'Championship',
        showType: 'ridden',
        discipline: 'Dressage',
        placement: 1,
        showName: 'Dressage Championship',
        date: '2027-03-08T08:10:00.000Z',
        moreTitles: 2,
      },
    },
  ];

  it("puts the words after the foal's name, which alone is the link's name", async () => {
    server.use(firstPage(foals(1, 2), 2, null));
    honors(rows);
    renderList();

    const link = await screen.findByRole('link', { name: 'Foal 1' });
    await screen.findByText('Hall of Fame · Conformation title: Noteworthy');
    expect(link).toHaveAccessibleName('Foal 1');
    expect(link).toHaveAccessibleDescription(
      'Hall of Fame · Conformation title: Noteworthy Won the Dressage Championship, March 8, 2027, and two more titles'
    );
    // A foal with nothing notable is just its name.
    expect(screen.getByRole('link', { name: 'Foal 2' })).not.toHaveAttribute('aria-describedby');
  });

  it('says once that it is looking, with the names already usable', async () => {
    server.use(
      firstPage(foals(1, 2), 2, null),
      http.get(`${base}/api/v1/horses/41/progeny-honors`, async () => {
        await delay(80);
        return HttpResponse.json({ success: true, data: { foals: rows } });
      })
    );
    renderList();

    expect(await screen.findByRole('link', { name: 'Foal 2' })).toBeInTheDocument();
    expect(screen.getAllByText('Looking up what they went on to do')).toHaveLength(1);

    await screen.findByText('Hall of Fame · Conformation title: Noteworthy');
    expect(screen.queryByText('Looking up what they went on to do')).not.toBeInTheDocument();
  });

  it('keeps the names when the lookup fails, and Try Again really asks again', async () => {
    let calls = 0;
    server.use(
      firstPage(foals(1, 2), 2, null),
      http.get(`${base}/api/v1/horses/41/progeny-honors`, () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ success: false, message: 'boom' }, { status: 500 })
          : HttpResponse.json({ success: true, data: { foals: rows } });
      })
    );
    const user = userEvent.setup();
    renderList();

    expect(
      await screen.findByText("We couldn't look up what these foals went on to do.")
    ).toBeInTheDocument();
    expect(names()).toEqual(['Foal 1', 'Foal 2']);

    await user.click(screen.getByRole('button', { name: 'Try Again' }));

    expect(
      await screen.findByText('Hall of Fame · Conformation title: Noteworthy')
    ).toBeInTheDocument();
    expect(calls).toBe(2);
    expect(screen.queryByText(/couldn't look up/)).not.toBeInTheDocument();
  });
});

describe('when the lookup of what the foals went on to do fails', () => {
  const failingHonors = http.get(`${base}/api/v1/horses/41/progeny-honors`, () =>
    HttpResponse.json({ success: false, message: 'boom' }, { status: 500 })
  );

  it('speaks of one foal when there is only one', async () => {
    server.use(firstPage(foals(1, 1), 1, null), failingHonors);
    renderList();

    expect(
      await screen.findByText("We couldn't look up what this foal went on to do.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/these foals/)).not.toBeInTheDocument();
  });

  it('says so in a status region that was on the page before the words', async () => {
    server.use(
      firstPage(foals(1, 2), 2, null),
      http.get(`${base}/api/v1/horses/41/progeny-honors`, async () => {
        await delay(80);
        return HttpResponse.json({ success: false, message: 'boom' }, { status: 500 });
      })
    );
    renderList();

    await screen.findByRole('link', { name: 'Foal 2' });
    const region = screen.getByRole('status');
    expect(region).toBeEmptyDOMElement();

    await waitFor(() =>
      expect(region).toHaveTextContent("We couldn't look up what these foals went on to do.")
    );
  });

  it('keeps the keyboard in the list when Try Again is pressed', async () => {
    server.use(firstPage(foals(1, 2), 2, null), failingHonors);
    const user = userEvent.setup();
    renderList();

    await user.click(await screen.findByRole('button', { name: 'Try Again' }));

    expect(screen.getByRole('link', { name: 'Foal 1' })).toHaveFocus();
  });
});

describe('changing horse while more foals load', () => {
  it("shows only the new horse's foals and leaves the keyboard alone", async () => {
    let answered = false;
    server.use(
      firstPage(foals(1, 24), 25, 'c1:next'),
      laterPage(async () => {
        await delay(80);
        answered = true;
        return lastOfTwentyFive();
      }),
      http.get(`${base}/api/v1/horses/42/offspring`, () =>
        HttpResponse.json({
          success: true,
          data: [{ id: 900, name: 'Other Foal' }],
          total: 1,
          pageInfo: { hasMore: false, nextCursor: null },
        })
      )
    );
    honors();
    const user = userEvent.setup();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const page = (shown: Horse) => (
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <HorseOffspringList horse={shown} />
        </MemoryRouter>
      </QueryClientProvider>
    );
    const { rerender } = render(page(horse));

    await screen.findByRole('link', { name: 'Foal 24' });
    await user.click(moreButton()!);
    rerender(page({ id: 42, name: 'Second Horse' } as unknown as Horse));

    await screen.findByRole('link', { name: 'Other Foal' });
    await waitFor(() => expect(answered).toBe(true));
    await delay(30);
    expect(names()).toEqual(['Other Foal']);
    expect(document.body).toHaveFocus();
  });
});

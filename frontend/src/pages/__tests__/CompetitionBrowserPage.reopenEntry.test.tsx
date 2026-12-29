/**
 * Equoria-xtbj5: the ridden entry window opened again after an entry, with an
 * Active barn, and while it is still reading. Real page and hooks; only the
 * network is stubbed.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, delay, http } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import CompetitionBrowserPage from '../CompetitionBrowserPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const closes = new Date(Date.now() + 3 * 24 * 3_600_000).toISOString();
const entered = 'This horse is already entered in this show.';
const noRider = 'This horse needs an assigned rider to enter.';
const silverbrook = 'Silverbrook Dressage Cup';
const ashford = 'Ashford Dressage Cup';

/** The verdict on one horse; no reason means it can enter. */
const verdict = (horseId: number, reason: string | null = null, offered = true) => ({
  horseId,
  offered,
  eligible: reason === null,
  reason,
});

const show = (id: number, name: string) => ({
  id,
  name,
  discipline: 'Dressage',
  showType: 'ridden',
  runDate: closes,
  closeDate: closes,
  prizePool: 100,
  entryFee: 0,
  status: 'open',
});

const entryList = (showId: number, horses: ReturnType<typeof verdict>[], wait = 0) =>
  http.get(`${base}/api/v1/competition/show/${showId}/entry-options`, async () => {
    await delay(wait);
    return HttpResponse.json({ success: true, data: { show: { id: showId }, horses } });
  });

const entryAccepted = http.post(`${base}/api/v1/competition/enter`, () =>
  HttpResponse.json({ success: true, data: { entryId: 9, horseId: 1, showId: 1, entryFee: 0 } })
);
const entryRefused = http.post(`${base}/api/v1/competition/enter`, () =>
  HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 400 })
);

const activeBarn = (horses: { id: number; name: string }[]) =>
  http.get(`${base}/api/v1/custom-barns`, () =>
    HttpResponse.json({
      success: true,
      data: {
        slots: 1,
        horses: [],
        barns: [{ id: 5, name: 'North Barn', isActive: true, horses }],
      },
    })
  );

function renderPage(url = '/competitions') {
  server.use(
    http.get(`${base}/api/v1/competition`, () =>
      HttpResponse.json({ success: true, data: [show(1, silverbrook), show(2, ashford)] })
    )
  );
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={[url]}>
          <CompetitionBrowserPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return userEvent.setup();
}

type User = ReturnType<typeof userEvent.setup>;

async function openWindow(user: User, name: string) {
  const panel = await screen.findByTestId('ridden-tab-panel');
  await user.click(await within(panel).findByText(name));
  return within(await screen.findByTestId('competition-detail-modal'));
}

const horsePicker = () => screen.getByTestId('competition-entry-horse-select');
const enterButton = () => screen.getByTestId('enter-competition-button');
const windowGone = () =>
  waitFor(() => expect(screen.queryByTestId('competition-detail-modal')).not.toBeInTheDocument());

describe('the ridden entry window opened again', () => {
  it('moves to the next horse that can enter after an entry', async () => {
    server.use(entryList(1, [verdict(1), verdict(2)]), entryAccepted);
    const user = renderPage();
    await openWindow(user, silverbrook);
    await waitFor(() => expect(enterButton()).toBeEnabled());
    expect(horsePicker()).toHaveValue('1');
    server.use(entryList(1, [verdict(1, entered), verdict(2)]));
    await user.click(enterButton());
    await windowGone();

    await openWindow(user, silverbrook);
    await waitFor(() => expect(horsePicker()).toHaveValue('2'));
    expect(enterButton()).toBeEnabled();
    expect(screen.queryByTestId('competition-entry-reason')).not.toBeInTheDocument();
  });

  it('moves to a horse that can enter after a refused entry is closed', async () => {
    server.use(entryList(1, [verdict(1), verdict(2)]), entryRefused);
    const user = renderPage();
    await openWindow(user, silverbrook);
    await waitFor(() => expect(enterButton()).toBeEnabled());
    server.use(entryList(1, [verdict(1, noRider), verdict(2)]));
    await user.click(enterButton());
    expect(await screen.findByTestId('competition-entry-reason')).toHaveTextContent(noRider);
    expect(horsePicker()).toHaveValue('1');
    await user.keyboard('{Escape}');
    await windowGone();

    await openWindow(user, silverbrook);
    await waitFor(() => expect(horsePicker()).toHaveValue('2'));
    expect(enterButton()).toBeEnabled();
  });

  it('lets go of a linked horse only at the show it has just entered', async () => {
    server.use(
      entryList(1, [verdict(1), verdict(2)]),
      entryList(2, [verdict(1), verdict(2, noRider)]),
      entryAccepted
    );
    const user = renderPage('/competitions?horseId=2');
    await openWindow(user, silverbrook);
    await waitFor(() => expect(enterButton()).toBeEnabled());
    expect(horsePicker()).toHaveValue('2');
    server.use(entryList(1, [verdict(1), verdict(2, entered)]));
    await user.click(enterButton());
    await windowGone();

    await openWindow(user, silverbrook);
    await waitFor(() => expect(horsePicker()).toHaveValue('1'));
    await user.keyboard('{Escape}');
    await windowGone();

    await openWindow(user, ashford);
    expect(await screen.findByTestId('competition-entry-reason')).toHaveTextContent(noRider);
    expect(horsePicker()).toHaveValue('2');
  });
});

describe('the ridden entry window with an Active barn', () => {
  it('names the barn when none of its horses can enter', async () => {
    server.use(
      activeBarn([{ id: 1, name: 'Storm Runner' }]),
      entryList(1, [verdict(1, noRider), verdict(2, null, false)])
    );
    const dialog = await openWindow(renderPage(), silverbrook);
    expect(
      await dialog.findByText(
        'No horse in North Barn, your Active barn, can enter this show. The list says why for each one.'
      )
    ).toBeInTheDocument();
    expect(dialog.queryByText(/None of your horses/)).not.toBeInTheDocument();
    expect(horsePicker()).toHaveValue('');
    expect(enterButton()).toBeDisabled();
  });

  it('still says it is the Active barn when the barns did not load', async () => {
    server.use(
      http.get(`${base}/api/v1/custom-barns`, () =>
        HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 500 })
      ),
      entryList(1, [verdict(1, noRider), verdict(2, null, false)])
    );
    const dialog = await openWindow(renderPage(), silverbrook);
    expect(
      await dialog.findByText(
        'No horse in your Active barn can enter this show. The list says why for each one.'
      )
    ).toBeInTheDocument();
    expect(dialog.queryByText(/None of your horses/)).not.toBeInTheDocument();
  });
});

describe('what the ridden entry window says while it reads', () => {
  it('puts the answer in the live region that said it was checking', async () => {
    server.use(entryList(1, [verdict(1, noRider), verdict(2, noRider)], 300));
    await openWindow(renderPage(), silverbrook);
    const region = (await screen.findByTestId('competition-entry-checking')).closest(
      '[role="status"]'
    );
    await waitFor(() =>
      expect(screen.queryByTestId('competition-entry-checking')).not.toBeInTheDocument()
    );
    expect(region).toBeInTheDocument();
    expect(region).toHaveTextContent('None of your horses can enter this show.');
  });

  it('does not ask for a first horse while the horses are loading', async () => {
    server.use(
      http.get(`${base}/api/v1/horses`, async () => {
        await delay(1500);
        return HttpResponse.json({
          success: true,
          pageInfo: { hasMore: false, nextCursor: null },
          data: [],
        });
      }),
      entryList(1, [])
    );
    const dialog = await openWindow(renderPage(), silverbrook);
    expect(dialog.getByText('Your horses are still loading.')).toBeInTheDocument();
    expect(dialog.queryByText(/^Add a horse to your stable/)).not.toBeInTheDocument();
    expect(await dialog.findByText(/^Add a horse to your stable/)).toBeInTheDocument();
  });

  it('says so when the horses did not load', async () => {
    server.use(
      http.get(`${base}/api/v1/horses`, () =>
        HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 500 })
      ),
      entryList(1, [])
    );
    const dialog = await openWindow(renderPage(), silverbrook);
    expect(await dialog.findByText('Your horses did not load.')).toBeInTheDocument();
    expect(dialog.queryByText(/^Add a horse to your stable/)).not.toBeInTheDocument();
  });
});

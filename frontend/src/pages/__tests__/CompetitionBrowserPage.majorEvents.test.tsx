/**
 * The Arena's Qualifiers & Championships tab (Equoria-3siaj.6): when it is there, how a link to it
 * behaves, and the entry window it opens. Real page and hooks; only the network is stubbed.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, delay, http } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { applyCompetitionFilters } from '@/lib/utils/competition-filters';
import { MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import CompetitionBrowserPage from '../CompetitionBrowserPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const url = `${base}/api/v1/competition/major-events`;
const requirement = 'For horses with the Prestige rank Accomplished in Dressage.';
const prizeNote = 'All the entry fees go to the placed horses, shared 50, 30 and 20.';
const eventName = 'Dressage Championship, week of February 1, 2027';
const reason = 'This horse needs the Prestige rank Accomplished in Dressage.';

const program = (entered: string[] = []) => ({
  weeks: [
    {
      closesAt: '2027-02-08T05:45:00.000Z',
      runsOn: '2027-02-08T05:00:00.000Z',
      entriesOpen: true,
      lines: [
        {
          competition: 'Dressage',
          showType: 'ridden',
          events: [
            {
              showId: 11,
              name: eventName,
              kind: 'Championship',
              rank: 'Accomplished',
              requirement,
              entryFee: 250,
              prizeNote,
              levelMin: 1,
              levelMax: 999,
              entries: 12,
              enteredHorses: entered,
              horsesWithRank: 1,
              rankedHorseIds: [2],
              rankedElsewhere: 0,
            },
          ],
        },
      ],
    },
  ],
  next: [],
  activeBarn: null,
  horses: [{ id: 2, name: 'Midnight Dream' }],
});
const answer = (data: object) => http.get(url, () => HttpResponse.json({ success: true, data }));

function renderPage(path = '/competitions') {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <CompetitionBrowserPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return userEvent.setup();
}

const majorTab = () => screen.queryByRole('tab', { name: 'Qualifiers & Championships' });

describe('the tab', () => {
  it('is not there while nothing is set or open', async () => {
    renderPage();
    expect(await screen.findByTestId('ridden-tab-panel')).toBeInTheDocument();
    expect(majorTab()).not.toBeInTheDocument();
  });

  it('is there when a week is open', async () => {
    server.use(answer(program()));
    const user = renderPage();
    await user.click(await screen.findByRole('tab', { name: 'Qualifiers & Championships' }));
    expect(await screen.findByTestId('major-event-11')).toBeInTheDocument();
  });

  it('is there when only the next opening is known, and when the read failed', async () => {
    server.use(http.get(url, () => HttpResponse.json({ success: false }, { status: 500 })));
    const user = renderPage();
    await user.click(await screen.findByRole('tab', { name: 'Qualifiers & Championships' }));
    server.use(
      answer({
        weeks: [],
        next: [
          {
            kind: 'Qualifier',
            rank: 'Recognized',
            entryFee: 100,
            opensOn: '2027-02-08T05:00:00.000Z',
            opensOvernight: false,
          },
        ],
      })
    );
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByText('The next Qualifiers open Monday, February 8.')
    ).toBeInTheDocument();
    expect(majorTab()).toBeInTheDocument();
  });

  it('a link to it waits for the answer', async () => {
    server.use(
      http.get(url, async () => {
        await delay(150);
        return HttpResponse.json({ success: true, data: program() });
      })
    );
    renderPage('/competitions?tab=major');
    expect(screen.getByRole('status', { name: /Loading the program/ })).toBeInTheDocument();
    expect(await screen.findByTestId('major-event-11')).toBeInTheDocument();
  });

  it('a link to an empty program shows the Ridden shows', async () => {
    renderPage('/competitions?tab=major');
    expect(await screen.findByTestId('ridden-tab-panel')).toBeInTheDocument();
    expect(majorTab()).not.toBeInTheDocument();
  });
});

describe('the entry window of a major event', () => {
  const horse = (horseId: number, name: string, eligible: boolean) => ({
    horseId,
    name,
    alreadyEntered: false,
    eligible,
    code: eligible ? null : 'prestigeRankRequired',
    reason: eligible ? null : reason,
    rider: null,
    groom: null,
  });

  it('says what it asks for and how it pays, with the fee on the button, and enters', async () => {
    let entered = false;
    server.use(
      http.get(url, () =>
        HttpResponse.json({ success: true, data: program(entered ? ['Midnight Dream'] : []) })
      ),
      http.get(`${base}/api/v1/competition/show/11/entry-options`, () =>
        HttpResponse.json({
          success: true,
          data: {
            show: { id: 11 },
            horses: [horse(1, 'Storm Runner', false), horse(2, 'Midnight Dream', true)],
          },
        })
      ),
      http.get(`${base}/api/v1/competition/show/11/entries`, () =>
        HttpResponse.json({ success: true, show: { id: 11 }, entryCount: 0, entries: [] })
      ),
      http.post(`${base}/api/v1/competition/enter`, () => {
        entered = true;
        return HttpResponse.json({ success: true, data: { entryId: 101 } });
      })
    );
    const user = renderPage('/competitions?tab=major');
    await user.click(
      await screen.findByRole('button', { name: 'Choose a horse for the Dressage Championship' })
    );
    const dialog = within(await screen.findByTestId('competition-detail-modal'));
    expect(dialog.getByTestId('competition-detail-modal-title')).toHaveTextContent(eventName);
    expect(dialog.getByTestId('show-level')).toHaveTextContent('Every level');
    expect(dialog.getByTestId('show-requirement')).toHaveTextContent(requirement);
    expect(dialog.getByTestId('competition-prize-pool')).toHaveTextContent(prizeNote);
    expect(dialog.getByTestId('competition-prize-pool')).not.toHaveTextContent('None');

    const button = dialog.getByRole('button', { name: 'Enter for 250 EQ' });
    await waitFor(() => expect(button).toBeEnabled());
    const refused = dialog.getByRole('option', { name: /Storm Runner/ });
    expect(refused).toBeDisabled();
    expect(refused).toHaveTextContent(reason);
    await user.click(button);
    expect(await screen.findByText('Entered: Midnight Dream.')).toBeInTheDocument();
  });
});

describe('the entry window while a barn is Active', () => {
  const barns = (stabled: Array<{ id: number }>) =>
    http.get(`${base}/api/v1/custom-barns`, () =>
      HttpResponse.json({
        success: true,
        data: {
          slots: 1,
          horses: [],
          barns: [{ id: 5, name: 'Youngsters', isActive: true, horses: stabled }],
        },
      })
    );
  const options = (horses: object[]) =>
    http.get(`${base}/api/v1/competition/show/11/entry-options`, () =>
      HttpResponse.json({ success: true, data: { show: { id: 11 }, horses } })
    );
  const field = http.get(`${base}/api/v1/competition/show/11/entries`, () =>
    HttpResponse.json({ success: true, show: { id: 11 }, entryCount: 0, entries: [] })
  );
  const verdict = (horseId: number, offered: boolean) => ({
    horseId,
    offered,
    eligible: true,
    code: null,
    reason: null,
  });
  const openWindow = async () => {
    const user = renderPage('/competitions?tab=major');
    await user.click(
      await screen.findByRole('button', { name: 'Choose a horse for the Dressage Championship' })
    );
    return within(await screen.findByTestId('competition-detail-modal'));
  };

  it('offers the horses the server offers, whatever the page read of the barns before', async () => {
    server.use(
      answer(program()),
      barns([{ id: 1 }]),
      field,
      options([verdict(1, false), verdict(2, true)])
    );
    const dialog = await openWindow();
    expect(await dialog.findByRole('option', { name: 'Midnight Dream' })).toBeInTheDocument();
    await waitFor(() =>
      expect(dialog.queryByRole('option', { name: 'Storm Runner' })).not.toBeInTheDocument()
    );
  });

  it('names the barn when it is empty, and does not ask for a first horse', async () => {
    server.use(
      answer(program()),
      barns([]),
      field,
      options([verdict(1, false), verdict(2, false)])
    );
    const dialog = await openWindow();
    expect(
      await dialog.findByText('Your Active barn, Youngsters, has no horses to enter.')
    ).toBeInTheDocument();
    expect(dialog.queryByText(/^Add a horse to your stable/)).not.toBeInTheDocument();
  });
});

describe('a major event among the Ridden shows', () => {
  it('its card says what it asks for and how it pays', async () => {
    server.use(
      http.get(`${base}/api/v1/competition`, () =>
        HttpResponse.json({
          success: true,
          data: [
            {
              id: 11,
              name: eventName,
              discipline: 'Dressage',
              showType: 'ridden',
              date: '2027-02-08T05:45:00.000Z',
              prizePool: 0,
              entryFee: 250,
              requirement,
              prizeNote,
            },
          ],
        })
      )
    );
    renderPage();
    const card = within(await screen.findByTestId('competition-card'));
    expect(card.getByText(requirement)).toBeInTheDocument();
    expect(card.getByTestId('competition-prize')).toHaveTextContent(prizeNote);
  });

  it('"No prize" leaves it out and keeps an ordinary free show', () => {
    const shows = [
      { discipline: 'Dressage', entryFee: 250, prizePool: 0, prizeNote },
      { discipline: 'Dressage', entryFee: 0, prizePool: 0 },
    ];
    const filters = {
      discipline: 'all',
      dateRange: 'all',
      entryFee: 'all',
      prize: 'none',
    } as const;
    expect(applyCompetitionFilters(shows, filters)).toEqual([shows[1]]);
  });
});

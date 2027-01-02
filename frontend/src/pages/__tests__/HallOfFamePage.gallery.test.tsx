/**
 * The Hall of Fame as a gallery at night (Equoria-r7nhc.5; Q-DESK-1035 A): the newest
 * horse in the arch, the ballot board, the eight before it on the wall, and every
 * earlier horse on the roll, in every state the page can be in.
 *
 * Real page + real hooks + real apiClient; MSW only at the HTTP boundary.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { readyCatalog, storedCrest } from '@/components/crest/__tests__/crestFixture';
import type { HallOfFameData, HallOfFameInductee, HallOfFameRound } from '@/lib/api/hallOfFame';
import { MemoryRouter } from '@/test/utils';
import { server } from '@/test/msw/server';
import HallOfFamePage from '../HallOfFamePage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const path = `${base}/api/v1/hall-of-fame`;
const emptyLine = 'No one has earned the right to be in the Hall of Fame yet.';
const noVoteLine = /No horses are up for a vote this week\./;
const voteLink = { name: "Go to this week's vote" };

/** One horse a week, newest first, as the server sends them: 701 is the newest. */
function inductees(count: number): HallOfFameInductee[] {
  const newest = Date.parse('2026-11-01T05:13:00.000Z');
  return Array.from({ length: count }, (_, i) => ({
    horseId: 701 + i,
    horseName: `Horse ${i + 1}`,
    breedName: 'Friesian',
    ownerName: 'june',
    imageUrl: null,
    inductedAt: new Date(newest - i * 7 * 24 * 60 * 60 * 1000).toISOString(),
  }));
}

const round: HallOfFameRound = {
  roundId: 9,
  isRunoff: false,
  endsAt: '2026-11-08T05:00:00.000Z',
  myVoteCandidateId: null,
  nominees: ['Old Lantern', 'Silver Bough'].map((horseName, i) => ({
    candidateId: i + 1,
    horseId: 501 + i,
    horseName,
    breedName: 'Arabian',
    ownerName: 'rowan',
    imageUrl: null,
  })),
};

/** What the server holds: each test changes it the way the real server would. */
function serveHall(data: Partial<HallOfFameData> = {}, failReads = false) {
  const held = { rounds: [] as HallOfFameRound[], inductees: inductees(0), ...data, failReads };
  server.use(
    http.get(path, () =>
      held.failReads
        ? HttpResponse.json({ success: false, message: 'boom' }, { status: 500 })
        : HttpResponse.json({
            success: true,
            data: { rounds: held.rounds, inductees: held.inductees },
          })
    )
  );
  return held;
}

function onVote(answer: () => Response | Promise<Response>) {
  server.use(http.post(`${path}/votes`, answer));
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/hall-of-fame']}>
        <HallOfFamePage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { readAgain: () => act(() => client.invalidateQueries()) };
}

const title = () => screen.getByRole('heading', { level: 1, name: 'Hall of Fame' });
const horsesIn = (name: string) => {
  const part = screen.queryByRole('region', { name });
  return part ? within(part).getAllByTestId(/^hof-inductee-/).length : 0;
};

describe('the Hall of Fame gallery', () => {
  it('shows the lit arch and says what it is doing while the Hall is read', async () => {
    serveHall();
    renderPage();

    expect(title()).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Hall of Fame Horses' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Opening the Hall of Fame' })).toBeInTheDocument();
    expect(screen.queryByText(emptyLine)).toBeNull();

    expect(await screen.findByText(emptyLine)).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Opening the Hall of Fame' })).toBeNull();
  });

  it('empty: the arch and the board only, and no link to a vote there is not', async () => {
    serveHall();
    renderPage();

    expect(await screen.findByText(noVoteLine)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Nominees' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Along the Wall' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'The Roll' })).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it.each([
    [1, 0, 0],
    [2, 1, 0],
    [9, 8, 0],
    [10, 8, 1],
    [70, 8, 61],
  ])('%i horses: one in the arch, %i on the wall, %i on the roll', async (count, wall, roll) => {
    serveHall({ inductees: inductees(count) });
    renderPage();
    await screen.findByTestId('hof-inductee-701');

    expect(horsesIn('Hall of Fame Horses')).toBe(1);
    expect(horsesIn('Along the Wall')).toBe(wall);
    expect(horsesIn('The Roll')).toBe(roll);
    const ids = screen.getAllByTestId(/^hof-inductee-/).map((horse) => horse.dataset.testid);
    expect(new Set(ids).size).toBe(count);
  });

  it('takes the keyboard from the title down: vote link, arch, nominees, wall, roll', async () => {
    serveHall({ rounds: [round], inductees: inductees(70) });
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId('hof-inductee-701');

    const stops: (string | null)[] = [];
    for (let i = 0; i < 15; i += 1) {
      await user.tab();
      const stop = document.activeElement;
      stops.push(stop?.getAttribute('aria-label') ?? stop?.textContent ?? null);
    }

    expect(stops).toEqual([
      "Go to this week's vote",
      'Horse 1',
      'Old Lantern',
      'Vote for Old Lantern',
      'Silver Bough',
      'Vote for Silver Bough',
      ...Array.from({ length: 9 }, (_, i) => `Horse ${i + 2}`),
    ]);
  });

  it('opens an earlier year of the roll', async () => {
    serveHall({ inductees: inductees(70) });
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId('hof-inductee-701');

    const roll = within(screen.getByRole('region', { name: 'The Roll' }));
    expect(roll.getByRole('heading', { name: '2026' })).toBeInTheDocument();
    const earlier = roll.getByText('2025').closest('summary') as HTMLElement;
    const oldest = screen.getByText('Horse 70');
    expect(oldest).not.toBeVisible();

    await user.click(earlier);
    expect(oldest).toBeVisible();
  });

  it('links to the vote, and the heading there can take the keyboard', async () => {
    serveHall({ rounds: [round] });
    renderPage();

    const link = await screen.findByRole('link', voteLink);
    const target = document.querySelector(link.getAttribute('href') as string) as HTMLElement;
    expect(target).toBe(screen.getByRole('heading', { name: 'Nominees' }));
    target.focus();
    expect(target).toHaveFocus();
  });

  it('votes by keyboard, and the focus goes to "Your vote"', async () => {
    const held = serveHall({ rounds: [round], inductees: inductees(2) });
    onVote(() => {
      held.rounds = [{ ...round, myVoteCandidateId: 1 }];
      return HttpResponse.json(
        { success: true, data: { id: 1, roundId: 9, candidateId: 1 } },
        { status: 201 }
      );
    });
    const user = userEvent.setup();
    renderPage();

    (await screen.findByRole('button', { name: 'Vote for Old Lantern' })).focus();
    await user.keyboard('{Enter}');

    const mine = await screen.findByText('Your vote');
    await waitFor(() => expect(mine).toHaveFocus());
    expect(screen.getByText('Your vote is in.')).toBeInTheDocument();
  });

  it('keeps a refusal when the vote has closed and no round is left', async () => {
    const held = serveHall({ rounds: [round] });
    onVote(() => {
      held.rounds = [];
      return HttpResponse.json(
        { success: false, message: 'refused', code: 'votingClosed' },
        { status: 400 }
      );
    });
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Vote for Old Lantern' }));

    expect(await screen.findByText(noVoteLine)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Your vote was not counted.');
    expect(screen.queryByRole('link', voteLink)).toBeNull();
  });

  it('stays up when the connection is lost, with the message by the vote', async () => {
    const held = serveHall({ rounds: [round], inductees: inductees(2) });
    onVote(() => {
      held.failReads = true;
      return HttpResponse.error();
    });
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Vote for Old Lantern' }));

    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach the stable.");
    expect(within(screen.getByTestId('hof-round-9')).getByRole('alert')).toBeInTheDocument();
    expect(screen.getByTestId('hof-inductee-702')).toBeInTheDocument();
    expect(screen.queryByText('The Hall of Fame could not be opened')).toBeNull();
  });

  it('keeps the Hall it holds when a later read fails, and says so above it', async () => {
    const held = serveHall({ rounds: [round], inductees: inductees(10) });
    const user = userEvent.setup();
    const { readAgain } = renderPage();
    await screen.findByTestId('hof-inductee-710');
    expect(screen.queryByText(/may be out of date/)).toBeNull();

    held.failReads = true;
    await readAgain();

    const notice = await screen.findByText(/The Hall of Fame may be out of date\./);
    expect(notice.closest('[role="status"]')).not.toBeNull();
    const arch = screen.getByRole('region', { name: 'Hall of Fame Horses' });
    expect(notice.compareDocumentPosition(arch)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getAllByTestId(/^hof-inductee-/)).toHaveLength(10);
    expect(screen.getByRole('button', { name: 'Vote for Old Lantern' })).toBeEnabled();

    held.failReads = false;
    await user.click(screen.getByRole('button', { name: 'Try Again' }));

    await waitFor(() => expect(screen.queryByText(/may be out of date/)).toBeNull());
    expect(title()).toHaveFocus();
  });

  it('keeps the arch lit when nothing could be read, and never calls the Hall empty', async () => {
    const held = serveHall({ inductees: inductees(1) }, true);
    const user = userEvent.setup();
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The Hall of Fame could not be opened');
    expect(screen.getByRole('region', { name: 'Hall of Fame Horses' })).toBeInTheDocument();
    expect(screen.queryByText(emptyLine)).toBeNull();
    expect(screen.queryByText(noVoteLine)).toBeNull();

    held.failReads = false;
    await user.click(within(alert).getByRole('button', { name: 'Try Again' }));

    expect(await screen.findByTestId('hof-inductee-701')).toBeInTheDocument();
    await waitFor(() => expect(title()).toHaveFocus());
  });

  it("shows the owner's crest in the arch, on the wall and on the roll, never a former owner's", async () => {
    serveHall({ inductees: inductees(11) });
    const entry = (ownerName: string) => ({ ownerName, crest: storedCrest });
    server.use(
      http.get(`${base}/api/v1/crest/catalog`, () =>
        HttpResponse.json({ success: true, message: 'Crest catalog', data: readyCatalog })
      ),
      http.get(`${base}/api/v1/crest-badges/hall-of-fame`, () =>
        HttpResponse.json({
          success: true,
          message: 'Crests retrieved',
          data: {
            crests: {
              701: entry('june'),
              702: entry('june'),
              703: entry('someone-else'),
              710: entry('june'),
              711: entry('someone-else'),
            },
          },
        })
      )
    );
    renderPage();

    const horse = (id: number) => within(screen.getByTestId(`hof-inductee-${id}`));
    await screen.findByTestId('hof-inductee-701');
    for (const id of [701, 702, 710]) {
      expect(await horse(id).findByTestId('crest-badge')).toBeInTheDocument();
    }
    for (const id of [703, 711]) expect(horse(id).queryByTestId('crest-badge')).toBeNull();
  });
});

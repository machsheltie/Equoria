/**
 * The live Hall of Fame page's vote, until the page takes the ballot board
 * (Equoria-r7nhc.4, review 1 point I1). The board's hook changes must not reach
 * it: its vote lives inside a round, so a second read of the Hall after a refusal
 * would unmount the round, or the whole page, and take the message with it.
 *
 * Real page + real hooks + real apiClient; MSW only at the HTTP boundary.
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { MemoryRouter } from '@/test/utils';
import { server } from '@/test/msw/server';
import HallOfFamePage from '../HallOfFamePage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const path = `${base}/api/v1/hall-of-fame`;

const round = {
  roundId: 9,
  isRunoff: false,
  endsAt: '2026-11-08T05:00:00.000Z',
  myVoteCandidateId: null as number | null,
  nominees: [
    {
      candidateId: 31,
      horseId: 501,
      horseName: 'Old Lantern',
      breedName: 'Arabian',
      ownerName: 'june',
    },
  ],
};

/** What the server holds: each test changes it the way the real server would. */
function serveHall() {
  const held = {
    rounds: [round],
    reads: 0,
    failReads: false,
    /** A later read waits for this, when a test sets it. */
    wait: null as Promise<void> | null,
  };
  server.use(
    http.get(path, async () => {
      held.reads += 1;
      if (held.wait) await held.wait;
      return held.failReads
        ? HttpResponse.json({ success: false, message: 'boom' }, { status: 500 })
        : HttpResponse.json({ success: true, data: { rounds: held.rounds, inductees: [] } });
    })
  );
  return held;
}

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <HallOfFamePage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const voteButton = () => screen.findByRole('button', { name: 'Vote for Old Lantern' });

describe("the live Hall of Fame page's vote", () => {
  it('shows "Your vote" only once the Hall has been read again', async () => {
    const held = serveHall();
    let release: () => void = () => {};
    server.use(
      http.post(`${path}/votes`, () => {
        held.rounds = [{ ...round, myVoteCandidateId: 31 }];
        held.wait = new Promise<void>((resolve) => {
          release = resolve;
        });
        return HttpResponse.json(
          { success: true, data: { id: 1, roundId: 9, candidateId: 31 } },
          { status: 201 }
        );
      })
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(await voteButton());
    await waitFor(() => expect(held.reads).toBe(2));

    expect(screen.queryByText('Your vote')).toBeNull();
    expect(await voteButton()).toBeDisabled();

    release();
    expect(await screen.findByText('Your vote')).toBeInTheDocument();
  });

  it('keeps the refusal of a closed vote by its round, without reading the Hall again', async () => {
    const held = serveHall();
    server.use(
      http.post(`${path}/votes`, () => {
        held.rounds = [];
        return HttpResponse.json(
          { success: false, message: 'refused', code: 'votingClosed' },
          { status: 400 }
        );
      })
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(await voteButton());

    expect(await screen.findByText(/Your vote was not counted\./)).toBeInTheDocument();
    expect(screen.getByTestId('hof-round-9')).toBeInTheDocument();
    expect(held.reads).toBe(1);
  });

  it('stays up when the connection is lost, with the message by the vote', async () => {
    const held = serveHall();
    server.use(
      http.post(`${path}/votes`, () => {
        held.failReads = true;
        return HttpResponse.error();
      })
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(await voteButton());

    expect(await screen.findByText(/Can't reach the stable\./)).toBeInTheDocument();
    expect(screen.getByTestId('hof-nominee-501')).toBeInTheDocument();
    expect(screen.queryByText('The Hall of Fame could not be opened')).toBeNull();
    expect(held.reads).toBe(1);
  });
});

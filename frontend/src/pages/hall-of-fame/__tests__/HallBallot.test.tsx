/**
 * The Hall of Fame ballot board (Equoria-r7nhc.4; Q-DESK-1035 A, 884 B).
 *
 * Real board + real hooks + real apiClient + real query cache; MSW only at the
 * HTTP boundary.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { MemoryRouter } from '@/test/utils';
import { server } from '@/test/msw/server';
import type { HallOfFameNominee, HallOfFameRound } from '@/lib/api/hallOfFame';
import { HallBallot } from '../HallBallot';
import { voteEndLine } from '../hallWords';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const path = `${base}/api/v1/hall-of-fame`;

function nominee(candidateId: number, horseName: string): HallOfFameNominee {
  return {
    candidateId,
    horseId: candidateId + 500,
    horseName,
    breedName: 'Friesian',
    ownerName: 'june',
    imageUrl: null,
  };
}

const lantern = nominee(1, 'Old Lantern');
const bough = nominee(2, 'Silver Bough');

function round(over: Partial<HallOfFameRound> = {}): HallOfFameRound {
  return {
    roundId: 9,
    isRunoff: false,
    endsAt: '2026-11-08T05:00:00.000Z',
    myVoteCandidateId: null,
    nominees: [lantern, bough],
    ...over,
  };
}

/** What the server holds: each test changes it the way the real server would. */
function serveHall(initial: HallOfFameRound[]) {
  const held = { rounds: initial, reads: 0, failReads: false };
  server.use(
    http.get(path, () => {
      held.reads += 1;
      return held.failReads
        ? HttpResponse.json({ success: false, message: 'boom' }, { status: 500 })
        : HttpResponse.json({ success: true, data: { rounds: held.rounds, inductees: [] } });
    })
  );
  return held;
}

type Held = ReturnType<typeof serveHall>;

function record(held: Held, roundId: number, candidateId: number) {
  held.rounds = held.rounds.map((r) =>
    r.roundId === roundId ? { ...r, myVoteCandidateId: candidateId } : r
  );
}

function accepted(roundId: number, candidateId: number) {
  return HttpResponse.json(
    { success: true, data: { id: 1, roundId, candidateId } },
    { status: 201 }
  );
}

function refused(status: number, code: string) {
  return HttpResponse.json({ success: false, message: 'refused', code }, { status });
}

function onVote(answer: () => Response | Promise<Response>) {
  server.use(http.post(`${path}/votes`, answer));
}

/** An answer the test sends when it is ready. */
function heldBack() {
  let send: () => void = () => {};
  const sent = new Promise<void>((resolve) => {
    send = resolve;
  });
  return { sent, send: () => send() };
}

function renderBallot() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <HallBallot />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const voteFor = (name: string) => screen.findByRole('button', { name: `Vote for ${name}` });
const inRound = (roundId: number) => within(screen.getByTestId(`hof-round-${roundId}`));

describe('voteEndLine', () => {
  it.each([
    // Midnight Sunday ends Saturday, on both sides of both clock changes.
    ['2026-11-01T04:00:00.000Z', 'Vote until the end of Saturday, October 31.'],
    ['2026-11-08T05:00:00.000Z', 'Vote until the end of Saturday, November 7.'],
    ['2027-03-14T05:00:00.000Z', 'Vote until the end of Saturday, March 13.'],
    ['2027-03-21T04:00:00.000Z', 'Vote until the end of Saturday, March 20.'],
    // Any other time is named in Eastern time.
    ['2026-11-08T10:00:00.000Z', 'Vote until 5:00 AM Eastern on Sunday, November 8.'],
    ['2026-11-09T05:13:00.000Z', 'Vote until 12:13 AM Eastern on Monday, November 9.'],
    ['2026-11-08T04:00:00.000Z', 'Vote until 11:00 PM Eastern on Saturday, November 7.'],
  ])('%s reads "%s"', (endsAt, words) => {
    expect(voteEndLine(endsAt)).toBe(words);
  });
});

describe('HallBallot', () => {
  it('words a weekly vote a time-back moved to 5:00 from its end, not its kind', async () => {
    serveHall([round({ endsAt: '2026-11-08T10:00:00.000Z' })]);
    renderBallot();

    expect(
      await screen.findByText('Vote until 5:00 AM Eastern on Sunday, November 8.')
    ).toBeInTheDocument();
    expect(screen.queryByText(/end of Saturday/)).toBeNull();
  });

  it('shows two weekly votes and a run-off together, run-off first, one vote each', async () => {
    const held = serveHall([
      round({ roundId: 11, endsAt: '2026-11-15T05:00:00.000Z', nominees: [nominee(5, 'Reed')] }),
      round({ roundId: 9 }),
      round({
        roundId: 10,
        isRunoff: true,
        endsAt: '2026-11-09T05:13:00.000Z',
        nominees: [nominee(3, 'Tamsin'), nominee(4, 'Bramble')],
      }),
    ]);
    onVote(() => {
      record(held, 9, 1);
      return accepted(9, 1);
    });
    const user = userEvent.setup();
    renderBallot();

    await voteFor('Reed');
    expect(
      screen.getAllByTestId(/^hof-round-/).map((el) => el.getAttribute('data-testid'))
    ).toEqual(['hof-round-10', 'hof-round-9', 'hof-round-11']);
    expect(inRound(10).getByText(/A tie for the top/)).toBeInTheDocument();
    expect(inRound(9).queryByText(/A tie for the top/)).toBeNull();

    await user.click(await voteFor('Old Lantern'));

    expect(await inRound(9).findByText('Your vote')).toBeInTheDocument();
    expect(inRound(9).getByRole('button', { name: 'Vote for Silver Bough' })).toBeDisabled();
    expect(inRound(10).getByRole('button', { name: 'Vote for Tamsin' })).toBeEnabled();
    expect(inRound(11).getByRole('button', { name: 'Vote for Reed' })).toBeEnabled();
  });

  it('moves focus to "Your vote" and announces it, even when the Hall cannot be read again', async () => {
    const held = serveHall([round()]);
    onVote(() => {
      held.failReads = true;
      return accepted(9, 1);
    });
    const user = userEvent.setup();
    renderBallot();

    await voteFor('Old Lantern');
    const status = inRound(9).getByRole('status');
    expect(status).toBeEmptyDOMElement();

    await user.click(await voteFor('Old Lantern'));

    const mine = await inRound(9).findByText('Your vote');
    await waitFor(() => expect(mine).toHaveFocus());
    expect(status).toHaveTextContent('Your vote is in.');
    expect(screen.queryByRole('button', { name: 'Vote for Old Lantern' })).toBeNull();
    await waitFor(() => expect(held.reads).toBe(2));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('leaves focus where the player moved it while the vote was on its way', async () => {
    const held = serveHall([round()]);
    let answer: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      answer = resolve;
    });
    onVote(async () => {
      await gate;
      record(held, 9, 1);
      return accepted(9, 1);
    });
    const user = userEvent.setup();
    renderBallot();

    const button = await voteFor('Old Lantern');
    await user.click(button);
    // The pressed button is busy and keeps the focus; the others wait.
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Vote for Silver Bough' })).toBeDisabled();

    const elsewhere = screen.getByRole('link', { name: 'Silver Bough' });
    elsewhere.focus();
    answer();

    expect(await inRound(9).findByText('Your vote')).toBeInTheDocument();
    expect(elsewhere).toHaveFocus();
  });

  it('never calls a vote not counted when the answer was lost but the vote did count', async () => {
    const held = serveHall([round()]);
    onVote(() => {
      record(held, 9, 1);
      return HttpResponse.error();
    });
    const user = userEvent.setup();
    renderBallot();

    await user.click(await voteFor('Old Lantern'));

    const mine = await inRound(9).findByText('Your vote');
    await waitFor(() => expect(mine).toHaveFocus());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/not counted/i)).toBeNull();
  });

  it('after a lost answer, drops the message once alreadyVoted and the read show the same horse', async () => {
    const held = serveHall([round()]);
    let presses = 0;
    onVote(() => {
      presses += 1;
      if (presses === 1) {
        held.failReads = true;
        return HttpResponse.error();
      }
      held.failReads = false;
      record(held, 9, 1);
      return refused(409, 'alreadyVoted');
    });
    const user = userEvent.setup();
    renderBallot();

    await user.click(await voteFor('Old Lantern'));

    // Nothing could be read back, so nothing says whether the vote counted.
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Can't reach the stable.");
    expect(alert).not.toHaveTextContent(/not counted/i);

    await user.click(await voteFor('Old Lantern'));

    expect(await inRound(9).findByText('Your vote')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/not counted/i)).toBeNull();
  });

  it('says not counted when the read shows the vote is on another horse', async () => {
    const held = serveHall([round()]);
    onVote(() => {
      record(held, 9, 2);
      return refused(409, 'alreadyVoted');
    });
    const user = userEvent.setup();
    renderBallot();

    await user.click(await voteFor('Old Lantern'));

    expect(await inRound(9).findByRole('alert')).toHaveTextContent(/Your vote was not counted\./);
    expect(
      within(screen.getByTestId('hof-nominee-502')).getByText('Your vote')
    ).toBeInTheDocument();
  });

  it('keeps a refusal on the board after its round has closed and the Hall is read again', async () => {
    const held = serveHall([round()]);
    onVote(() => {
      held.rounds = [];
      return refused(400, 'votingClosed');
    });
    const user = userEvent.setup();
    renderBallot();

    await user.click(await voteFor('Old Lantern'));

    expect(await screen.findByText(/No horses are up for a vote this week\./)).toBeInTheDocument();
    expect(screen.queryByTestId('hof-round-9')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent(/Your vote was not counted\./);
    expect(screen.getAllByText(/your vote was not counted/i)).toHaveLength(1);
  });

  it('does not say not counted when the answer was lost and the round has since closed', async () => {
    const held = serveHall([round()]);
    onVote(() => {
      held.rounds = [];
      return HttpResponse.error();
    });
    const user = userEvent.setup();
    renderBallot();

    await user.click(await voteFor('Old Lantern'));

    // The vote may have counted, and no round is left to read it from.
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Can't reach the stable.");
    expect(alert).not.toHaveTextContent(/not counted/i);
  });

  it.each([1, 8, 30])('lists %i nominees, each with its own Vote button', async (count) => {
    const nominees = Array.from({ length: count }, (_, i) => nominee(i + 1, `Horse ${i + 1}`));
    serveHall([round({ nominees })]);
    const { container } = renderBallot();

    expect(await screen.findByRole('heading', { name: 'Nominees' })).toBeInTheDocument();
    expect(screen.getAllByTestId(/^hof-nominee-/)).toHaveLength(count);
    expect(screen.getAllByRole('button', { name: /^Vote for / })).toHaveLength(count);
    // More than eight take two columns.
    expect(container.querySelector('.hall-ballot--many') !== null).toBe(count > 8);
  });

  it('shows small lazy pictures with no stand-in line, and no vote totals', async () => {
    serveHall([round()]);
    const { container } = renderBallot();
    await voteFor('Old Lantern');

    const pictures = Array.from(container.querySelectorAll('img'));
    expect(pictures).toHaveLength(2);
    for (const picture of pictures) {
      expect(picture).toHaveAttribute('loading', 'lazy');
      expect(picture).toHaveAttribute('alt', '');
    }
    expect(container).not.toHaveTextContent(/portrait|picture/i);
    expect(container).not.toHaveTextContent(/votes?:|\d+ votes?/i);
    expect(screen.getByRole('link', { name: 'Old Lantern' })).toHaveAttribute(
      'href',
      '/horses/501'
    );
    expect(screen.getByTestId('hof-nominee-501')).toHaveTextContent('Friesian · owned by june');
  });

  it('says only "not counted" of a closed vote: there are no fields to check', async () => {
    const held = serveHall([round()]);
    onVote(() => {
      held.rounds = [];
      return refused(400, 'votingClosed');
    });
    const user = userEvent.setup();
    renderBallot();

    await user.click(await voteFor('Old Lantern'));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Your vote was not counted.');
  });

  it('does not say not counted to a second press when the first may have counted', async () => {
    const held = serveHall([round()]);
    let presses = 0;
    onVote(() => {
      presses += 1;
      if (presses === 1) {
        // The first press counted; its answer and the read after it were lost.
        held.failReads = true;
        return HttpResponse.error();
      }
      // The second comes after midnight: the server checks "closed" first.
      held.failReads = false;
      held.rounds = [];
      return refused(400, 'votingClosed');
    });
    const user = userEvent.setup();
    renderBallot();

    await user.click(await voteFor('Old Lantern'));
    await screen.findByRole('alert');
    await user.click(await voteFor('Old Lantern'));

    expect(await screen.findByText(/No horses are up for a vote this week\./)).toBeInTheDocument();
    expect(screen.getByRole('alert').textContent).toBe("That didn't work.");
    expect(screen.queryByText(/not counted/i)).toBeNull();
  });

  it('remembers a lost answer for its own round only', async () => {
    const held = serveHall([
      round(),
      round({ roundId: 10, endsAt: '2026-11-15T05:00:00.000Z', nominees: [nominee(3, 'Reed')] }),
    ]);
    let presses = 0;
    onVote(() => {
      presses += 1;
      if (presses === 1) {
        held.failReads = true;
        return HttpResponse.error();
      }
      return refused(400, 'votingClosed');
    });
    const user = userEvent.setup();
    renderBallot();

    await user.click(await voteFor('Old Lantern'));
    await screen.findByRole('alert');
    await user.click(await voteFor('Reed'));

    expect(await inRound(10).findByRole('alert')).toHaveTextContent('Your vote was not counted.');
  });

  it('answers an offline press with the reason instead of waiting to be online', async () => {
    const held = serveHall([round()]);
    onVote(() => HttpResponse.error());
    const user = userEvent.setup();
    renderBallot();
    const button = await voteFor('Old Lantern');

    held.failReads = true;
    onlineManager.setOnline(false);
    try {
      await user.click(button);

      expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach the stable.");
      expect(button).not.toHaveAttribute('aria-busy');
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it('keeps following the vote when the player switches window while it is on its way', async () => {
    const held = serveHall([round()]);
    const answer = heldBack();
    onVote(async () => {
      await answer.sent;
      record(held, 9, 1);
      return accepted(9, 1);
    });
    const user = userEvent.setup();
    renderBallot();

    const button = await voteFor('Old Lantern');
    await user.click(button);
    // Another window takes over: the button hears a blur, yet stays the page's focused element.
    fireEvent.focusOut(button);
    await Promise.resolve();
    expect(button).toHaveFocus();
    answer.send();

    const mine = await inRound(9).findByText('Your vote');
    await waitFor(() => expect(mine).toHaveFocus());
  });

  it('does not pull focus back after the player let go of the button', async () => {
    const held = serveHall([round()]);
    const answer = heldBack();
    onVote(async () => {
      await answer.sent;
      record(held, 9, 1);
      return accepted(9, 1);
    });
    const user = userEvent.setup();
    renderBallot();

    const button = await voteFor('Old Lantern');
    await user.click(button);
    button.blur();
    await Promise.resolve();
    answer.send();

    expect(await inRound(9).findByText('Your vote')).toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });

  it('sends one vote when the busy button is pressed again', async () => {
    const held = serveHall([round()]);
    const answer = heldBack();
    let presses = 0;
    onVote(async () => {
      presses += 1;
      await answer.sent;
      record(held, 9, 1);
      return accepted(9, 1);
    });
    const user = userEvent.setup();
    renderBallot();

    const button = await voteFor('Old Lantern');
    await user.click(button);
    await waitFor(() => expect(presses).toBe(1));
    await user.click(button);
    await user.keyboard('{Enter}');
    answer.send();

    expect(await inRound(9).findByText('Your vote')).toBeInTheDocument();
    expect(presses).toBe(1);
  });

  it('draws the star beside "Your vote", so no outside font has to hold it', async () => {
    serveHall([round({ myVoteCandidateId: 1 })]);
    renderBallot();

    const mine = await screen.findByText('Your vote');
    expect(mine.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });
});

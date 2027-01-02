/**
 * HallBallot: the slate ballot board of the Hall of Fame (Equoria-r7nhc.4;
 * Q-DESK-1035 A, 884 B). Each open round is a list of ruled lines with one vote
 * per round. No vote totals are shown.
 *
 * The board, not a round, holds the vote: a round that closes cannot take its
 * refusal with it. So keep the board on the page while there are no rounds.
 */

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { useHallOfFame, useHallOfFameVote, useUnsureVotes } from '@/hooks/api/useHallOfFame';
import { useHorseStallPicture } from '@/hooks/useHorseStallPicture';
import type { HallOfFameNominee, HallOfFameRound } from '@/lib/api/hallOfFame';
import { isAnswerLost } from '@/lib/http/answerInTime';
import { userMessageFor } from '@/lib/http/userMessage';
import '@/styles/horsePage.css';
import './hallBallot.css';
import { GiltStar, HallPortrait } from './HallPortrait';
import { horseLine, voteEndLine } from './hallWords';

interface HallBallotProps {
  /** The owner's small crest. The page returns it only when both reads match. */
  crestFor?: (nominee: HallOfFameNominee) => ReactNode;
}

/** The vote last pressed: which round and which horse. */
interface Pressed {
  roundId: number;
  candidateId: number;
  /** An earlier press in this round ended unknown: it may have counted. */
  mayHaveCounted: boolean;
}

/** These answers say for certain that the vote was not taken. */
const certainRefusals = [400, 404];

/** Run-offs first, then the vote that ends soonest. */
function inOrder(rounds: readonly HallOfFameRound[]): HallOfFameRound[] {
  return [...rounds].sort(
    (a, b) =>
      Number(b.isRunoff) - Number(a.isRunoff) ||
      Date.parse(a.endsAt) - Date.parse(b.endsAt) ||
      a.roundId - b.roundId
  );
}

export function HallBallot({ crestFor }: HallBallotProps) {
  const hall = useHallOfFame();
  const vote = useHallOfFameVote();
  const unsureVotes = useUnsureVotes();
  const [pressed, setPressed] = useState<Pressed | null>(null);
  const yourVote = useRef<HTMLSpanElement>(null);
  const topNotice = useRef<HTMLParagraphElement>(null);
  // The pressed button, until focus has followed its vote or the player has left it.
  const focusFrom = useRef<HTMLButtonElement | null>(null);

  const rounds = inOrder(hall.data?.rounds ?? []);
  const pressedRound = rounds.find((round) => round.roundId === pressed?.roundId);
  const counted = pressed !== null && pressedRound?.myVoteCandidateId === pressed.candidateId;

  // A vote that did count is never called "not counted" (design review point 3):
  // those words need a certain refusal with no unknown press before it, or a read of
  // the Hall after the failure that still holds the round. A lost answer is never
  // certain, whatever was read since: the server may still be saving the vote.
  let refusal: string | null = null;
  let surelyNot = false;
  if (vote.isError && pressed && !counted) {
    const status = vote.error.statusCode;
    const readBack = !hall.isError && pressedRound !== undefined && !isAnswerLost(vote.error);
    surelyNot = readBack || (certainRefusals.includes(status) && !pressed.mayHaveCounted);
    // A vote that has closed, or was already cast. The usual words for these ask the
    // player to check something and try again, and neither can help.
    const reason = [400, 409].includes(status) ? null : userMessageFor(vote.error).message;
    refusal = surelyNot
      ? ['Your vote was not counted.', reason].filter(Boolean).join(' ')
      : (reason ?? "That didn't work.");
  }

  const settledRoundId = counted || surelyNot ? pressed?.roundId : undefined;
  useEffect(() => {
    if (settledRoundId !== undefined) unsureVotes.remove(settledRoundId);
  }, [settledRoundId, unsureVotes]);

  // The pressed button leaves the page when "Your vote" takes its place, or when its
  // round has closed and only the refusal is left. The focus goes with it.
  const roundHasGone = refusal !== null && !pressedRound;
  useLayoutEffect(() => {
    const from = focusFrom.current;
    if (!from || !(counted || roundHasGone)) return;
    focusFrom.current = null;
    if (document.activeElement === from || document.activeElement === document.body) {
      (counted ? yourVote : topNotice).current?.focus();
    }
  }, [counted, roundHasGone]);

  if (!hall.data) return null;

  const press = (roundId: number, candidateId: number, button: HTMLButtonElement) => {
    if (vote.isPending) return;
    focusFrom.current = button;
    setPressed({ roundId, candidateId, mayHaveCounted: unsureVotes.has(roundId) });
    // Unknown until its answer says otherwise, even if the player leaves before that.
    unsureVotes.add(roundId);
    vote.mutate(candidateId);
  };

  const leave = (event: FocusEvent<HTMLButtonElement>) => {
    const button = event.currentTarget;
    // Looked at once the blur is over. A button taken off the page was not left by
    // the player, and neither was one that is still the focused element: that blur
    // is the player switching window.
    queueMicrotask(() => {
      const left = button.isConnected && document.activeElement !== button;
      if (left && focusFrom.current === button) focusFrom.current = null;
    });
  };
  const notice = refusal && (
    <p
      className="horse-page-notice horse-page-notice--danger hall-ballot__notice"
      role="alert"
      tabIndex={-1}
      ref={pressedRound ? undefined : topNotice}
    >
      {refusal}
    </p>
  );

  const nomineeCount = rounds.reduce((total, round) => total + round.nominees.length, 0);

  return (
    <section
      className={nomineeCount > 8 ? 'hall-ballot hall-ballot--many' : 'hall-ballot'}
      aria-labelledby="hof-nominees"
    >
      {/* The page's link to this week's vote puts the keyboard here. */}
      <h2 id="hof-nominees" className="horse-page-title" tabIndex={-1}>
        Nominees
      </h2>
      {!pressedRound && notice}
      {rounds.length === 0 ? (
        <p className="horse-page-text">
          No horses are up for a vote this week. A retired horse nominated by its owner appears here
          the week after.
        </p>
      ) : (
        <>
          <p className="horse-page-quiet">A vote cannot be changed.</p>
          {rounds.map((round) => {
            const hasVoted = round.myVoteCandidateId !== null;
            return (
              <div
                key={round.roundId}
                className="hall-ballot__round"
                data-testid={`hof-round-${round.roundId}`}
              >
                {round.isRunoff && (
                  <p className="hall-ballot__runoff">
                    A tie for the top: one day of voting decides between these horses.
                  </p>
                )}
                <p className="hall-ballot__end">{voteEndLine(round.endsAt)}</p>
                <p className="horse-page-quiet hall-ballot__status" role="status">
                  {hasVoted ? 'Your vote is in.' : ''}
                </p>
                <ul className="hall-ballot__list">
                  {round.nominees.map((nominee) => {
                    const isPressed = pressed?.candidateId === nominee.candidateId;
                    const busy = isPressed && vote.isPending;
                    // The pressed button is never `disabled`: that would drop its focus.
                    const waits = !busy && (hasVoted || vote.isPending);
                    return (
                      <NomineeLine
                        key={nominee.candidateId}
                        nominee={nominee}
                        crest={crestFor?.(nominee)}
                      >
                        {round.myVoteCandidateId === nominee.candidateId ? (
                          <span
                            className="hall-ballot__mine"
                            tabIndex={-1}
                            ref={isPressed ? yourVote : undefined}
                          >
                            <GiltStar />
                            Your vote
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="horse-page-button"
                            aria-label={`Vote for ${nominee.horseName}`}
                            aria-busy={busy || undefined}
                            aria-disabled={busy || (isPressed && hasVoted) || undefined}
                            disabled={waits && !isPressed}
                            onClick={(event) => {
                              if (!hasVoted) {
                                press(round.roundId, nominee.candidateId, event.currentTarget);
                              }
                            }}
                            onBlur={leave}
                          >
                            Vote
                          </button>
                        )}
                      </NomineeLine>
                    );
                  })}
                </ul>
                {pressedRound?.roundId === round.roundId && notice}
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}

interface NomineeLineProps {
  nominee: HallOfFameNominee;
  crest?: ReactNode;
  /** The Vote button, or "Your vote". */
  children: ReactNode;
}

/** One ruled line. Its picture is small and carries no stand-in line. */
function NomineeLine({ nominee, crest, children }: NomineeLineProps) {
  const picture = useHorseStallPicture(nominee.imageUrl, nominee.breedName);
  const details = horseLine(nominee.breedName, nominee.ownerName);
  return (
    <li className="hall-ballot__line" data-testid={`hof-nominee-${nominee.horseId}`}>
      <div className="hall-ballot__picture" aria-hidden="true">
        <HallPortrait picture={picture} lazy />
      </div>
      <div className="hall-ballot__horse">
        <Link
          className="horse-page-link horse-page-link--standalone hall-ballot__name"
          to={`/horses/${nominee.horseId}`}
        >
          {nominee.horseName}
        </Link>
        {(crest || details) && (
          <p className="horse-page-quiet hall-ballot__details">
            {crest}
            {details}
          </p>
        )}
      </div>
      {children}
    </li>
  );
}

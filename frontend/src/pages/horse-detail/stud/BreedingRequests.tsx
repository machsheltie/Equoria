/**
 * "Breeding requests" on a horse's own Stud/Sale area (Equoria-q4uem.9).
 *
 * Owner ruling q105 (2026-10-27): the button sits on the stallion's page, in
 * its Stud/Sale area, with no link to the Marketplace. A stallion lists the
 * requests mares have sent him: the mare's name opens her read-only (q107,
 * revealed traits only) and the owner accepts or rejects (q95, no note q108).
 * A mare lists the requests she has sent, and her owner may withdraw a waiting
 * one (S8). Requests show only here, never as lines in the stable list (q109).
 *
 * Equoria-e7tgc.10: each row says the request's true state. "Declined" is the
 * stallion owner's no; a request the game ended (the stallion was sold or left
 * stud, the mare could not be bred, the fee could not be paid) "could not go
 * ahead", the same words as its notification. No note and no
 * stored code reach the screen. After an answer or a withdrawal the list
 * refetches; the row keeps the line saying what happened, or the refusal.
 */

import React, { useId, useState } from 'react';
import { Link } from 'react-router';
import { InlineError } from '@/components/ui/state';
import { useAnswerStudRequest, useStudRequests } from '@/hooks/api/useStuds';
import type { StudRequest, StudRequestStatus } from '@/lib/api/studs';
import { userMessageFor } from '@/lib/http/userMessage';
import RequestAnswer from './RequestAnswer';
import BusyStatus from '@/components/common/BusyStatus';
import { useRestWhenGone } from '@/hooks/useRestWhenGone';
import { useReturnFocus } from '@/hooks/useReturnFocus';
import { ignoreHeldEnter } from '@/lib/utils/ignoreHeldEnter';
import SlateLoading from './SlateLoading';
import { requestAnswerRefusal } from './studBreeding';
import '@/styles/horsePage.css';
import '@/styles/horseTackRoom.css';

type Side = 'stallion' | 'mare';

const statusWords: Record<Side, Record<StudRequestStatus, string>> = {
  stallion: {
    PENDING: 'Waiting on you',
    COMPLETED: 'Accepted',
    DECLINED: 'Declined',
    CANCELLED: 'Withdrawn',
  },
  mare: {
    PENDING: 'Waiting for a reply',
    COMPLETED: 'Accepted, in foal',
    DECLINED: 'Declined',
    CANCELLED: 'Withdrawn',
  },
};

/**
 * The row's words. A decline whose stored reason is not the stallion owner's
 * reject (rejected) was the game's, read the same way as its notification
 * (GameNotifRow studSentence).
 */
function statusLine(side: Side, request: StudRequest): string {
  if (
    request.status === 'DECLINED' &&
    request.declineReason !== null &&
    request.declineReason !== 'rejected'
  ) {
    return 'Could not go ahead';
  }
  return statusWords[side][request.status];
}

const Withdraw: React.FC<{
  requestId: number;
  open: boolean;
  onWithdraw: () => void;
  /** From useRestWhenGone: for the button, and for the line that stands when it has gone. */
  going: (_button: HTMLElement | null) => void;
  rest: React.RefObject<HTMLElement | null>;
}> = ({ requestId, open, onWithdraw, going, rest }) => {
  const answer = useAnswerStudRequest(requestId);
  const focus = useReturnFocus(!!answer.running, rest);
  return (
    <div className="stud-answer">
      {open && (
        <button
          ref={going}
          type="button"
          className="horse-page-button horse-page-button--quiet"
          disabled={!!answer.running}
          aria-busy={!!answer.running || undefined}
          onClick={(event) => {
            if (answer.isRunning()) return;
            focus.pressed(event.currentTarget);
            onWithdraw();
            answer.mutate('cancel', { onSettled: focus.settled });
          }}
          onKeyDown={ignoreHeldEnter}
        >
          {answer.running ? 'Withdrawing…' : 'Withdraw request'}
        </button>
      )}
      <BusyStatus busy={!!answer.running} words="Withdrawing your request…" />
      {answer.isError && (
        <div className="tack-room__refusal">
          <InlineError message={requestAnswerRefusal(answer.error)} />
        </div>
      )}
    </div>
  );
};

const RequestEntry: React.FC<{ side: Side; request: StudRequest }> = ({ side, request }) => {
  const pending = request.status === 'PENDING';
  // Answered from this row: keep its controls mounted after the refetch so the
  // outcome line or the refusal stays (Equoria-e7tgc.10).
  const [answeredHere, setAnsweredHere] = useState(false);
  // A keyboard on Withdraw rests on the row's status line once the button has gone
  // (Equoria-r4j5y).
  const withdraw = useRestWhenGone<HTMLParagraphElement>();
  const fee = `${request.fee.toLocaleString()} EQ`;
  return (
    <li className="stud-request" data-status={request.status.toLowerCase()}>
      {side === 'stallion' ? (
        <>
          <h4 className="stud-request__name">
            {request.dam.id ? (
              <Link
                to={`/horses/${request.dam.id}?request=${request.id}`}
                className="horse-page-link horse-page-link--standalone"
              >
                {request.dam.name}
              </Link>
            ) : (
              request.dam.name
            )}
          </h4>
          <p className="horse-page-quiet">
            Owned by {request.counterparty.username} · fee {fee}
          </p>
        </>
      ) : (
        <>
          <h4 className="stud-request__name">
            {request.dam.name} to {request.sire.name}
          </h4>
          <p className="horse-page-quiet">
            {request.counterparty.username} · fee {fee}
          </p>
        </>
      )}
      <p ref={withdraw.rest} tabIndex={-1} className="stud-request__status">
        {statusLine(side, request)}
      </p>
      {(pending || answeredHere) && side === 'stallion' && (
        <>
          {pending && (
            <p className="horse-page-quiet">
              Open {request.dam.name} to see her before you answer.
            </p>
          )}
          <RequestAnswer
            requestId={request.id}
            mareName={request.dam.name}
            stallionName={request.sire.name}
            fee={request.fee}
            mareOwnerName={request.counterparty.username}
            open={pending}
            onAnswer={() => setAnsweredHere(true)}
          />
        </>
      )}
      {(pending || answeredHere) && side === 'mare' && (
        <Withdraw
          requestId={request.id}
          open={pending}
          onWithdraw={() => setAnsweredHere(true)}
          going={withdraw.pressed}
          rest={withdraw.rest}
        />
      )}
    </li>
  );
};

const RequestList: React.FC<{ side: Side; horseId: number; horseName: string }> = ({
  side,
  horseId,
  horseName,
}) => {
  const requests = useStudRequests(
    side === 'stallion'
      ? { role: 'incoming', sireId: horseId }
      : { role: 'outgoing', damId: horseId }
  );
  if (requests.isPending) return <SlateLoading label="Fetching breeding requests" />;
  if (requests.isError) {
    return (
      <div className="stud-breed__picker-error">
        <InlineError message={userMessageFor(requests.error).message} />
        <button
          type="button"
          className="horse-page-button horse-page-button--quiet"
          onClick={() => requests.refetch()}
        >
          Try again
        </button>
      </div>
    );
  }
  if (requests.data.requests.length === 0) {
    return (
      <p className="horse-page-quiet">
        {side === 'stallion'
          ? `No mares have asked for ${horseName} yet.`
          : `${horseName} has not been sent to a private stud.`}
      </p>
    );
  }
  return (
    <ul className="stud-requests">
      {requests.data.requests.map((request) => (
        <RequestEntry key={request.id} side={side} request={request} />
      ))}
    </ul>
  );
};

export interface BreedingRequestsProps {
  side: Side;
  horseId: number;
  horseName: string;
}

const BreedingRequests: React.FC<BreedingRequestsProps> = ({ side, horseId, horseName }) => {
  const [open, setOpen] = useState(false);
  const listId = useId();
  return (
    <section className="stud-requests-area">
      <button
        type="button"
        className="horse-page-button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((was) => !was)}
      >
        Breeding requests
      </button>
      {open && (
        <div id={listId} className="stud-requests-area__list">
          <RequestList side={side} horseId={horseId} horseName={horseName} />
        </div>
      )}
    </section>
  );
};

export default BreedingRequests;

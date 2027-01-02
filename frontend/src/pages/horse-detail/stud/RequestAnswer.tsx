/**
 * Accept or reject one Private Stud request (Equoria-q4uem.9).
 *
 * Owner rulings q95/q108 (2026-10-26/27): the stallion owner opens the mare
 * read-only, then accepts or rejects. Accepting moves the fee and puts the mare
 * in foal; rejecting tells the mare owner "declined", with no note.
 *
 * Equoria-e7tgc.10: after an answer the list refetches, so the request may no
 * longer be pending. The parent keeps this mounted for a request answered here
 * and passes `open={false}`: the buttons go, the line saying what happened (or
 * the refusal) stays.
 */

import React, { useState } from 'react';
import { InlineError } from '@/components/ui/state';
import { useAnswerStudRequest } from '@/hooks/api/useStuds';
import { useRestWhenGone } from '@/hooks/useRestWhenGone';
import { useReturnFocus } from '@/hooks/useReturnFocus';
import { ignoreHeldEnter } from '@/lib/utils/ignoreHeldEnter';
import { requestAnswerRefusal } from './studBreeding';
import '@/styles/horsePage.css';
import '@/styles/horseTackRoom.css';
import '@/styles/studBreeding.css';

export interface RequestAnswerProps {
  requestId: number;
  mareName: string;
  stallionName: string;
  fee: number;
  mareOwnerName: string;
  /** False once the request is no longer pending: no buttons, only what happened. */
  open?: boolean;
  /** Told when the player presses Accept or Reject. */
  onAnswer?: () => void;
}

const RequestAnswer: React.FC<RequestAnswerProps> = ({
  requestId,
  mareName,
  stallionName,
  fee,
  mareOwnerName,
  open = true,
  onAnswer,
}) => {
  const answer = useAnswerStudRequest(requestId);
  const [said, setSaid] = useState<string | null>(null);
  // The buttons are off while the answer is sent, and an answer takes them away. A keyboard on
  // them rests on the line saying what happened, or on the refusal (Equoria-r4j5y).
  const { pressed, rest } = useRestWhenGone<HTMLElement>();
  const focus = useReturnFocus(!!answer.running, rest);

  const reply = (choice: 'approve' | 'reject', button: HTMLButtonElement) => {
    if (answer.isRunning()) return;
    focus.pressed(button);
    onAnswer?.();
    answer.mutate(choice, {
      onSettled: focus.settled,
      onSuccess: () =>
        setSaid(
          choice === 'approve'
            ? `${mareName} is in foal to ${stallionName}. ${mareOwnerName} has been told.`
            : `You declined ${mareName}. ${mareOwnerName} has been told.`
        ),
    });
  };

  if (said) {
    return (
      <p
        ref={rest as React.RefObject<HTMLParagraphElement>}
        tabIndex={-1}
        className="stud-breed__done-line stud-answer__rest"
        role="status"
      >
        {said}
      </p>
    );
  }

  return (
    <div className="stud-answer">
      {open && (
        <div ref={pressed} className="stud-answer__buttons" onKeyDown={ignoreHeldEnter}>
          <button
            type="button"
            className="horse-page-button horse-page-button--primary"
            disabled={!!answer.running}
            aria-busy={answer.running === 'approve' || undefined}
            onClick={(event) => reply('approve', event.currentTarget)}
          >
            Accept {mareName} ({fee.toLocaleString()} EQ)
          </button>
          <button
            type="button"
            className="horse-page-button horse-page-button--quiet"
            disabled={!!answer.running}
            aria-busy={answer.running === 'reject' || undefined}
            onClick={(event) => reply('reject', event.currentTarget)}
          >
            Reject
          </button>
        </div>
      )}
      {/* Always here: a screen reader hears its words change, not the line arriving. */}
      <p className="horse-page-quiet stud-answer__sending" role="status">
        {answer.running ? 'Sending your answer…' : ''}
      </p>
      {answer.isError && (
        <div
          ref={rest as React.RefObject<HTMLDivElement>}
          tabIndex={-1}
          className="tack-room__refusal stud-answer__rest"
        >
          <InlineError message={requestAnswerRefusal(answer.error)} />
        </div>
      )}
    </div>
  );
};

export default RequestAnswer;

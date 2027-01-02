/**
 * ReportForm: a player reports someone else's forum post or direct message to the
 * moderators (Equoria-puj1e.3 owner ruling q382; direct messages Equoria-10fyr).
 *
 * Closed until asked for. The reasons are a short list: Rude or bullying, Spam or
 * selling, Personal information, or Other with a note. Sending it closes the form
 * and the post or message then says it was reported (the visible change; no
 * receipt). A problem shows in words beside the form. One open report per post or
 * message: the server refuses a second, and one already reported shows that
 * instead of the button.
 *
 * A keyboard player keeps their place: Send report keeps the focus while it sends and after a
 * refusal, and the "Reported" line takes it after a send. An Enter held down sends once
 * (Equoria-r4j5y).
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormField, Textarea } from '@/components/ui/form';
import { InlineError } from '@/components/ui/state';
import { useForgetOnPointerDown } from '@/hooks/useForgetOnPointerDown';
import { forumReportReasons, type ForumReportReason } from '@/lib/api/forum';
import type { ApiError } from '@/lib/http/types';
import { userMessageFor } from '@/lib/http/userMessage';
import { ignoreHeldEnter } from '@/lib/utils/ignoreHeldEnter';
import { reportReasonLabels } from '@/components/forum/forumModeration';
import '@/styles/forumReport.css';

const maxNote = 500;

export const reportedMessage = 'Reported. A moderator will take a look.';

export type ReportSubject = 'post' | 'message';

function reportErrorMessage(error: unknown, what: ReportSubject): string {
  const apiError = (error ?? {}) as Partial<ApiError>;
  if (apiError.code === 'forumReportDuplicate') return `You have already reported this ${what}.`;
  if (apiError.statusCode === 404) return `This ${what} is no longer here.`;
  if (apiError.code === 'forumReportNote') return 'Say a few words about what is wrong.';
  return userMessageFor(error).message;
}

/** The parts of a report mutation the form reads. */
export interface ReportSending {
  isPending: boolean;
  isSuccess: boolean;
  isError: boolean;
  error: unknown;
  reset: () => void;
}

export interface ReportFormProps {
  what: ReportSubject;
  /** The viewer already has an open report on it. */
  reported: boolean;
  sending: ReportSending;
  onSend: (_reason: ForumReportReason, _note: string | undefined) => void;
}

export function ReportForm({ what, reported, sending, onSend }: ReportFormProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ForumReportReason | null>(null);
  const [note, setNote] = useState('');
  const name = useId();
  const done = useRef<HTMLParagraphElement>(null);
  const sentByKeyboard = useRef(false);
  useForgetOnPointerDown(sentByKeyboard);

  // The form went with the focus on it; a player who moved elsewhere stays there.
  useEffect(() => {
    if (!sending.isSuccess || !sentByKeyboard.current) return;
    sentByKeyboard.current = false;
    if (document.activeElement === document.body) done.current?.focus({ preventScroll: true });
  }, [sending.isSuccess]);

  if (reported || sending.isSuccess) {
    return (
      <p ref={done} className="forum-report forum-report-done" role="status" tabIndex={-1}>
        {reportedMessage}
      </p>
    );
  }

  if (!open) {
    return (
      <div className="forum-report">
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)}>
          Report
        </Button>
      </div>
    );
  }

  const needsNote = reason === 'other';
  const ready = reason !== null && (!needsNote || note.trim() !== '');

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (reason === null || !ready || sending.isPending) return;
    onSend(reason, needsNote ? note.trim() : undefined);
  };

  return (
    <form className="forum-report forum-report-form" onSubmit={submit} noValidate>
      <fieldset className="forum-report-reasons">
        <legend>{`Why are you reporting this ${what}?`}</legend>
        {forumReportReasons.map((choice) => (
          <label key={choice} className="forum-report-reason">
            <input
              type="radio"
              name={name}
              value={choice}
              checked={reason === choice}
              onChange={() => setReason(choice)}
              // Enter on a reason sends the form too.
              onKeyDown={ignoreHeldEnter}
            />
            <span>{reportReasonLabels[choice]}</span>
          </label>
        ))}
      </fieldset>
      {needsNote && (
        <FormField label="What is wrong?" required>
          {(field) => (
            <Textarea
              {...field}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={2}
              maxLength={maxNote}
            />
          )}
        </FormField>
      )}
      <div className="forum-report-actions">
        <Button
          type="submit"
          variant="secondary"
          pending={sending.isPending}
          disabled={!ready && !sending.isPending}
          keepFocusWhilePending
          onClick={(event) => {
            sentByKeyboard.current = event.detail === 0;
          }}
          onKeyDown={ignoreHeldEnter}
        >
          Send report
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            sending.reset();
            setOpen(false);
          }}
        >
          Cancel
        </Button>
      </div>
      {sending.isError && <InlineError message={reportErrorMessage(sending.error, what)} />}
    </form>
  );
}

export default ReportForm;

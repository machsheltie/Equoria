/**
 * PostStewardTools: a steward edits or removes a forum post where they read it
 * (Equoria-puj1e.3, owner ruling q375).
 *
 * Shown only to stewards, closed until asked for. An edit or a removal needs a
 * reason, which goes to the stewards' ledger. Removing a thread's first post
 * removes the thread. The server decides who may act on whose post (never the
 * owner's, one's own, or another steward's) and its refusals show here. The
 * visible change is the post itself: its new words, or its absence.
 */

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ignoreHeldEnter } from '@/lib/utils/ignoreHeldEnter';
import { useRestWhenGone } from '@/hooks/useRestWhenGone';
import { FormField, Textarea } from '@/components/ui/form';
import { InlineError } from '@/components/ui/state';
import { staffErrorMessage } from '@/components/staff/staffMessages';
import { useEditForumPost, useRemoveForumPost } from '@/hooks/api/useStaffContent';
import { useLimitedText } from '@/hooks/useLimitedText';
import { postMaxLength } from '@/constants/communityTextLimits';

const actMessages = {
  400: 'Write the post and a reason first.',
  403: "You cannot change this player's post.",
  404: 'That post is already gone.',
};

export interface PostStewardToolsProps {
  postId: number;
  content: string;
  /** The thread's first post: removing it removes the thread. */
  isFirst: boolean;
  /** Called once the thread is gone. A removed post takes these tools with it. */
  onThreadRemoved?: () => void;
}

export function PostStewardTools({
  postId,
  content,
  isFirst,
  onThreadRemoved,
}: PostStewardToolsProps) {
  const edit = useEditForumPost();
  const remove = useRemoveForumPost();
  const [opened, setOpened] = useState(false);
  // The words the tools were opened on. Once the post says something else they are shut, so
  // older words are never saved over newer ones; a change being sent is waited for.
  const [wordsThen, setWordsThen] = useState(content);
  const open = opened && (wordsThen === content || edit.isPending || remove.isPending);
  const [draft, setDraft] = useState(content);
  const draftBox = useLimitedText(draft, setDraft, postMaxLength);
  const [reason, setReason] = useState('');
  const hasReason = reason.trim() !== '';
  const error = edit.error ?? remove.error;
  // Closed, as after a save: the keyboard in the tools rests on what opens them again.
  const { pressed, rest } = useRestWhenGone<HTMLButtonElement>();

  if (!open) {
    return (
      <Button
        ref={rest}
        type="button"
        variant="ghost"
        size="sm"
        onKeyDown={ignoreHeldEnter}
        onClick={() => {
          if (wordsThen !== content) {
            setReason('');
            edit.reset();
            remove.reset();
          }
          setWordsThen(content);
          setDraft(content);
          setOpened(true);
        }}
      >
        Moderate
      </Button>
    );
  }

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!hasReason || draft.trim() === '') return;
    remove.reset();
    edit.mutate(
      { postId, content: draft.trim(), reason: reason.trim() },
      {
        onSuccess: () => {
          setReason('');
          setOpened(false);
        },
      }
    );
  };

  const removeIt = () => {
    if (!hasReason) return;
    edit.reset();
    remove.mutate(
      { postId, reason: reason.trim() },
      { onSuccess: (result) => result.removed === 'thread' && onThreadRemoved?.() }
    );
  };

  return (
    <form ref={pressed} onSubmit={save} className="mt-3 flex flex-col gap-3" noValidate>
      <FormField label="Post">
        {(field) => <Textarea {...field} {...draftBox} value={draft} rows={4} />}
      </FormField>
      <FormField label="Reason" required>
        {(field) => (
          <Textarea
            {...field}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={2}
            maxLength={1000}
          />
        )}
      </FormField>
      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
          pending={edit.isPending}
          keepFocusWhilePending
          onKeyDown={ignoreHeldEnter}
          disabled={!edit.isPending && (!hasReason || draft.trim() === '' || remove.isPending)}
        >
          Save edit
        </Button>
        <Button
          type="button"
          variant="destructive"
          pending={remove.isPending}
          keepFocusWhilePending
          onKeyDown={ignoreHeldEnter}
          disabled={!remove.isPending && (!hasReason || edit.isPending)}
          onClick={removeIt}
        >
          {isFirst ? 'Remove the thread' : 'Remove post'}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpened(false)}>
          Close
        </Button>
      </div>
      {error && <InlineError message={staffErrorMessage(error, actMessages)} />}
    </form>
  );
}

export default PostStewardTools;

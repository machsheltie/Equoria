/**
 * MessageDetailPanel (extracted from MessagesPage — Equoria-w2kyx)
 *
 * Inline expanded view of a single message: loads full content via
 * useMessage, shows sender/recipient/time header and the body. Rendered
 * beneath a selected MessageRow.
 *
 * Migrated to canonical primitives (Equoria-o5hub community lane):
 * Surface panel (accent border marks the open item), Skeleton loading,
 * InlineError, Button icon close, role-token colors. Message bodies wrap
 * (whitespace-pre-wrap + break-words) so long unbroken content cannot clip.
 *
 * Equoria-10fyr (owner ruling BF-09B-10): under a message they received, a player
 * may report it to the moderators; under any message, they may mute or block the
 * other player. Stewards keep every player reachable and get neither control, and a
 * message to or from a steward offers no mute or block either.
 */

import React from 'react';
import { Clock, X } from 'lucide-react';
import { Surface } from '@/components/ui/Surface';
import { Button } from '@/components/ui/button';
import { Skeleton, InlineError } from '@/components/ui/state';
import { LongText } from '@/components/community/LongText';
import { MessageReport } from '@/components/community/MessageReport';
import {
  PlayerSafetyControls,
  PlayerSafetyUnavailableNotice,
} from '@/components/community/PlayerSafetyControls';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { useMessage } from '@/hooks/api/useMessages';
import { relativeTime } from './constants';

const stewardRoles = ['moderator', 'admin', 'owner'];

export const MessageDetailPanel: React.FC<{ messageId: number; onClose: () => void }> = ({
  messageId,
  onClose,
}) => {
  const { data, isLoading, error } = useMessage(messageId);
  const message = data?.message;
  const auth = useOptionalAuth();
  const viewerId = auth?.user?.id === undefined ? undefined : String(auth.user.id);
  const isSteward = stewardRoles.includes(auth?.userRole ?? 'user');
  const received =
    message !== undefined && viewerId !== undefined && message.recipientId === viewerId;
  const sent = message !== undefined && viewerId !== undefined && message.senderId === viewerId;
  const other = received ? message?.sender : sent ? message?.recipient : undefined;
  // A steward can't be muted or blocked, so a message to or from one offers neither.
  const canBlock = other !== undefined && !isSteward && other.isSteward !== true;

  return (
    <Surface
      variant="panel"
      className="mt-2 border-[var(--role-accent-border)] space-y-3"
      data-testid={`message-detail-${messageId}`}
      id={`message-detail-${messageId}`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          {isLoading && (
            <div className="space-y-2">
              <Skeleton.Line className="w-2/3" />
              <Skeleton.Line className="w-1/3" />
            </div>
          )}
          {error && <InlineError message="Failed to load message content." />}
          {message && (
            <>
              <h3
                className="text-base font-semibold text-role-primary leading-tight break-words"
                style={{ fontFamily: 'var(--font-body)' }}
              >
                {message.subject}
              </h3>
              <div className="flex items-center gap-2 mt-1 flex-wrap text-xs text-role-muted">
                <span className="break-words">
                  From:{' '}
                  <span className="text-role-secondary font-medium">{message.sender.username}</span>
                </span>
                <span>·</span>
                <span className="break-words">
                  To:{' '}
                  <span className="text-role-secondary font-medium">
                    {message.recipient.username}
                  </span>
                </span>
                <span>·</span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3" aria-hidden="true" />
                  {relativeTime(message.createdAt)}
                </span>
              </div>
            </>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="flex-shrink-0 h-8 w-8"
          onClick={onClose}
          aria-label="Close message"
        >
          <X className="w-4 h-4" />
        </Button>
      </div>

      {/* Body */}
      {message && (
        <div className="border-t border-[var(--glass-border)] pt-3">
          <LongText
            text={message.content}
            what="message"
            className="text-sm text-role-secondary leading-relaxed"
          />
          {(received || canBlock) && (
            <div className="community-actions">
              {received && (
                <MessageReport messageId={message.id} reported={message.reportedByMe === true} />
              )}
              {canBlock && other && (
                <PlayerSafetyControls userId={other.id} username={other.username} />
              )}
            </div>
          )}
          {/* The panel's one spoken notice if Mute and Block can't load (Equoria-z13w4). */}
          <PlayerSafetyUnavailableNotice active={canBlock} />
        </div>
      )}
    </Surface>
  );
};

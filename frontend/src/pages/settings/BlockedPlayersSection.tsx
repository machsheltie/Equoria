/**
 * BlockedPlayersSection (Equoria-10fyr, owner ruling BF-09B-10)
 *
 * The players this player muted or blocked, each with a one-click undo. Muting and
 * blocking happen where players meet (a forum post, a message); this is where they
 * are undone later. Nobody on the list is ever told they are on it.
 */

import React from 'react';
import { Button } from '@/components/ui/button';
import { Surface } from '@/components/ui/Surface';
import { ErrorState, InlineError, SectionLoading } from '@/components/ui/state';
import { useClearPlayerBlock, usePlayerBlocks } from '@/hooks/api/usePlayerBlocks';
import { userMessageFor } from '@/lib/http/userMessage';

const kindWords = { mute: 'Muted', block: 'Blocked' } as const;
const undoWords = { mute: 'Unmute', block: 'Unblock' } as const;

export const BlockedPlayersSection: React.FC = () => {
  const blocks = usePlayerBlocks();
  const clear = useClearPlayerBlock();

  return (
    <Surface variant="panel" className="space-y-4" data-testid="settings-blocked">
      <h2 className="type-section-heading">Muted and Blocked Players</h2>
      <p className="text-xs text-role-muted">
        Muting hides a player&apos;s forum threads and posts from you. Blocking does that too, and
        their new messages will not reach you. They are never told.
      </p>

      {blocks.isPending && <SectionLoading label="Loading muted and blocked players" />}

      {blocks.isError && (
        <ErrorState
          title="Could not load your list"
          message={userMessageFor(blocks.error).message}
          retry={{ label: 'Try Again', onClick: () => void blocks.refetch() }}
        />
      )}

      {blocks.isSuccess && blocks.data.players.length === 0 && (
        <p className="text-sm text-role-secondary">You have not muted or blocked anyone.</p>
      )}

      {blocks.isSuccess && blocks.data.players.length > 0 && (
        <ul
          className="divide-y divide-[var(--glass-border)]"
          aria-label="Muted and blocked players"
        >
          {blocks.data.players.map((player) => (
            <li
              key={player.userId}
              className="flex items-center justify-between gap-3 py-3"
              data-testid={`blocked-player-${player.userId}`}
            >
              <span className="min-w-0 break-words text-sm text-role-primary">
                {player.username}
                <span className="ml-2 text-xs text-role-muted">{kindWords[player.kind]}</span>
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-[44px]"
                disabled={clear.isPending}
                pending={clear.isPending && clear.variables === player.userId}
                aria-label={`${undoWords[player.kind]} ${player.username}`}
                onClick={() => clear.mutate(player.userId)}
              >
                {undoWords[player.kind]}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {clear.isError && <InlineError message={userMessageFor(clear.error).message} />}
    </Surface>
  );
};

export default BlockedPlayersSection;

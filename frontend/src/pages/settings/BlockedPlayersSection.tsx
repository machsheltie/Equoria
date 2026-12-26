/**
 * BlockedPlayersSection (Equoria-10fyr, owner ruling BF-09B-10)
 *
 * The players this player muted or blocked, each with a one-click undo. Muting and
 * blocking happen where players meet (a forum post, a message); this is where they
 * are undone later. Nobody can see whose list they are on.
 *
 * Equoria-sj8f3 (Stacey's answers Q-DESK-488..491, 2026-12-07): a mute is untold and
 * forum-only; a block works both ways, in the forum and in messages, and a blocked
 * player who writes is told the other player isn't taking their messages.
 */

import React from 'react';
import '@/styles/settings.css';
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
    <Surface variant="panel" className="settings-blocked" data-testid="settings-blocked">
      <h2 className="type-section-heading">Muted and Blocked Players</h2>
      <p className="settings-note text-role-muted">
        Muting hides a player&apos;s forum threads and posts from you, and they are never told.
        Blocking works both ways: neither of you sees the other&apos;s forum threads and posts, and
        neither of you can message the other.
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
        <p className="settings-copy text-role-secondary">You have not muted or blocked anyone.</p>
      )}

      {blocks.isSuccess && blocks.data.players.length > 0 && (
        <ul className="settings-blocked__list" aria-label="Muted and blocked players">
          {blocks.data.players.map((player) => (
            <li
              key={player.userId}
              className="settings-blocked__player"
              data-testid={`blocked-player-${player.userId}`}
            >
              <span className="settings-blocked__name text-role-primary">
                {player.username}
                <span className="settings-blocked__kind text-role-muted">
                  {kindWords[player.kind]}
                </span>
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="settings-blocked__undo"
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

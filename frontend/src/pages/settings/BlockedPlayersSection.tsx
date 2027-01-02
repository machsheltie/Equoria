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

import React, { useEffect, useRef } from 'react';
import '@/styles/settings.css';
import { Button } from '@/components/ui/button';
import { Surface } from '@/components/ui/Surface';
import { ErrorState, InlineError, SectionLoading } from '@/components/ui/state';
import { useClearPlayerBlock, usePlayerBlocks } from '@/hooks/api/usePlayerBlocks';
import { useForgetOnPointerDown } from '@/hooks/useForgetOnPointerDown';
import { userMessageFor } from '@/lib/http/userMessage';
import { ignoreHeldEnter } from '@/lib/utils/ignoreHeldEnter';

const kindWords = { mute: 'Muted', block: 'Blocked' } as const;
const undoWords = { mute: 'Unmute', block: 'Unblock' } as const;

export const BlockedPlayersSection: React.FC = () => {
  const blocks = usePlayerBlocks();
  const clear = useClearPlayerBlock();

  // A keyboard player's place (Equoria-r4j5y): when the pressed row goes, the next row takes the
  // focus, or the heading when no row follows. Never a button: a second Enter there would take the
  // next player off the list too.
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const pressed = useRef<{ userId: string; after: string[] } | null>(null);
  const stillHere = useRef(false);
  useForgetOnPointerDown(stillHere);
  const players = blocks.data?.players;

  useEffect(() => {
    const press = pressed.current;
    if (!press || !players) return;
    const listed = (userId: string) => players.some((player) => player.userId === userId);
    if (listed(press.userId)) return;
    pressed.current = null;
    if (!stillHere.current || document.activeElement !== document.body) return;
    const next = press.after.find(listed);
    const row = next
      ? list.current?.querySelector<HTMLElement>(`[data-testid="blocked-player-${next}"]`)
      : null;
    (row ?? heading.current)?.focus({ preventScroll: true });
  }, [players]);

  const undo = (userId: string, byKeyboard: boolean) => {
    const ids = players?.map((player) => player.userId) ?? [];
    pressed.current = byKeyboard ? { userId, after: ids.slice(ids.indexOf(userId) + 1) } : null;
    stillHere.current = true;
    clear.mutate(userId);
  };

  return (
    <Surface variant="panel" className="settings-blocked" data-testid="settings-blocked">
      <h2 ref={heading} className="type-section-heading" tabIndex={-1}>
        Muted and Blocked Players
      </h2>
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
        <ul ref={list} className="settings-blocked__list" aria-label="Muted and blocked players">
          {blocks.data.players.map((player) => (
            <li
              key={player.userId}
              className="settings-blocked__player"
              data-testid={`blocked-player-${player.userId}`}
              // Takes the focus when the row above goes; read out by the name and its kind.
              tabIndex={-1}
              aria-labelledby={`blocked-name-${player.userId}`}
            >
              <span
                id={`blocked-name-${player.userId}`}
                className="settings-blocked__name text-role-primary"
              >
                {player.username}{' '}
                <span className="settings-blocked__kind text-role-muted">
                  {kindWords[player.kind]}
                </span>
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="settings-blocked__undo"
                disabled={clear.isPending && clear.variables !== player.userId}
                pending={clear.isPending && clear.variables === player.userId}
                keepFocusWhilePending
                aria-label={`${undoWords[player.kind]} ${player.username}`}
                onClick={(event) => undo(player.userId, event.detail === 0)}
                onKeyDown={ignoreHeldEnter}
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

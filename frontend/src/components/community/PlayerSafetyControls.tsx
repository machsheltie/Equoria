/**
 * PlayerSafetyControls: mute or block another player from where you meet them
 * (a forum post, a direct message), and undo it (Equoria-10fyr, owner ruling
 * BF-09B-10).
 *
 * Mute hides their forum threads and posts from you, and they are never told. Block
 * works both ways (Equoria-sj8f3, Stacey's answers Q-DESK-488..491): neither player
 * sees the other's threads and posts, and neither can message the other. One click each, no
 * confirmation (both are undone the same way); the line beside the buttons is the
 * visible change. A refusal shows in words beside the buttons. Each button's
 * accessible name carries the player's name ("Block Moonrider"), so a list of
 * buttons on a long thread still says whose. If the list of muted and blocked
 * players can't load, the controls say so and offer Try Again instead of vanishing;
 * quietly, since every post on a thread repeats it (10fyr review-2 M-C). The page
 * carries one PlayerSafetyUnavailableNotice, so a screen reader hears it once
 * (Equoria-z13w4).
 */

import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/state';
import {
  useClearPlayerBlock,
  usePlayerBlocks,
  useSetPlayerBlock,
} from '@/hooks/api/usePlayerBlocks';
import type { PlayerBlockKind } from '@/lib/api/playerBlocks';
import type { ApiError } from '@/lib/http/types';
import { userMessageFor } from '@/lib/http/userMessage';
import '@/styles/playerSafety.css';

/** What the player sees once they muted or blocked someone. */
export const playerSafetyStatus: Record<PlayerBlockKind, (_username: string) => string> = {
  mute: (username) => `You muted ${username}. Their posts are hidden from you.`,
  block: (username) =>
    `You blocked ${username}. Their posts are hidden and their messages will not reach you.`,
};

/** When the list of muted and blocked players could not load. */
export const playerSafetyUnavailable = 'Mute and Block are unavailable right now.';

function safetyErrorMessage(error: unknown): string {
  const apiError = (error ?? {}) as Partial<ApiError>;
  if (apiError.code === 'playerBlockStaff') return 'Stewards cannot be blocked or muted.';
  if (apiError.statusCode === 404) return 'That player could not be found.';
  return userMessageFor(error).message;
}

/**
 * The page's one spoken notice that Mute and Block are unavailable (Equoria-z13w4).
 * Place it once on a page that shows PlayerSafetyControls; `active` is whether any
 * are shown, so a page without them never asks for the list. The live region stays
 * mounted and is filled only while the list has failed, so the change is announced.
 */
export function PlayerSafetyUnavailableNotice({ active }: { active: boolean }) {
  const blocks = usePlayerBlocks(active);
  const unavailable = active && blocks.data === undefined && blocks.isError;
  return (
    <p className="sr-only" role="status">
      {unavailable ? playerSafetyUnavailable : ''}
    </p>
  );
}

export interface PlayerSafetyControlsProps {
  userId: string;
  username: string;
}

export function PlayerSafetyControls({ userId, username }: PlayerSafetyControlsProps) {
  const blocks = usePlayerBlocks();
  const setBlock = useSetPlayerBlock();
  const clearBlock = useClearPlayerBlock();

  // Until the list is known the controls wait rather than guess the current state.
  if (blocks.data === undefined) {
    if (!blocks.isError) return null;
    return (
      <div className="player-safety" data-testid={`player-safety-${userId}`}>
        <div className="player-safety-actions">
          <p className="player-safety-status">{playerSafetyUnavailable}</p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={blocks.isFetching}
            onClick={() => void blocks.refetch()}
          >
            Try Again
          </Button>
        </div>
      </div>
    );
  }

  const kind = blocks.data.players.find((player) => player.userId === userId)?.kind ?? null;
  const pending = setBlock.isPending || clearBlock.isPending;
  const failed = setBlock.isError ? setBlock.error : clearBlock.isError ? clearBlock.error : null;

  const choose = (next: PlayerBlockKind) => {
    clearBlock.reset();
    setBlock.mutate({ userId, kind: next, username });
  };
  const undo = () => {
    setBlock.reset();
    clearBlock.mutate(userId);
  };

  return (
    <div className="player-safety" data-testid={`player-safety-${userId}`}>
      {kind !== null && (
        <p className="player-safety-status" role="status">
          {playerSafetyStatus[kind](username)}
        </p>
      )}
      <div className="player-safety-actions">
        {kind === null && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            aria-label={`Mute ${username}`}
            onClick={() => choose('mute')}
          >
            Mute
          </Button>
        )}
        {kind === 'mute' && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            aria-label={`Unmute ${username}`}
            onClick={undo}
          >
            Unmute
          </Button>
        )}
        {kind !== 'block' && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            aria-label={`Block ${username}`}
            onClick={() => choose('block')}
          >
            Block
          </Button>
        )}
        {kind === 'block' && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            aria-label={`Unblock ${username}`}
            onClick={undo}
          >
            Unblock
          </Button>
        )}
      </div>
      {failed !== null && <InlineError message={safetyErrorMessage(failed)} />}
    </div>
  );
}

export default PlayerSafetyControls;

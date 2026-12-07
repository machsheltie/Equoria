/**
 * PlayerSafetyControls: mute or block another player from where you meet them
 * (a forum post, a direct message), and undo it (Equoria-10fyr, owner ruling
 * BF-09B-10).
 *
 * Mute hides their forum threads and posts from you. Block does that too and stops
 * their new messages reaching you. They are never told. One click each, no
 * confirmation (both are undone the same way); the line beside the buttons is the
 * visible change. A refusal shows in words beside the buttons.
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

function safetyErrorMessage(error: unknown): string {
  const apiError = (error ?? {}) as Partial<ApiError>;
  if (apiError.code === 'playerBlockStaff') return 'Stewards cannot be blocked or muted.';
  if (apiError.statusCode === 404) return 'That player could not be found.';
  return userMessageFor(error).message;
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
  if (!blocks.isSuccess) return null;

  const kind = blocks.data.players.find((player) => player.userId === userId)?.kind ?? null;
  const pending = setBlock.isPending || clearBlock.isPending;
  const failed = setBlock.isError ? setBlock.error : clearBlock.isError ? clearBlock.error : null;

  const choose = (next: PlayerBlockKind) => {
    clearBlock.reset();
    setBlock.mutate({ userId, kind: next });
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
            onClick={() => choose('mute')}
          >
            Mute
          </Button>
        )}
        {kind === 'mute' && (
          <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={undo}>
            Unmute
          </Button>
        )}
        {kind !== 'block' && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => choose('block')}
          >
            Block
          </Button>
        )}
        {kind === 'block' && (
          <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={undo}>
            Unblock
          </Button>
        )}
      </div>
      {failed !== null && <InlineError message={safetyErrorMessage(failed)} />}
    </div>
  );
}

export default PlayerSafetyControls;

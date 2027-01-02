/**
 * WeeklyRewardClaim (Equoria-m1wpx, slice 7): one week's reward and its claim button.
 *
 * One click claims; there is no confirm page and no receipt. The reward's name is on the
 * button itself. A refusal is said in plain words (the server's `code` is read for wording
 * only and is never shown), and the page re-reads the server's rows afterwards, so the
 * screen never keeps a claim the server did not make.
 */

import { useId } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { ignoreHeldEnter } from '@/lib/utils/ignoreHeldEnter';
import { useRestWhenGone } from '@/hooks/useRestWhenGone';
import { InlineError } from '@/components/ui/state';
import { useClaimWeeklyReward } from '@/hooks/api/useWeeklyTasks';
import type { WeeklyReward } from '@/lib/api/weeklyTasks';
import { userMessageFor } from '@/lib/http/userMessage';

export interface WeeklyRewardClaimProps {
  weekKey: string;
  reward: WeeklyReward | null;
  claimed: boolean;
  /** The week's claim window is open (an owed week always is). */
  claimOpen: boolean;
  /** The player has earned it: enough tasks are done, or the game owes the week. */
  earned: boolean;
  /** How many more tasks earn it, when it is not earned yet. */
  tasksToGo: number;
  /** ISO time the window closes; omitted for an owed week, which never closes. */
  claimClosesAt?: string | null;
  /** Called once the server has taken this week's claim, so the page can keep the confirmation. */
  onClaimed?: (weekKey: string) => void;
}

const refusalWords: Record<string, string> = {
  notUnlocked: 'This week’s tasks are not finished yet.',
  closed: 'The time to claim this reward has passed.',
  notPublished: 'This reward is not ready yet.',
  noWeek: 'This reward is not ready yet.',
};

const closingFormat = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  timeZone: 'America/New_York',
});

/** The window closes at a midnight; say the last day it can still be claimed. */
function lastClaimDay(claimClosesAt: string): string | null {
  const closes = new Date(claimClosesAt);
  if (Number.isNaN(closes.getTime())) return null;
  return closingFormat.format(new Date(closes.getTime() - 60_000));
}

export function WeeklyRewardClaim({
  weekKey,
  reward,
  claimed,
  claimOpen,
  earned,
  tasksToGo,
  claimClosesAt = null,
  onClaimed,
}: WeeklyRewardClaimProps) {
  const claim = useClaimWeeklyReward();
  const statusId = useId();
  // The button goes once the reward is claimed or its time has passed: a keyboard on it moves
  // to the link in its place, or to the line that says so.
  const { pressed, rest } = useRestWhenGone<HTMLAnchorElement & HTMLParagraphElement>();
  const isClaimed = claimed || claim.isSuccess;
  const pieceName = reward?.name ?? 'the reward';
  const lastDay = claimClosesAt ? lastClaimDay(claimClosesAt) : null;
  const canClaim = earned && claimOpen && !isClaimed && reward !== null;
  const errorWords = claim.isError
    ? ((claim.error.code && refusalWords[claim.error.code]) ?? userMessageFor(claim.error).message)
    : null;

  let status: string;
  if (isClaimed) {
    status = 'Claimed. It is waiting in your inventory.';
  } else if (!claimOpen) {
    status = 'The time to claim this reward has passed.';
  } else if (earned) {
    status = lastDay ? `Yours to claim until the end of ${lastDay}.` : 'Yours to claim.';
  } else {
    status = `Finish ${tasksToGo} more ${tasksToGo === 1 ? 'task' : 'tasks'} to earn it.`;
  }

  return (
    <div
      className="weekly-board__reward"
      data-claimable={canClaim ? 'true' : 'false'}
      data-testid={`weekly-reward-${weekKey}`}
    >
      <div className="weekly-board__reward-text">
        <p className="weekly-board__reward-name">{pieceName}</p>
        {reward?.description ? (
          <p className="weekly-board__reward-description">{reward.description}</p>
        ) : null}
        <p
          ref={isClaimed ? undefined : rest}
          tabIndex={-1}
          className="weekly-board__reward-status"
          id={statusId}
          role="status"
        >
          {status}
        </p>
      </div>
      {isClaimed ? (
        <Link
          ref={rest}
          className="weekly-board__reward-link"
          to="/inventory"
          onKeyDown={ignoreHeldEnter}
        >
          See it in your inventory
        </Link>
      ) : claimOpen ? (
        <Button
          ref={pressed}
          type="button"
          disabled={!canClaim}
          pending={claim.isPending}
          keepFocusWhilePending
          onKeyDown={ignoreHeldEnter}
          onClick={() => claim.mutate(weekKey, { onSuccess: () => onClaimed?.(weekKey) })}
          aria-describedby={statusId}
          data-testid={`weekly-claim-${weekKey}`}
        >
          Claim {pieceName}
        </Button>
      ) : null}
      {errorWords && errorWords !== status ? (
        <div className="weekly-board__reward-error">
          <InlineError message={errorWords} />
        </div>
      ) : null}
    </div>
  );
}

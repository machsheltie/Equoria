/**
 * OwedWeeklyRewards (Equoria-m1wpx, slice 7): weeks the game owes the player.
 *
 * A week an outage took whole is owed once and stays open until it is claimed (owner ruling
 * Q-DESK-581). Each is claimed with the same one-click control as the current week.
 */

import type { OwedWeeklyReward } from '@/lib/api/weeklyTasks';
import { WeeklyRewardClaim } from './WeeklyRewardClaim';

const dayFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC',
});

/** "the week of December 7" from the Monday key (a calendar date, so UTC noon is safe). */
function weekOf(weekKey: string): string {
  const monday = new Date(`${weekKey}T12:00:00Z`);
  return Number.isNaN(monday.getTime())
    ? 'an earlier week'
    : `the week of ${dayFormat.format(monday)}`;
}

export function OwedWeeklyRewards({
  owed,
  onClaimed,
}: {
  owed: OwedWeeklyReward[];
  onClaimed?: (weekKey: string) => void;
}) {
  if (owed.length === 0) return null;
  return (
    <section className="weekly-board__section" aria-labelledby="weekly-owed-heading">
      <h2 id="weekly-owed-heading" className="weekly-board__heading">
        Owed to you
      </h2>
      <p className="weekly-board__note">
        The game was down for {owed.length === 1 ? 'a week' : 'whole weeks'}, so{' '}
        {owed.length === 1 ? 'its reward is' : 'their rewards are'} yours without finishing the
        tasks.
      </p>
      <ul className="weekly-board__owed-list">
        {owed.map((week) => (
          <li
            key={week.weekKey}
            className="weekly-board__owed"
            data-testid={`weekly-owed-${week.weekKey}`}
          >
            <h3 className="weekly-board__owed-title">
              {week.themeName}, {weekOf(week.weekKey)}
            </h3>
            <WeeklyRewardClaim
              weekKey={week.weekKey}
              reward={week.reward}
              claimed={false}
              claimOpen={week.claimable}
              earned
              tasksToGo={0}
              onClaimed={onClaimed}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

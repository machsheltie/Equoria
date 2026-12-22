/**
 * Seasonal Events (Equoria-m1wpx, slice 7; owner ruling Q-DESK-589: under COMPETE).
 *
 * The month's theme and this week's tasks. Every player gets the same five; any four earn
 * one piece of the theme tack. The week starts Monday at midnight Eastern (Q-DESK-570), so a
 * week finished late on Sunday can still be claimed after Monday; that earlier week appears
 * above this one while it is open. Weeks an outage took are granted by the nightly job
 * (Q-DESK-661); the page never lists or claims them.
 *
 * The "Coming up" strip under the opening (Equoria-y82j8, Q-DESK-906 A) has its own read, so
 * its failure never takes the tasks with it.
 *
 * Composition: an open page in a register's voice, not a dashboard. The theme leads, the
 * tasks are written lines with progress in words, and the reward closes the page as a plaque
 * with the claim button. States are separate: loading, error with a real retry, and empty
 * ("No theme this month") only after successful reads of both the tasks and the strip. Authored
 * CSS: styles/seasonalEvents.css.
 */

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ErrorState, InlineError, SectionLoading } from '@/components/ui/state';
import { SeasonalComingUp } from '@/components/competition/SeasonalComingUp';
import { WeeklyRewardClaim } from '@/components/competition/WeeklyRewardClaim';
import { WeeklyTaskList } from '@/components/competition/WeeklyTaskList';
import { useSeasonalComingUp } from '@/hooks/api/useSeasonalComingUp';
import { useWeeklyTasks } from '@/hooks/api/useWeeklyTasks';
import type { WeeklyTaskWeek } from '@/lib/api/weeklyTasks';
import { userMessageFor } from '@/lib/http/userMessage';
import '@/styles/seasonalEvents.css';

const dayFormat = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC',
});

/** The Monday and Sunday of the week whose Monday key (a calendar date) is given. */
function weekDays(weekKey: string): [Date, Date] | null {
  const monday = new Date(`${weekKey}T12:00:00Z`);
  if (Number.isNaN(monday.getTime())) return null;
  return [monday, new Date(monday.getTime() + 6 * 24 * 60 * 60 * 1000)];
}

/** "Monday, December 7 to Sunday, December 13". */
function weekRange(weekKey: string): string | null {
  const days = weekDays(weekKey);
  return days && `${dayFormat.format(days[0])} to ${dayFormat.format(days[1])}`;
}

function crossesMonths(weekKey: string): boolean {
  const days = weekDays(weekKey);
  return days !== null && days[0].getUTCMonth() !== days[1].getUTCMonth();
}

function tasksToGo(week: WeeklyTaskWeek): number {
  return Math.max(0, week.unlockCount - week.doneCount);
}

/** How the week stands, in a sentence: "Any 4 of these 5 earn it. 2 are done." */
function standing(week: WeeklyTaskWeek): string {
  const total = week.tasks.length;
  return `Any ${week.unlockCount} of these ${total} earn the reward. ${week.doneCount} ${
    week.doneCount === 1 ? 'is' : 'are'
  } done.`;
}

/**
 * The page's opening line. A week keeps the theme of its Monday (Q-DESK-574), so on the first
 * days of a month the tasks may still be last month's; then nothing says that theme is in season.
 * `today` is the server's Eastern date. Until it is read (never the device's clock), a week that
 * crosses months says neither.
 */
function opening(week: WeeklyTaskWeek | null, today: string | undefined): string {
  if (!week) {
    return 'Each month has a theme, and each week brings five small tasks that earn a piece of its tack.';
  }
  const reward = 'Finish four of the week’s five tasks and a piece of its tack is yours.';
  if (today && today.slice(0, 7) > week.weekKey.slice(0, 7)) {
    return `This week still belongs to ${week.themeName}. ${reward}`;
  }
  if (!today && crossesMonths(week.weekKey)) {
    return `This week’s tasks belong to ${week.themeName}. ${reward}`;
  }
  return `${week.themeName} is in season. Finish four of the week’s five tasks and a piece of the theme tack is yours.`;
}

function WeekBoard({
  week,
  previous = false,
  onClaimed,
}: {
  week: WeeklyTaskWeek;
  previous?: boolean;
  onClaimed?: (weekKey: string) => void;
}) {
  const range = weekRange(week.weekKey);
  const headingId = `weekly-heading-${week.weekKey}`;
  return (
    <section className="weekly-board__section" aria-labelledby={headingId}>
      <h2 id={headingId} className="weekly-board__heading">
        {previous ? 'Last week’s reward is still open' : 'This week’s tasks'}
      </h2>
      {range ? <p className="weekly-board__note">{range}</p> : null}
      {previous ? (
        <p className="weekly-board__note">{week.themeName}</p>
      ) : (
        <p className="weekly-board__standing">{standing(week)}</p>
      )}
      <WeeklyTaskList tasks={week.tasks} />
      <WeeklyRewardClaim
        weekKey={week.weekKey}
        reward={week.reward}
        claimed={week.claimed}
        claimOpen={week.claimOpen}
        earned={week.unlocked}
        tasksToGo={tasksToGo(week)}
        claimClosesAt={week.claimClosesAt}
        onClaimed={onClaimed}
      />
    </section>
  );
}

const SeasonalEventsPage = () => {
  const current = useWeeklyTasks();
  const comingUp = useSeasonalComingUp();
  const previousKey = current.data?.previousWeekKey ?? null;
  const previous = useWeeklyTasks(previousKey, previousKey !== null);

  const week = current.data?.week ?? null;
  // Only a strip that has been read can say the month has no theme.
  const noTheme = comingUp.data !== undefined && !comingUp.data.themeName;

  // What this player claimed on this page stays on screen with its confirmation: the server
  // re-read drops a claimed week, which would take the "Claimed" line and inventory link with it.
  const [claimedHere, setClaimedHere] = useState<string[]>([]);
  const seen = useRef(new Map<string, WeeklyTaskWeek>());
  const noteClaimed = (weekKey: string) =>
    setClaimedHere((keys) => (keys.includes(weekKey) ? keys : [...keys, weekKey]));

  // The earlier week matters only while its reward can still be claimed (earned, unclaimed, open).
  const earlier = previous.data?.week;
  const earlierOpen = earlier != null && !earlier.claimed && earlier.claimOpen && earlier.unlocked;
  if (earlier && earlierOpen) seen.current.set(earlier.weekKey, earlier);
  const keptEarlier = previousKey ? seen.current.get(previousKey) : undefined;
  const earlierToShow = earlierOpen
    ? earlier
    : keptEarlier && previousKey && claimedHere.includes(previousKey)
      ? keptEarlier
      : null;

  return (
    <div className="weekly-board" data-testid="seasonal-events-page">
      <header className="weekly-board__hero">
        <h1 className="weekly-board__title">Seasonal Events</h1>
        <p className="weekly-board__lede">{opening(week, comingUp.data?.today)}</p>
      </header>

      <SeasonalComingUp />

      {current.isPending ? (
        <SectionLoading label="Reading the week’s board" />
      ) : current.isError ? (
        <ErrorState
          title="This week’s board could not be read"
          message={userMessageFor(current.error).message}
          retry={
            userMessageFor(current.error).retryable
              ? { label: 'Try Again', onClick: () => void current.refetch() }
              : undefined
          }
        />
      ) : (
        <>
          {previous.isError && previousKey ? (
            <div className="weekly-board__aside" data-testid="weekly-earlier-error">
              <InlineError message="Last week’s reward could not be checked." />
              <Button
                type="button"
                variant="outline"
                size="sm"
                pending={previous.isFetching}
                onClick={() => void previous.refetch()}
              >
                Try Again
              </Button>
            </div>
          ) : null}
          {earlierToShow ? (
            <WeekBoard
              key={earlierToShow.weekKey}
              week={earlierToShow}
              previous
              onClaimed={noteClaimed}
            />
          ) : null}
          {week ? (
            <WeekBoard key={week.weekKey} week={week} onClaimed={noteClaimed} />
          ) : (
            <section className="weekly-board__section" data-testid="weekly-empty">
              {/* A month can have its theme and still have no tasks this week. */}
              <h2 className="weekly-board__heading">
                {noTheme ? 'No theme this month' : 'No tasks this week'}
              </h2>
              <p className="weekly-board__note">
                {noTheme
                  ? 'There are no seasonal tasks this week. When the next theme opens, its tasks will be posted here.'
                  : 'There are no seasonal tasks this week. When the next ones are set, they will be posted here.'}
              </p>
            </section>
          )}
        </>
      )}
    </div>
  );
};

export default SeasonalEventsPage;

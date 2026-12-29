/**
 * StaffSeasonal: the Head Admin's seasonal scheduling in the Steward's Office
 * (Equoria-m1wpx, slice 8; owner rulings Q-DESK-572, 573, 579, 580).
 *
 * Pick a month, name its theme, choose its themed tack pieces and publish it. Once
 * a theme is published each week of the month is given its five tasks and one
 * reward piece; saving a week publishes it to players. What can no longer change is
 * shown read-only with the reason, in plain words: the theme's pieces are fixed from
 * 00:00 Eastern on the 1st (draft or published), a week from 00:00 Eastern on its
 * Monday, the theme's Parades once they have opened, and a week once players have progress. The server's refusals are shown
 * only through seasonalWords.ts, never as codes.
 *
 * Just a game (owner ruling 2026-10-26): no confirm page, no receipt. A save is the
 * page itself changing; a refusal is a sentence beside its control.
 */

import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormField, Input, Select, Textarea } from '@/components/ui/form';
import { InlineError } from '@/components/ui/state';
import { isCheckinRequired, statusOf } from '@/hooks/api/useStaff';
import {
  usePublishSeasonalTheme,
  useSaveSeasonalTheme,
  useSaveSeasonalWeek,
  useSeasonalOptions,
  useSeasonalTheme,
  useSeasonalWeek,
} from '@/hooks/api/useStaffSeasonal';
import type {
  SeasonalOptions,
  SeasonalTheme,
  WeeklySet,
  WeeklyTaskEntry,
} from '@/lib/api/staffSeasonal';
import { gameDateKey } from '@/lib/gameTime';
import { monthWords, nextMonthKey, seasonalError, weekWords } from './seasonalWords';
import StaffSection from './StaffSection';
import { themeNameMaxLength, themeStoryMaxLength } from '@/constants/staffTextLimits';
import { paradesReady, StaffSeasonalParades } from './StaffSeasonalParades';
import '@/styles/staffSeasonal.css';

const taskCount = 5;

/** The story as a save sends it: blank means none. */
const storyToSave = (story: string | null | undefined) => (story?.trim() ? story : null);
const sameIds = (one: string[], other: string[]) =>
  [...one].sort().join() === [...other].sort().join();

function useCheckinWatch(errors: unknown[], onCheckinRequired: () => void) {
  const lapsed = errors.some(isCheckinRequired);
  useEffect(() => {
    if (lapsed) onCheckinRequired();
  }, [lapsed, onCheckinRequired]);
}

function MonthChoice({
  monthKey,
  selected,
  onPick,
}: {
  monthKey: string;
  selected: boolean;
  onPick: () => void;
}) {
  const theme = useSeasonalTheme(monthKey);
  const state = theme.data
    ? theme.data.status === 'published'
      ? 'published'
      : 'draft'
    : statusOf(theme.error) === 404
      ? 'no theme yet'
      : '';
  return (
    <li>
      <Button
        variant={selected ? 'default' : 'secondary'}
        className="h-auto min-h-11 whitespace-normal text-balance"
        aria-pressed={selected}
        onClick={onPick}
      >
        {monthWords(monthKey)}
        {state ? ` (${state})` : ''}
      </Button>
    </li>
  );
}

function PieceList({ names }: { names: string[] }) {
  if (names.length === 0) return <p className="staff-seasonal__note">No pieces chosen.</p>;
  return (
    <ul aria-label="Theme pieces" className="staff-seasonal__list staff-seasonal__list--bullets">
      {names.map((name) => (
        <li key={name}>{name}</li>
      ))}
    </ul>
  );
}

function ThemeForm({
  monthKey,
  theme,
  options,
  month,
  onCheckinRequired,
}: {
  monthKey: string;
  theme: SeasonalTheme | null;
  options: SeasonalOptions;
  month: { started: boolean; over: boolean };
  onCheckinRequired: () => void;
}) {
  const [name, setName] = useState(theme?.name ?? '');
  const [story, setStory] = useState(theme?.story ?? '');
  const [itemIds, setItemIds] = useState<string[]>(theme?.items.map((item) => item.itemId) ?? []);
  const [disciplines, setDisciplines] = useState<string[]>(theme?.parades?.disciplines ?? []);
  const [entryFee, setEntryFee] = useState<number | string>(theme?.parades?.entryFee ?? '');
  const save = useSaveSeasonalTheme(monthKey);
  const publish = usePublishSeasonalTheme(monthKey);
  useCheckinWatch([save.error, publish.error], onCheckinRequired);

  const piecesFrozen = month.started;
  const toggle = (itemId: string) =>
    setItemIds((ids) =>
      ids.includes(itemId) ? ids.filter((id) => id !== itemId) : [...ids, itemId]
    );
  const names = (theme?.items ?? []).map((item) => item.name ?? item.itemId);
  const parades = {
    disciplines,
    entryFee: disciplines.length === 0 || entryFee === '' ? null : Number(entryFee),
  };
  const paradesChanged =
    parades.disciplines.join() !== (theme?.parades?.disciplines ?? []).join() ||
    parades.entryFee !== (theme?.parades?.entryFee ?? null);
  const savedItemIds = theme?.items.map((item) => item.itemId) ?? [];
  const detailsChanged =
    name.trim() !== (theme?.name ?? '').trim() ||
    storyToSave(story) !== storyToSave(theme?.story) ||
    !(piecesFrozen || sameIds(itemIds, savedItemIds));

  if (month.over) {
    return (
      <div className="staff-seasonal__stack staff-seasonal__stack--tight">
        <p className="staff-seasonal__note">
          This month is over, so its theme can no longer be changed.
        </p>
        <p className="staff-seasonal__text">
          {theme?.name}
          {theme?.story ? `: ${theme.story}` : ''}
        </p>
        <PieceList names={names} />
      </div>
    );
  }

  return (
    <div className="staff-seasonal__stack staff-seasonal__stack--wide">
      <FormField label="Theme name">
        {(field) => (
          <Input
            {...field}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={themeNameMaxLength}
          />
        )}
      </FormField>
      <FormField label="Theme story (optional)">
        {(field) => (
          <Textarea
            {...field}
            rows={3}
            value={story}
            onChange={(e) => setStory(e.target.value)}
            maxLength={themeStoryMaxLength}
          />
        )}
      </FormField>
      {piecesFrozen ? (
        <div className="staff-seasonal__stack staff-seasonal__stack--snug">
          <p className="staff-seasonal__note">
            This month has started, so its pieces can no longer be set or changed. The name and
            story still can.
          </p>
          <PieceList names={names} />
        </div>
      ) : (
        <fieldset className="staff-seasonal__stack staff-seasonal__stack--tight">
          <legend className="staff-seasonal__text">Themed tack pieces</legend>
          {options.pieces.map((piece) => (
            <label key={piece.itemId} className="staff-seasonal__check">
              <input
                type="checkbox"
                checked={itemIds.includes(piece.itemId)}
                onChange={() => toggle(piece.itemId)}
              />
              {piece.name}
            </label>
          ))}
        </fieldset>
      )}
      <StaffSeasonalParades
        monthKey={monthKey}
        disciplines={disciplines}
        entryFee={entryFee}
        onDisciplines={setDisciplines}
        onEntryFee={setEntryFee}
        monthStarted={month.started}
        published={theme?.status === 'published'}
        opened={Boolean(theme?.parades?.openedAt)}
      />
      <div className="staff-seasonal__actions">
        <Button
          pending={save.isPending}
          disabled={name.trim() === '' || !paradesReady(disciplines, entryFee)}
          onClick={() =>
            save.mutate({
              name: name.trim(),
              story: storyToSave(story),
              itemIds: piecesFrozen ? savedItemIds : itemIds,
              ...(paradesChanged ? { parades } : {}),
            })
          }
        >
          {theme ? 'Save theme' : 'Create theme'}
        </Button>
        {theme?.status === 'draft' && (
          <Button
            variant="secondary"
            pending={publish.isPending}
            disabled={detailsChanged || paradesChanged || save.isPending}
            onClick={() => publish.mutate()}
          >
            Publish theme
          </Button>
        )}
      </div>
      {theme?.status === 'draft' && (detailsChanged || paradesChanged) && (
        <p className="staff-seasonal__note">
          {detailsChanged
            ? 'Save your changes before you publish the theme.'
            : 'Save the theme’s Parades before you publish it.'}
        </p>
      )}
      {theme?.status === 'published' && (
        <p role="status" className="staff-seasonal__note">
          This theme is published.
        </p>
      )}
      {theme?.status === 'draft' && (
        <p className="staff-seasonal__note">
          A draft is not shown to players. Publish it before setting the month’s weeks.
        </p>
      )}
      {save.isError && <InlineError message={seasonalError(save.error)} />}
      {publish.isError && <InlineError message={seasonalError(publish.error)} />}
    </div>
  );
}

const choiceOf = (task: { kind: string; target: number }) => `${task.kind}:${task.target}`;

function TaskList({ tasks }: { tasks: WeeklyTaskEntry[] }) {
  return (
    <ol aria-label="Tasks" className="staff-seasonal__list staff-seasonal__list--numbers">
      {tasks.map((task) => (
        <li key={task.position}>{task.label}</li>
      ))}
    </ol>
  );
}

function WeekForm({
  weekKey,
  theme,
  options,
  initialTasks,
  initialReward,
  isNew,
  onCheckinRequired,
}: {
  weekKey: string;
  theme: SeasonalTheme;
  options: SeasonalOptions;
  initialTasks: { kind: string; target: number }[];
  initialReward: string;
  isNew: boolean;
  onCheckinRequired: () => void;
}) {
  const [choices, setChoices] = useState(initialTasks.map(choiceOf));
  const [reward, setReward] = useState(initialReward);
  const save = useSaveSeasonalWeek(weekKey);
  useCheckinWatch([save.error], onCheckinRequired);

  const choiceOptions = options.taskKinds.flatMap((kind) =>
    kind.labels.map((label, index) => ({ value: `${kind.kind}:${index + 1}`, label }))
  );
  const kinds = choices.map((choice) => choice.split(':')[0]);
  const duplicate = new Set(kinds).size !== kinds.length;
  const ready = choices.length === taskCount && !duplicate && reward !== '';
  const rewardOptions = theme.items.map((item) => ({
    value: item.itemId,
    label: item.name ?? item.itemId,
  }));

  return (
    <div className="staff-seasonal__stack staff-seasonal__stack--roomy">
      {choices.map((choice, index) => (
        <FormField key={index} label={`Task ${index + 1}`}>
          {(field) => (
            <Select
              {...field}
              value={choice}
              options={choiceOptions}
              onChange={(e) =>
                setChoices((all) => all.map((one, at) => (at === index ? e.target.value : one)))
              }
            />
          )}
        </FormField>
      ))}
      {duplicate && (
        <InlineError message="Each of the five tasks must be a different sort of task." />
      )}
      <FormField label="Reward piece">
        {(field) => (
          <Select
            {...field}
            value={reward}
            placeholder="Choose the reward"
            options={rewardOptions}
            onChange={(e) => setReward(e.target.value)}
          />
        )}
      </FormField>
      <div>
        <Button
          pending={save.isPending}
          disabled={!ready}
          onClick={() =>
            save.mutate({
              rewardItemId: reward,
              tasks: choices.map((choice) => {
                const [kind, target] = choice.split(':');
                return { kind, target: Number(target) };
              }),
            })
          }
        >
          {isNew ? 'Publish this week' : 'Save this week'}
        </Button>
      </div>
      {save.isError && <InlineError message={seasonalError(save.error)} />}
    </div>
  );
}

function Week({
  weekKey,
  set,
  theme,
  options,
  today,
  onCheckinRequired,
}: {
  weekKey: string;
  set: WeeklySet | null;
  theme: SeasonalTheme;
  options: SeasonalOptions;
  today: string;
  onCheckinRequired: () => void;
}) {
  const started = today >= weekKey;
  const week = useSeasonalWeek(weekKey, !started && set === null);
  useCheckinWatch([week.error], onCheckinRequired);

  let body: React.ReactNode;
  if (started) {
    body = set ? (
      <>
        <p className="staff-seasonal__note">
          This week has started, so its tasks and reward are fixed.
        </p>
        <TaskList tasks={set.tasks} />
        <p className="staff-seasonal__text">Reward: {set.reward.name}</p>
      </>
    ) : (
      <p className="staff-seasonal__note">
        This week has started and no tasks were published for it, so it stays without tasks.
      </p>
    );
  } else if (set) {
    body = (
      <WeekForm
        key={`${weekKey}-${set.reward.itemId}-${set.tasks.map((t) => `${t.kind}${t.target}`).join()}`}
        weekKey={weekKey}
        theme={theme}
        options={options}
        initialTasks={set.tasks}
        initialReward={set.reward.itemId}
        isNew={false}
        onCheckinRequired={onCheckinRequired}
      />
    );
  } else if (week.isError) {
    body = <InlineError message={seasonalError(week.error)} />;
  } else if (week.data) {
    body = (
      <>
        <p className="staff-seasonal__note">
          Not published yet. These are the game’s suggested tasks; change any you like.
        </p>
        <WeekForm
          weekKey={weekKey}
          theme={theme}
          options={options}
          initialTasks={week.data.suggestion.tasks}
          initialReward=""
          isNew
          onCheckinRequired={onCheckinRequired}
        />
      </>
    );
  } else {
    body = <p className="staff-seasonal__note">Loading the week…</p>;
  }

  return (
    <li className="staff-seasonal__week">
      <h4 className="staff-seasonal__week-title">
        {weekWords(weekKey)}
        {set ? ' (published)' : ''}
      </h4>
      {body}
    </li>
  );
}

function MonthPanel({
  monthKey,
  currentMonth,
  onCheckinRequired,
}: {
  monthKey: string;
  currentMonth: string;
  onCheckinRequired: () => void;
}) {
  const options = useSeasonalOptions();
  const theme = useSeasonalTheme(monthKey);
  useCheckinWatch([options.error, theme.error], onCheckinRequired);
  const missing = statusOf(theme.error) === 404;
  const month = { started: currentMonth >= monthKey, over: currentMonth > monthKey };

  if (options.isError) return <InlineError message={seasonalError(options.error)} />;
  if (theme.isError && !missing) return <InlineError message={seasonalError(theme.error)} />;
  if (!options.data || (!theme.data && !missing)) {
    return <p className="staff-seasonal__note">Loading…</p>;
  }
  if (missing && month.started) {
    return (
      <p className="staff-seasonal__note">
        {monthWords(monthKey)} {month.over ? 'is over' : 'has already started'} and has no theme, so
        one can no longer be made for it.
      </p>
    );
  }
  const today = gameDateKey(new Date());
  return (
    <div className="staff-seasonal__stack staff-seasonal__stack--section">
      <ThemeForm
        key={`${monthKey}-${theme.data?.name ?? ''}-${theme.data?.story ?? ''}-${theme.data?.items.map((item) => item.itemId).join(',') ?? ''}-${JSON.stringify(theme.data?.parades ?? null)}`}
        monthKey={monthKey}
        theme={theme.data ?? null}
        options={options.data}
        month={month}
        onCheckinRequired={onCheckinRequired}
      />
      {theme.data?.status === 'published' && (
        <div>
          <h3 className="type-section-heading">The weeks of {monthWords(monthKey)}</h3>
          <p className="staff-seasonal__note staff-seasonal__note--spaced">
            Each week has five tasks, and any four earn the reward. A week is fixed from 00:00
            Eastern on its Monday, or sooner once players have made progress in it.
          </p>
          <ul className="staff-seasonal__weeks">
            {theme.data.weeks.map((week) => (
              <Week
                key={week.weekKey}
                weekKey={week.weekKey}
                set={week.set}
                theme={theme.data}
                options={options.data}
                today={today}
                onCheckinRequired={onCheckinRequired}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export interface StaffSeasonalProps {
  onCheckinRequired: () => void;
}

export function StaffSeasonal({ onCheckinRequired }: StaffSeasonalProps) {
  const currentMonth = gameDateKey(new Date()).slice(0, 7);
  const [monthKey, setMonthKey] = useState(currentMonth);
  const quick = [0, 1, 2].map((by) => nextMonthKey(currentMonth, by));
  return (
    <StaffSection
      title="Seasonal themes"
      intro="Each month has a theme, themed tack and Parades. Each week of it has five tasks and one reward piece."
    >
      <div className="staff-seasonal__stack staff-seasonal__stack--section">
        <div className="staff-seasonal__picker">
          <ul aria-label="Months" className="staff-seasonal__months">
            {quick.map((key) => (
              <MonthChoice
                key={key}
                monthKey={key}
                selected={key === monthKey}
                onPick={() => setMonthKey(key)}
              />
            ))}
          </ul>
          <FormField label="Another month" className="staff-seasonal__month-field">
            {(field) => (
              <Input
                {...field}
                type="month"
                value={monthKey}
                onChange={(e) =>
                  /^\d{4}-\d{2}$/.test(e.target.value) && setMonthKey(e.target.value)
                }
              />
            )}
          </FormField>
        </div>
        <MonthPanel
          monthKey={monthKey}
          currentMonth={currentMonth}
          onCheckinRequired={onCheckinRequired}
        />
      </div>
    </StaffSection>
  );
}

export default StaffSeasonal;

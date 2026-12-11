import { describe, it, expect } from '@jest/globals';
import { evaluateWeeklyProgress, weeklyTaskSubjectKey } from '../rules/weeklyTaskProgress.mjs';
import { suggestWeeklyTasks } from '../rules/weeklyTaskSuggestion.mjs';

// Week of Monday 2026-12-07 (EST). Monday 00:00 Eastern = 05:00Z.
const weekKey = '2026-12-07';
const tasks = suggestWeeklyTasks(weekKey).tasks; // groom 5 days, train 1, enter 3, shoe 1, plus one extra
const userId = 'userA';

// An action at a given Eastern day and hour, as an instant (EST, UTC-5).
const at = (day, hour = 12) => new Date(Date.UTC(2026, 11, day, hour + 5, 0, 0));

const evaluate = (events, overrides = {}) =>
  evaluateWeeklyProgress({ weekKey, tasks, unlockCount: 4, userId, events, ...overrides });

const groomEvent = (day, hour = 12, who = userId) => ({
  userId: who,
  kind: 'groomDays',
  subjectKey: weeklyTaskSubjectKey('groomDays', { at: at(day, hour) }),
  at: at(day, hour),
});
const trainEvent = (horseId, day = 8) => ({
  userId,
  kind: 'trainHorse',
  subjectKey: weeklyTaskSubjectKey('trainHorse', { horseId }),
  at: at(day),
});
const enterEvent = (showId, horseId, day = 9) => ({
  userId,
  kind: 'enterShows',
  subjectKey: weeklyTaskSubjectKey('enterShows', { showId, horseId }),
  at: at(day),
});
const shoeEvent = (horseId, day = 10) => ({
  userId,
  kind: 'shoeHorse',
  subjectKey: weeklyTaskSubjectKey('shoeHorse', { horseId }),
  at: at(day),
});

const byKind = (result, kind) => result.tasks.find(task => task.kind === kind);

describe('weeklyTaskSubjectKey', () => {
  it('keys grooming by the Eastern game day, not the UTC day', () => {
    // 22:30 Eastern on Dec 7 is already Dec 8 in UTC.
    expect(weeklyTaskSubjectKey('groomDays', { at: '2026-12-08T03:30:00Z' })).toBe('2026-12-07');
    // 00:30 Eastern on Dec 8 is 05:30Z, the same UTC day: a different game day.
    expect(weeklyTaskSubjectKey('groomDays', { at: '2026-12-08T05:30:00Z' })).toBe('2026-12-08');
  });

  it('keys each other kind by the thing done', () => {
    expect(weeklyTaskSubjectKey('trainHorse', { horseId: 7 })).toBe('horse:7');
    expect(weeklyTaskSubjectKey('enterShows', { showId: 3, horseId: 7 })).toBe('show:3');
    expect(weeklyTaskSubjectKey('enterShows', { showId: 3, horseId: 8 })).toBe('show:3');
    expect(weeklyTaskSubjectKey('shoeHorse', { horseId: 7 })).toBe('horse:7');
    expect(weeklyTaskSubjectKey('breedMare', { damId: 9 })).toBe('dam:9');
    expect(weeklyTaskSubjectKey('hostShow', { showId: 3 })).toBe('show:3');
    expect(weeklyTaskSubjectKey('colorGeneticsTest', { horseId: 7 })).toBe('horse:7');
    expect(weeklyTaskSubjectKey('topThreeFinish', { resultId: 12 })).toBe('result:12');
  });

  it('refuses an unknown kind or missing details rather than guessing', () => {
    expect(() => weeklyTaskSubjectKey('buyHorse', {})).toThrow(RangeError);
    expect(() => weeklyTaskSubjectKey('trainHorse', {})).toThrow(TypeError);
    expect(() => weeklyTaskSubjectKey('enterShows', { horseId: 3 })).toThrow(TypeError);
    expect(() => weeklyTaskSubjectKey('groomDays', { at: 'not a date' })).toThrow(TypeError);
  });
});

describe('evaluateWeeklyProgress counting', () => {
  it('starts at nothing done', () => {
    const result = evaluate([]);
    expect(result.doneCount).toBe(0);
    expect(result.unlocked).toBe(false);
    expect(result.unlockedAt).toBeNull();
    expect(result.tasks.every(task => task.count === 0 && !task.done)).toBe(true);
  });

  it('counts grooming on 5 different game days, one press per day', () => {
    const partial = evaluate([groomEvent(7), groomEvent(7, 20), groomEvent(8), groomEvent(9), groomEvent(10)]);
    expect(byKind(partial, 'groomDays')).toMatchObject({ count: 4, done: false });
    const full = evaluate([groomEvent(7), groomEvent(8), groomEvent(9), groomEvent(10), groomEvent(11)]);
    expect(byKind(full, 'groomDays')).toMatchObject({ count: 5, done: true });
  });

  it('counts the same horse trained or shod once, and an entry once per show and horse', () => {
    const result = evaluate([
      trainEvent('h1'),
      trainEvent('h1', 9),
      enterEvent('s1', 'h1'),
      enterEvent('s1', 'h1', 10),
      enterEvent('s2', 'h1'),
      shoeEvent('h1'),
      shoeEvent('h1', 11),
    ]);
    expect(byKind(result, 'trainHorse')).toMatchObject({ count: 1, done: true });
    expect(byKind(result, 'enterShows')).toMatchObject({ count: 2, done: false });
    expect(byKind(result, 'shoeHorse')).toMatchObject({ count: 1, done: true });
  });

  it('does not count more than the target, so a display never reads 6 of 5', () => {
    const result = evaluate([7, 8, 9, 10, 11, 12, 13].map(day => groomEvent(day)));
    expect(byKind(result, 'groomDays').count).toBe(5);
  });

  it("ignores another player's actions and kinds that are not on the list", () => {
    const result = evaluate([
      groomEvent(7, 12, 'userB'),
      { userId, kind: 'buyHorse', subjectKey: 'horse:1', at: at(8) },
    ]);
    expect(result.doneCount).toBe(0);
    expect(byKind(result, 'groomDays').count).toBe(0);
  });

  it('matches a player id however it is typed', () => {
    const result = evaluate([{ ...trainEvent('h1'), userId: 42 }], { userId: '42' });
    expect(byKind(result, 'trainHorse').done).toBe(true);
  });

  it('refuses an event with no subject key rather than counting it', () => {
    expect(() => evaluate([{ userId, kind: 'trainHorse', at: at(8) }])).toThrow(TypeError);
    expect(() => evaluate([{ userId, kind: 'trainHorse', subjectKey: 'horse:1', at: 'nope' }])).toThrow(TypeError);
  });
});

describe('evaluateWeeklyProgress week boundaries (Monday 00:00 Eastern)', () => {
  it('counts an action at Monday 00:00:00 Eastern and not one a second earlier', () => {
    const mondayStart = new Date('2026-12-07T05:00:00.000Z');
    const sundayEnd = new Date('2026-12-07T04:59:59.999Z');
    const base = { userId, kind: 'trainHorse', subjectKey: 'horse:1' };
    expect(byKind(evaluate([{ ...base, at: mondayStart }]), 'trainHorse').done).toBe(true);
    expect(byKind(evaluate([{ ...base, at: sundayEnd }]), 'trainHorse').done).toBe(false);
  });

  it('does not count the next Monday 00:00 Eastern, which belongs to the next week', () => {
    const nextWeek = new Date('2026-12-14T05:00:00.000Z');
    const lastSecond = new Date('2026-12-14T04:59:59.999Z');
    const base = { userId, kind: 'trainHorse', subjectKey: 'horse:1' };
    expect(byKind(evaluate([{ ...base, at: nextWeek }]), 'trainHorse').done).toBe(false);
    expect(byKind(evaluate([{ ...base, at: lastSecond }]), 'trainHorse').done).toBe(true);
  });

  it('puts a late Sunday evening action in the week that is ending, even though it is Monday in UTC', () => {
    // Sunday 2026-12-13 21:00 Eastern = Monday 02:00Z.
    const base = { userId, kind: 'trainHorse', subjectKey: 'horse:1', at: new Date('2026-12-14T02:00:00Z') };
    expect(byKind(evaluate([base]), 'trainHorse').done).toBe(true);
  });

  it('holds across the spring-forward week (167 hours)', () => {
    const springTasks = suggestWeeklyTasks('2026-03-02').tasks;
    const run = instant =>
      evaluateWeeklyProgress({
        weekKey: '2026-03-02',
        tasks: springTasks,
        unlockCount: 4,
        userId,
        events: [{ userId, kind: 'trainHorse', subjectKey: 'horse:1', at: new Date(instant) }],
      }).tasks[1].done;
    expect(run('2026-03-02T05:00:00Z')).toBe(true); // Monday 00:00 EST
    expect(run('2026-03-09T03:59:59Z')).toBe(true); // Sunday 23:59:59 EDT
    expect(run('2026-03-09T04:00:00Z')).toBe(false); // Monday 00:00 EDT: next week
  });

  it('holds across the fall-back week (169 hours)', () => {
    const fallTasks = suggestWeeklyTasks('2026-10-26').tasks;
    const run = instant =>
      evaluateWeeklyProgress({
        weekKey: '2026-10-26',
        tasks: fallTasks,
        unlockCount: 4,
        userId,
        events: [{ userId, kind: 'trainHorse', subjectKey: 'horse:1', at: new Date(instant) }],
      }).tasks[1].done;
    expect(run('2026-10-26T03:59:59Z')).toBe(false);
    expect(run('2026-10-26T04:00:00Z')).toBe(true);
    expect(run('2026-11-02T04:59:59Z')).toBe(true); // Sunday 23:59:59 EST
    expect(run('2026-11-02T05:00:00Z')).toBe(false);
  });
});

describe('evaluateWeeklyProgress top-three finish (Q-DESK-577: counts in the week results come in)', () => {
  const finish = (overrides = {}) => ({
    userId,
    kind: 'topThreeFinish',
    subjectKey: weeklyTaskSubjectKey('topThreeFinish', { resultId: 'r1' }),
    placing: 2,
    at: at(1), // the entry, made in the week before
    resultsAt: at(9), // results come in during this week
    ...overrides,
  });
  const topThreeTasks = [...tasks.slice(0, 4), { position: 5, kind: 'topThreeFinish', target: 1 }];
  const run = events => evaluateWeeklyProgress({ weekKey, tasks: topThreeTasks, unlockCount: 4, userId, events });

  it('counts a finish entered last week whose results arrive this week', () => {
    expect(run([finish()]).tasks[4]).toMatchObject({ kind: 'topThreeFinish', count: 1, done: true });
  });

  it('does not count a finish entered this week whose results arrive next week', () => {
    const result = run([finish({ at: at(8), resultsAt: new Date('2026-12-14T05:00:00Z') })]);
    expect(result.tasks[4].done).toBe(false);
  });

  it('counts only a placing of 1, 2 or 3', () => {
    expect(run([finish({ placing: 1 })]).tasks[4].done).toBe(true);
    expect(run([finish({ placing: 3 })]).tasks[4].done).toBe(true);
    expect(run([finish({ placing: 4 })]).tasks[4].done).toBe(false);
    expect(run([finish({ placing: undefined })]).tasks[4].done).toBe(false);
  });

  it('refuses a finish with no results time', () => {
    expect(() => run([finish({ resultsAt: undefined })])).toThrow(TypeError);
  });
});

describe('evaluateWeeklyProgress unlock (any 4 of 5)', () => {
  const doneGroom = [7, 8, 9, 10, 11].map(day => groomEvent(day));

  it('does not unlock with three tasks done', () => {
    const result = evaluate([...doneGroom, trainEvent('h1'), shoeEvent('h1')]);
    expect(result.doneCount).toBe(3);
    expect(result.unlocked).toBe(false);
    expect(result.unlockedAt).toBeNull();
  });

  it('unlocks at the fourth, whichever four, and says when', () => {
    const entries = [enterEvent('s1', 'h1', 9), enterEvent('s2', 'h1', 10), enterEvent('s3', 'h1', 12)];
    const result = evaluate([...doneGroom, trainEvent('h1', 8), shoeEvent('h1', 13), ...entries]);
    expect(result.doneCount).toBe(4);
    expect(result.unlocked).toBe(true);
    // groom finishes day 11, train day 8, entries day 12, shoe day 13: the fourth to finish is the shoeing.
    expect(result.unlockedAt.toISOString()).toBe(at(13).toISOString());
  });

  it('does not move the unlock time when more tasks finish later', () => {
    const events = [
      ...doneGroom,
      trainEvent('h1', 8),
      shoeEvent('h1', 9),
      ...[1, 2, 3].map(n => enterEvent(`s${n}`, 'h1', 9)),
    ];
    const withHost = [...tasks.slice(0, 4), { position: 5, kind: 'hostShow', target: 1 }];
    const run = list => evaluateWeeklyProgress({ weekKey, tasks: withHost, unlockCount: 4, userId, events: list });
    const early = run(events);
    const later = run([...events, { userId, kind: 'hostShow', subjectKey: 'show:9', at: at(13) }]);
    expect(later.doneCount).toBe(5);
    expect(later.unlockedAt.getTime()).toBe(early.unlockedAt.getTime());
  });

  it('gives the same result whatever order the events arrive in', () => {
    // Events may arrive in any order; the week's result does not depend on it.
    const unordered = [groomEvent(11), groomEvent(7), groomEvent(10), groomEvent(8), groomEvent(9)];
    expect(byKind(evaluate(unordered), 'groomDays').done).toBe(true);
  });

  it('counts a show once whatever horses entered it, including rows recorded under the old show-and-horse key', () => {
    const start = new Date('2026-12-14T12:00:00Z');
    const day = n => new Date(start.getTime() + n * 86_400_000);
    const evaluate = events =>
      evaluateWeeklyProgress({
        weekKey: '2026-12-14',
        tasks: [{ position: 1, kind: 'enterShows', target: 3 }],
        unlockCount: 1,
        userId,
        events: events.map((subjectKey, n) => ({ userId, kind: 'enterShows', subjectKey, at: day(n) })),
      }).tasks[0];
    // Old rows: three horses in one show is one show.
    expect(evaluate(['show:5:horse:1', 'show:5:horse:2', 'show:5:horse:3'])).toMatchObject({ count: 1, done: false });
    // Old and new rows for the same show are one show; a different show is another.
    expect(evaluate(['show:5:horse:1', 'show:5', 'show:6:horse:9'])).toMatchObject({ count: 2, done: false });
    expect(evaluate(['show:5:horse:1', 'show:6:horse:1', 'show:7'])).toMatchObject({ count: 3, done: true });
  });

  it('lets a baseline stable earn the reward every week by doing only the four baseline tasks', () => {
    for (const key of ['2026-03-02', '2026-10-26', '2026-12-28', '2027-02-01', '2028-02-28']) {
      const suggestion = suggestWeeklyTasks(key);
      const start = new Date(`${key}T12:00:00Z`); // noon UTC on the Monday is after midnight Eastern
      const day = n => new Date(start.getTime() + n * 86_400_000);
      const events = [
        ...[0, 1, 2, 3, 4].map(n => ({
          userId,
          kind: 'groomDays',
          subjectKey: weeklyTaskSubjectKey('groomDays', { at: day(n) }),
          at: day(n),
        })),
        { userId, kind: 'trainHorse', subjectKey: 'horse:1', at: day(1) },
        ...[1, 2, 3].map(n => ({ userId, kind: 'enterShows', subjectKey: `show:${n}:horse:1`, at: day(n) })),
        { userId, kind: 'shoeHorse', subjectKey: 'horse:1', at: day(2) },
      ];
      const result = evaluateWeeklyProgress({
        weekKey: key,
        tasks: suggestion.tasks,
        unlockCount: suggestion.unlockCount,
        userId,
        events,
      });
      expect({ key, doneCount: result.doneCount, unlocked: result.unlocked }).toEqual({
        key,
        doneCount: 4,
        unlocked: true,
      });
    }
  });
});

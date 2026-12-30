/**
 * Review probe, never to land: many drawn orders through the real rule, with the rows held in memory.
 * Prints where hiring back, undoing or paying one week makes the day earlier than the same life
 * without it, and where the day is earlier than under the rule before this bead.
 */

import { it, expect } from '@jest/globals';

import { gameDayIndex, startOfGameDayIndex } from '../../utils/gameTime.mjs';
import { wholeGameWeeks } from '../../modules/staff/services/timeBackWindow.mjs';
import { appliedTimeBackWindows, weekGivenBack } from '../../modules/staff/services/timeBackWindows.mjs';
import { unpaidStates } from '../../modules/staff/services/unpaidStaffState.mjs';
import { lastDayToPay, weekCosts } from '../../modules/staff/services/unpaidStaffWarning.mjs';

const first = gameDayIndex(new Date('2026-05-03T12:00:00Z'));
const starts = new Map();
const dayStart = day => {
  if (!starts.has(day)) {
    starts.set(day, startOfGameDayIndex(first + day).getTime());
  }
  return starts.get(day);
};
const hour = 3_600_000;
const weekStart = n => dayStart(7 * n);
const weekName = key => `Sat ${Math.floor((gameDayIndex(new Date(`${key}T12:00:00Z`)) - first) / 7)}`;
const columnText = ms => new Date(ms).toISOString().slice(0, 23);

function newLife() {
  const hiredAt = new Date(dayStart(-4));
  const life = {
    rows: [],
    mark: null,
    hiredAt,
    hires: [{ staffId: 1, userId: 'p', at: hiredAt }],
    backs: [],
    changes: [],
    settled: null,
    gone: false,
  };
  life.client = {
    timeBackChange: { findMany: async () => life.changes },
    timeBack: {
      findMany: async ({ where }) =>
        life.backs
          .filter(one => one.windowEnd > where.windowEnd.gt && (where.reversedAt !== null || one.reversedAt === null))
          .sort((a, b) => a.windowStart - b.windowStart)
          .map(({ windowStart, windowEnd }) => ({ windowStart, windowEnd })),
    },
  };
  return life;
}
const owedOf = life => life.rows.filter(row => !row.paid && !row.settledAt);

async function stateOf(life) {
  const states = await unpaidStates(life.client, {
    tableName: 'grooms',
    userId: 'p',
    staff: [{ id: 1, unpaidSince: new Date(life.mark), hiredAt: life.hiredAt }],
    rows: life.rows.map(row => ({ staffId: 1, ...row })),
    readHires: async () => life.hires,
  });
  return states.get(1);
}
/** The rule before this bead. */
function markBefore(life) {
  const owed = owedOf(life);
  const oldest = Math.min(...owed.map(row => row.createdAt));
  const together = life.rows.filter(row => row.settledAt && row.settledAt > oldest);
  const since = Math.min(oldest, ...together.map(row => row.createdAt));
  return Math.max(
    life.mark,
    ...life.changes
      .filter(one => one.field === 'feeUnpaidSince' && one.timeBack.appliedAt >= since)
      .map(one => new Date(`${one.newValue}Z`).getTime()),
    Math.min(...owed.map(row => row.paymentDate)),
  );
}

const covered = (life, week) => {
  const inside = at => at >= weekStart(week) && at < weekStart(week + 1);
  return life.hires.some(({ at }) => inside(at)) || life.rows.some(row => row.paid && inside(row.paymentDate));
};
const steps = {
  async settle(life, now, { week }) {
    const ended = week - 1;
    life.settled = now;
    if (covered(life, ended)) {
      return;
    }
    const start = new Date(weekStart(ended));
    const outages = await appliedTimeBackWindows(start, life.client);
    if (weekGivenBack(outages, { start, end: new Date(weekStart(week)) })) {
      return;
    }
    if (life.mark !== null && weekCosts(await stateOf(life), start)) {
      life.gone = true;
      return;
    }
    if (!life.rows.some(row => !row.paid && row.paymentDate.getTime() === start.getTime())) {
      life.rows.push({ paid: false, paymentDate: start, createdAt: now });
    }
    life.mark ??= start.getTime();
  },
  give(life, now, { to, weeks, day }) {
    const windowEnd = new Date(dayStart(day - to) + 12 * hour);
    const windowStart = new Date(dayStart(day - to - 7 * weeks) + 12 * hour);
    const meets = one => one.reversedAt === null && one.windowStart < windowEnd && one.windowEnd > windowStart;
    if (life.backs.some(meets)) {
      return false;
    }
    const timeBack = { windowStart, windowEnd, appliedAt: now, reversedAt: null };
    life.backs.push(timeBack);
    if (life.mark !== null) {
      const old = life.mark;
      if (old > windowStart.getTime()) {
        const weeksGiven = wholeGameWeeks(windowStart, windowEnd);
        life.mark = startOfGameDayIndex(gameDayIndex(new Date(old)) + 7 * weeksGiven).getTime();
        const row = { rowId: '1', field: 'feeUnpaidSince', oldValue: columnText(old), newValue: columnText(life.mark) };
        life.changes.push({ ...row, timeBack });
      } else {
        life.changes.push({ rowId: '1', field: 'unpaidMarkStood', oldValue: null, newValue: true, timeBack });
      }
    }
    return true;
  },
  undo(life, now, { nth }) {
    const timeBack = life.backs[nth];
    if (!timeBack || timeBack.reversedAt !== null) {
      return false;
    }
    timeBack.reversedAt = now;
    const change = life.changes.find(one => one.timeBack === timeBack && one.field === 'feeUnpaidSince');
    if (change && life.mark === new Date(`${change.newValue}Z`).getTime()) {
      life.mark = new Date(`${change.oldValue}Z`).getTime();
    }
    return true;
  },
  payAll(life, now, { week }) {
    owedOf(life).forEach(row => {
      row.settledAt = now;
    });
    if (!covered(life, week)) {
      life.rows.push({ paid: true, paymentDate: now, createdAt: now });
    }
    life.mark = null;
  },
  hire(life, now) {
    if (life.mark === null) {
      return false;
    }
    life.hires.push({ staffId: 1, userId: 'p', at: now });
    life.hiredAt = now;
    life.mark = Math.min(...owedOf(life).map(row => row.paymentDate.getTime()));
    return true;
  },
  payOne(life, now, { week }) {
    if (covered(life, week) || life.mark === null) {
      return false;
    }
    owedOf(life)
      .filter(row => row.paymentDate.getTime() === weekStart(week))
      .forEach(row => {
        row.settledAt = now;
      });
    life.rows.push({ paid: true, paymentDate: now, createdAt: now });
    const owed = owedOf(life);
    life.mark = owed.length ? Math.max(life.mark, Math.min(...owed.map(row => row.paymentDate))) : null;
    return true;
  },
};

async function play(ops, without = -1) {
  const life = newLife();
  const trace = [];
  let debt = 0;
  let furthest = '';
  const all = ops.map((op, index) => ({ ...op, index }));
  for (let week = 1; week <= 6; week++) {
    all.push({ kind: 'settle', week, day: 7 * week, at: dayStart(7 * week) + 7 * 60_000, index: -2 });
  }
  all.sort((a, b) => a.at - b.at);
  for (const op of all) {
    const now = new Date(op.at);
    const had = life.mark !== null;
    const done = op.index === without ? 'left out' : (await steps[op.kind](life, now, op)) !== false;
    if (life.gone) {
      trace.push({ op, done, gone: true });
      break;
    }
    const owes = owedOf(life).length > 0 && life.mark !== null;
    if (!owes) {
      furthest = '';
    } else if (!had) {
      debt += 1;
    }
    let day;
    let before;
    if (owes) {
      const state = await stateOf(life);
      const at = { now, settledAt: life.settled };
      day = lastDayToPay(state, at);
      before = lastDayToPay({ ...state, unpaidSince: new Date(markBefore(life)) }, at);
    }
    trace.push({ op, done, day, before, debt, dropped: Boolean(day && day < furthest) });
    furthest = day && day > furthest ? day : furthest;
  }
  return { trace, life };
}

const describeOps = trace =>
  trace
    .filter(({ done }) => done === true)
    .map(({ op, day, before, gone }) => {
      const at = `${op.week}.${op.day - 7 * op.week}`;
      const span = op.kind === 'give' ? `(${op.day - op.to - 7 * op.weeks}..${op.day - op.to})` : '';
      const nth = op.kind === 'undo' ? `#${op.nth}` : '';
      const old = before && before !== day ? ` (was ${weekName(before)})` : '';
      const shown = day ? weekName(day) + old : '-';
      return `${at} ${op.kind}${nth}${span} ${gone ? 'GONE' : shown}`;
    })
    .join(' | ');

const seeded = seed => {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

it(
  'drawn orders',
  async () => {
    const random = seeded(1000 + Number(process.env.PROBE_SHARD ?? 1));
    const below = n => Math.floor(random() * n);
    const found = new Map();
    const note = (what, ops, trace, more = '') => {
      const entry = found.get(what) ?? { count: 0, shortest: [] };
      entry.count += 1;
      entry.shortest.push([ops.length, `${describeOps(trace)}${more}`]);
      entry.shortest.sort((a, b) => a[0] - b[0]);
      entry.shortest = entry.shortest.slice(0, 8);
      found.set(what, entry);
    };
    const until = Date.now() + 14 * 60_000;
    let lives = 0;
    while (Date.now() < until) {
      lives += 1;
      const count = 2 + below(5);
      const ops = [];
      const used = new Set();
      let gives = 0;
      while (ops.length < count) {
        const day = 8 + below(27);
        if (day % 7 !== 0 && !used.has(day)) {
          used.add(day);
          ops.push({ day, week: Math.floor(day / 7), at: dayStart(day) + 13 * hour });
        }
      }
      ops.sort((a, b) => a.day - b.day);
      for (const op of ops) {
        const drawn = random();
        if (drawn < 0.42 || gives === 0) {
          Object.assign(op, { kind: 'give', to: below(15), weeks: 1 + below(4) });
          gives += 1;
        } else if (drawn < 0.64) {
          Object.assign(op, { kind: 'undo', nth: below(gives) });
        } else if (drawn < 0.82) {
          op.kind = 'hire';
        } else {
          op.kind = drawn < 0.92 ? 'payAll' : 'payOne';
        }
      }
      const { trace, life } = await play(ops);
      if (trace.some(({ op, done }) => op.index >= 0 && done === false)) {
        continue;
      }
      if (trace.some(({ dropped }) => dropped)) {
        note('EARLIER THAN SHOWN', ops, trace);
      }
      const givenAfter = (undone, what) => life.backs.some(b => b.appliedAt > undone.reversedAt && what(b));
      if (trace.some(({ day, before }) => day && day < before)) {
        const undone = life.backs.filter(one => one.reversedAt !== null);
        const again = undone.some(a => givenAfter(a, b => b.windowStart < a.windowEnd && b.windowEnd > a.windowStart));
        const older = undone.some(a => givenAfter(a, b => b.windowEnd <= a.appliedAt));
        const other = older ? 'older time in its place' : 'NEITHER';
        note(`EARLIER THAN BEFORE THIS BEAD, ${again ? 'the same time again' : other}`, ops, trace);
      }
      for (const { op, done } of trace) {
        if (done !== true || !['hire', 'undo', 'payOne'].includes(op.kind)) {
          continue;
        }
        const other = await play(ops, op.index);
        if (other.trace.some(one => one.done === false && one.op.index >= 0)) {
          continue;
        }
        const twinOf = one => other.trace.find(({ op: same }) => same.at === one.op.at);
        const worse = trace.find(one => {
          const twin = one.op.at > op.at ? twinOf(one) : undefined;
          return twin?.day && one.day && twin.debt === one.debt && one.day < twin.day;
        });
        if (worse) {
          const undone = op.kind === 'undo' ? life.backs[op.nth] : null;
          const older = undone && givenAfter(undone, b => b.windowEnd <= undone.appliedAt);
          note(
            `A ${op.kind} LOSES${older ? ', older time given since' : ''}`,
            ops,
            trace,
            ` || without ${op.kind} at ${op.week}.${op.day - 7 * op.week}: ${weekName(twinOf(worse).day)}`,
          );
        }
      }
    }
    const lines = [`LIVES ${lives}`];
    for (const [what, { count, shortest }] of found) {
      lines.push(`## ${what}: ${count}`, ...shortest.map(([, text]) => `   ${text}`));
    }
    process.stdout.write(`\nPROBE ${lines.join('\nPROBE ')}\n`);
    expect(found.has('EARLIER THAN SHOWN')).toBe(false);
  },
  20 * 60_000,
);

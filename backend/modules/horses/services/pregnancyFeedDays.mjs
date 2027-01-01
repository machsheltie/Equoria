/**
 * The days a mare in foal was fed, and which of them count for her foal (Equoria-n7kna,
 * docs/features/admin-time-back.md).
 *
 * `Horse.tack.pregnancyFeeds = { bredAt, fed: { 'YYYY-MM-DD': { tier, herbPoints, at } } }`: the
 * instant she was bred, and for each real Eastern day the feed that day gives her foal, with its
 * instant. A time-back moves the pregnancy and never rewrites these. Where each feed lies now is
 * worked out from them and from every move of `inFoalSinceDate` that the time-backs recorded, so
 * `pregnancyFeedingsByTier` can be counted again after one is given or undone. No answer carries
 * the record (storedCareRecords.mjs).
 *
 * A mare bred before the record was kept, or put in foal without it, has none that leads to her
 * pregnancy. Her counts are left as they are and her feed clock decides, as before.
 */

import { alreadyFedToday } from '../../../utils/horseHealth.mjs';
import { calendarDateDayIndex, gameDateKey, gameDayIndex } from '../../../utils/gameTime.mjs';
import { isPlainObject } from '../../../utils/copyOnWriteRewrite.mjs';
import { gestationDays, isPregnancyFeedingDay } from './pregnancyBonus.mjs';

/** The record a pregnancy begun at `bredAt` starts with; `feed`: a real one of that day, or null. */
export function newPregnancyFeeds(bredAt, feed) {
  return {
    bredAt: bredAt.toISOString(),
    fed: feed ? { [gameDateKey(feed.at)]: pregnancyFeedEntry(feed) } : {},
  };
}

/** One day's feed as the record holds it. */
export const pregnancyFeedEntry = ({ tier, herbPoints = 0, at }) => ({
  tier,
  herbPoints,
  at: at.toISOString(),
});

function recordOf(tack) {
  const record = isPlainObject(tack) ? tack.pregnancyFeeds : undefined;
  return isPlainObject(record) && isPlainObject(record.fed) ? record : null;
}

/** A past event after an outage is given back (rule 1 of the time-back), in ms. */
function movedEvent(at, { start, end }) {
  if (at >= end) {
    return at;
  }
  return at <= start ? at + (end - start) : end;
}

/**
 * Where each feed lies after the pregnancy's moves, in the order they were given: a map from
 * Eastern day index to that day's entry. Each feed lies on one day at most, and each day holds one
 * feed at most.
 *
 * @param {{ bredAt: string, fed: Record<string, { tier: string, herbPoints: number, at: string }> }} record
 * @param {Array<{ start: number, end: number, from: number, to: number }>} moves instants in ms:
 *   the outage, and the pregnancy before and after it was given back
 */
export function placedFeeds(record, moves) {
  let bredDay = gameDayIndex(record.bredAt);
  let feeds = Object.entries(record.fed)
    .map(([key, entry]) => ({
      day: calendarDateDayIndex(key),
      at: new Date(entry.at).getTime(),
      entry,
    }))
    .sort((a, b) => a.day - b.day);

  for (const move of moves) {
    const lastDay = gameDayIndex(move.end);
    const bredDayBefore = bredDay;
    bredDay += gameDayIndex(move.to) - gameDayIndex(move.from);
    // A feed goes no further than the pregnancy did, nor than the nights the outage took.
    const days = Math.min(bredDay - bredDayBefore, lastDay - gameDayIndex(move.start));
    const dayAfterMove = day => {
      if (day <= bredDayBefore) {
        return bredDay;
      }
      return day <= lastDay ? Math.min(day + days, lastDay) : day;
    };
    feeds = feeds.map(feed => ({
      ...feed,
      day: dayAfterMove(feed.day),
      at: movedEvent(feed.at, move),
    }));
  }

  // Two feeds on one day: the earlier one has it. The later one takes the next day when its own
  // moved instant, and so the feed clock that refuses her another feed, has reached that day.
  const placed = new Map();
  let taken = -Infinity;
  for (const { day, at, entry } of feeds) {
    const free = day > taken ? day : taken + 1;
    if (free === day || gameDayIndex(at) >= free) {
      placed.set(free, entry);
      taken = free;
    }
  }
  return placed;
}

/** `pregnancyFeedingsByTier` for the feeds that lie on the seven days from `inFoalSince`. */
export function countPlacedFeeds(placed, inFoalSince) {
  const firstDay = gameDayIndex(inFoalSince);
  const counts = {};
  let herbPoints = 0;
  for (const [day, entry] of placed) {
    if (day >= firstDay && day < firstDay + gestationDays) {
      counts[entry.tier] = (counts[entry.tier] ?? 0) + 1;
      herbPoints += entry.herbPoints;
    }
  }
  return herbPoints > 0 ? { ...counts, herbPoints } : counts;
}

/**
 * The moves that took a pregnancy from `bredAt` to `inFoalSince`, oldest first, or null when they
 * do not lead there. Found from the present value back: an undone time-back left no value behind,
 * so its change is passed over. `changes` are the horse's, newest first.
 */
function movesBetween(bredAt, inFoalSince, changes) {
  const bredMs = new Date(bredAt).getTime();
  let value = new Date(inFoalSince).getTime();
  const moves = [];
  for (const change of changes) {
    if (value === bredMs) {
      break;
    }
    if (change.to === value) {
      moves.unshift(change);
      value = change.from;
    }
  }
  return value === bredMs ? moves : null;
}

/**
 * The moves of one clock of these horses that the time-backs recorded, newest first, by horse id.
 * Read through the (tableName, field, rowId) index.
 *
 * @param {object} client
 * @param {number[]} horseIds
 * @param {'inFoalSinceDate'|'lastFedDate'} clock
 */
async function clockChanges(client, horseIds, clock) {
  const rows = await client.$queryRaw`
    SELECT c."rowId"::int AS "horseId", c."oldValue" AS "from", c."newValue" AS "to",
           b."windowStart" AS "start", b."windowEnd" AS "end"
    FROM "time_back_changes" c JOIN "time_backs" b ON b."id" = c."timeBackId"
    WHERE c."tableName" = 'horses' AND c."field" = ${clock}
      AND c."rowId" = ANY(${horseIds.map(String)}::text[])
    ORDER BY c."id" DESC`;
  const byHorse = new Map();
  for (const { horseId, from, to, start, end } of rows) {
    const change = {
      // The column's UTC wall time as the change row keeps it: no zone is written.
      from: Date.parse(`${from}Z`),
      to: Date.parse(`${to}Z`),
      start: new Date(start).getTime(),
      end: new Date(end).getTime(),
    };
    byHorse.set(horseId, [...(byHorse.get(horseId) ?? []), change]);
  }
  return byHorse;
}

/**
 * When this horse was really last fed, if that was today; else null. The feed clock alone does not
 * say it: a time-back moves the clock, past midnight too, onto a day the horse was not fed on. So a
 * clock that stands on today is followed back through its recorded moves. An arrival fed by the
 * game is a feed like any other: no time-back put that clock there.
 *
 * A time-back only moves the clock later, so one that stands before today needs no reading.
 *
 * @param {object} client prisma, or the transaction that holds the horse
 * @param {{ id: number, lastFedDate: Date|null }} horse
 * @param {Date} now
 * @returns {Promise<Date|null>}
 */
export async function realFeedToday(client, { id, lastFedDate }, now) {
  const today = gameDayIndex(now);
  if (!lastFedDate || gameDayIndex(lastFedDate) < today) {
    return null;
  }
  const changes = (await clockChanges(client, [id], 'lastFedDate')).get(id) ?? [];
  const clock = new Date(lastFedDate).getTime();
  const fedAt = changes.reduce((value, { from, to }) => (value === to ? from : value), clock);
  return gameDayIndex(new Date(fedAt)) < today ? null : new Date(fedAt);
}

/**
 * What a feeding now would be: for the horse's day, and for the foal of a mare in foal.
 *
 * @param {object} client prisma, or the transaction that holds the horse
 * @param {{ id: number, inFoalSinceDate: Date|null, tack: unknown, lastFedDate: Date|null }} horse
 * @param {Date} now
 * @returns {Promise<{ fedToday: boolean, firstToday: boolean, dayKey: string|null }>}
 *   `fedToday`: the horse was really fed today. `firstToday`: no feed has this day yet for her
 *   foal. `dayKey`: the day to note the feeding under, or null when it is not to be noted.
 */
export async function pregnancyFeedingNow(client, horse, now) {
  const firstByClock = !alreadyFedToday(horse.lastFedDate, now);
  const fedToday = !firstByClock && (await realFeedToday(client, horse, now)) !== null;
  const record = horse.inFoalSinceDate ? recordOf(horse.tack) : null;
  if (!record) {
    return { fedToday, firstToday: firstByClock, dayKey: null };
  }
  const neverMoved =
    new Date(record.bredAt).getTime() === new Date(horse.inFoalSinceDate).getTime();
  const changes = neverMoved
    ? []
    : (await clockChanges(client, [horse.id], 'inFoalSinceDate')).get(horse.id);
  const moves = movesBetween(record.bredAt, horse.inFoalSinceDate, changes ?? []);
  if (moves === null) {
    return { fedToday, firstToday: firstByClock, dayKey: null };
  }
  const dayKey = gameDateKey(now);
  // A real feed of today is not always in her record: one who arrived fed has no tier to note.
  if (fedToday || Object.hasOwn(record.fed, dayKey)) {
    return { fedToday, firstToday: false, dayKey: null };
  }
  return { fedToday, firstToday: !placedFeeds(record, moves).has(gameDayIndex(now)), dayKey };
}

/**
 * Is today open to a feed for her foal: one of her seven days, with no feed on it yet? Such a feed is
 * taken even from a mare who is not hungry, whatever day her feed clock stands on.
 *
 * @param {{ inFoalSinceDate: Date|null }} horse
 * @param {{ firstToday: boolean }} feedingNow from pregnancyFeedingNow
 * @param {Date} now
 */
export const countsForFoal = ({ inFoalSinceDate }, { firstToday }, now) =>
  firstToday && isPregnancyFeedingDay(inFoalSinceDate, now);

/**
 * The feed counts of these mares once a time-back moves their pregnancies, or its undo puts them
 * back. Reads only: the caller writes the counts in the update that moves the pregnancy, so the
 * mare is not updated a second time for them (pregnancyFeedsPort.mjs).
 *
 * @param {object} tx the transaction that holds these horses
 * @param {Array<{ id: number, to: Date, from?: Date, start?: Date, end?: Date }>} moves `to`: when
 *   the pregnancy will have begun. A move not recorded yet also says where it starts (`from`) and
 *   its outage (`start`, `end`).
 * @returns {Promise<Array<{ id: number, counts: Record<string, number> }>>} the mares whose record
 *   leads to that time; any other keeps the counts she has
 */
export async function pregnancyFeedCountsAfter(tx, moves) {
  const ids = moves.map(move => move.id);
  const mares = await tx.$queryRaw`
    SELECT "id", "tack" FROM "horses"
    WHERE "id" = ANY(${ids}::int[])
      AND jsonb_typeof("tack") = 'object' AND "tack" ? 'pregnancyFeeds'`;
  const mareIds = mares.map(mare => mare.id);
  const recordedChanges = await clockChanges(tx, mareIds, 'inFoalSinceDate');
  const moveOf = new Map(moves.map(move => [move.id, move]));
  const counted = [];
  for (const { id, tack } of mares) {
    const record = recordOf(tack);
    const { from, to, start, end } = moveOf.get(id);
    const changes = recordedChanges.get(id) ?? [];
    if (from) {
      const [fromMs, toMs, startMs, endMs] = [from, to, start, end].map(date => date.getTime());
      changes.unshift({ from: fromMs, to: toMs, start: startMs, end: endMs });
    }
    const followed = record && movesBetween(record.bredAt, to, changes);
    if (followed) {
      counted.push({ id, counts: countPlacedFeeds(placedFeeds(record, followed), to) });
    }
  }
  return counted;
}

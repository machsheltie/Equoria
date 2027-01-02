/**
 * The Arena's program of Qualifiers, Championships and Invitationals (Equoria-3siaj.6): the weeks
 * that take entries or wait for their night, and when each kind opens next. Read only.
 *
 * Every date, fee and rank comes from the rules file (majorEventRules.mjs, with Stacey's
 * rulings). A show's class and key stay on the server: players read the words made from them.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { retirementAgeYears } from '../../../constants/horseAgePolicy.mjs';
import { prestigeScopeOf } from '../../../constants/prestigeRanks.mjs';
import { loadPrestigeRanks, prestigeRankRefusal } from '../../../utils/competitionEntryRules.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { liveAgeBelowClauses } from '../../../utils/horseAge.mjs';
import logger from '../../../utils/logger.mjs';
import { readEntryBarn } from '../../horses/index.mjs';
import { majorEventClasses } from '../rules/competitionRewards.mjs';
import { scheduledRunDayIndex } from '../rules/conformationShowRules.mjs';
import {
  majorEventFirstMondays,
  majorEventKindFacts,
  majorEventKindOf,
  majorEventPrizeNote,
  majorEventScopeKeys,
  majorEventsOfWeek,
  nextMajorEventOpenings,
  rankRuleOf,
  showEventSelect,
} from '../rules/majorEventRules.mjs';
import { startOfShowWeek } from '../rules/showHostingLimits.mjs';
import { withEntryCounts } from './showEntryCounts.mjs';

const kindOrder = majorEventKindFacts.map(({ kind }) => kind);
const factsOf = kind => majorEventKindFacts.find(facts => facts.kind === kind);

const takesEntries = ({ closeDate }, now) => closeDate.getTime() > now.getTime();

/** One show as a line's event, or null for a show whose class or key cannot be read. */
function readEvent(show, { enteredHorses, rankedHorses, now }) {
  try {
    const kind = majorEventKindOf({
      eventClass: show.prestigeEventClass,
      occurrenceKey: show.prestigeOccurrenceKey,
    });
    const { rankNeeded, rankScope, rankRequirement } = rankRuleOf(show);
    const { offered, elsewhere } = rankedHorses(rankNeeded, rankScope);
    return {
      scope: prestigeScopeOf(show),
      event: {
        showId: show.id,
        name: show.name,
        kind,
        rank: factsOf(kind).rank,
        requirement: rankRequirement,
        entryFee: show.entryFee,
        prizeNote: majorEventPrizeNote(show.showType),
        levelMin: show.levelMin,
        levelMax: show.levelMax,
        entries: show._count.entries,
        enteredHorses: enteredHorses.get(show.id) ?? [],
        horsesWithRank: offered.length,
        rankedHorseIds: offered,
        rankedElsewhere: elsewhere,
        ...(takesEntries(show, now) ? {} : { entriesClosed: true }),
      },
    };
  } catch (error) {
    logger.warn(`[majorEventsView] Show ${show.id} is left out of the program: ${error.message}`);
    return null;
  }
}

/**
 * The shows that share one closing, as players read it: those that close on one game day and run
 * in one night. Every event of a week opens, and so closes, at a moment of its own
 * (Equoria-3siaj.7), also after a Time Back has moved them all.
 */
const closingOf = ({ closeDate }) =>
  `closes ${gameDayIndex(closeDate)}, runs ${scheduledRunDayIndex(closeDate)}`;

/**
 * The shows of one closing: a line for each kind of competition they hold. Each event takes entries
 * until its own deadline. `closesAt` is the next deadline of those that still do, so it is never
 * past while one does and never later than an open event's own.
 */
function buildWeek(readShows, now) {
  const open = readShows.filter(show => takesEntries(show, now));
  const closings = (open.length > 0 ? open : readShows).map(({ closeDate }) => closeDate.getTime());
  const closesAt = new Date(Math.min(...closings));
  const lines = majorEventScopeKeys.flatMap(scopeKey => {
    const onLine = readShows.filter(({ scope }) => scope.scopeKey === scopeKey);
    if (onLine.length === 0) {
      return [];
    }
    const { discipline, showType } = onLine[0].scope;
    const events = onLine
      .map(({ event }) => event)
      .sort((a, b) => kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind));
    return [{ competition: discipline, showType, events }];
  });
  return {
    closesAt,
    runsOn: startOfGameDayIndex(scheduledRunDayIndex(closesAt)),
    entriesOpen: open.length > 0,
    lines,
  };
}

/**
 * When each kind opens next. nextMajorEventOpenings always looks past the current week, so a
 * week that is due and has not opened yet is told apart here: from Monday 0:00 until the job
 * has run, that kind opens overnight.
 */
function buildNext({ openedKeys, now, firstMondays }) {
  const dueThisWeek = majorEventsOfWeek(startOfShowWeek(now), firstMondays);
  const opensOvernight = kind => {
    const due = dueThisWeek.filter(event => event.kind === kind);
    return due.length > 0 && !due.some(({ occurrenceKey }) => openedKeys.has(occurrenceKey));
  };
  return nextMajorEventOpenings(now, firstMondays).map(({ kind, opensOn }) => {
    const overnight = opensOvernight(kind);
    return { ...factsOf(kind), opensOn: overnight ? null : opensOn, opensOvernight: overnight };
  });
}

/**
 * The program, from what was read. No database and no clock.
 *
 * @param {object} read
 * @param {object[]} read.shows - major events, open or running, with showEventSelect
 * @param {Set<string>} read.openedKeys - which of this week's keys a show holds, in any status
 * @param {Map<number, string[]>} read.enteredHorses - by show, the horses this player entered
 * @param {(rankNeeded: string, scopeKey: string) => { offered: number[], elsewhere: number }}
 *   read.rankedHorses - the horses with a rank: those entry offers, and how many it does not
 * @param {Date} read.now
 * @param {{ weekly: Date|null, invitational: Date|null }} read.firstMondays
 */
export function buildMajorEventsView({
  shows,
  openedKeys,
  enteredHorses,
  rankedHorses,
  now,
  firstMondays,
}) {
  const byClosing = new Map();
  for (const show of shows) {
    const read = readEvent(show, { enteredHorses, rankedHorses, now });
    if (read) {
      const closing = closingOf(show);
      const shown = { ...read, closeDate: show.closeDate };
      byClosing.set(closing, [...(byClosing.get(closing) ?? []), shown]);
    }
  }
  const weeks = [...byClosing.values()]
    .map(readShows => buildWeek(readShows, now))
    .sort((a, b) => a.closesAt - b.closesAt);
  return { weeks, next: buildNext({ openedKeys, now, firstMondays }) };
}

async function readOpenedKeys(db, now, firstMondays) {
  const keys = majorEventsOfWeek(startOfShowWeek(now), firstMondays).map(
    ({ occurrenceKey }) => occurrenceKey,
  );
  if (keys.length === 0) {
    return new Set();
  }
  const opened = await db.show.findMany({
    where: {
      prestigeEventClass: { in: [...majorEventClasses] },
      prestigeOccurrenceKey: { in: keys },
    },
    select: { prestigeOccurrenceKey: true },
  });
  return new Set(opened.map(({ prestigeOccurrenceKey }) => prestigeOccurrenceKey));
}

/** The horses this player entered in these shows, also one sold since (q256). */
async function readEnteredHorses(db, userId, showIds) {
  const entries = await db.showEntry.findMany({
    where: { userId, showId: { in: showIds } },
    orderBy: { id: 'asc' },
    select: { showId: true, horse: { select: { name: true } } },
  });
  const names = new Map();
  for (const { showId, horse } of entries) {
    names.set(showId, [...(names.get(showId) ?? []), horse.name]);
  }
  return names;
}

/**
 * The player's horses that may still show: the ones the entry windows offer, and who holds a rank,
 * on one read of the ranks.
 */
async function readEntryHorses(db, userId, now) {
  const [{ activeBarn, offers }, horses] = await Promise.all([
    readEntryBarn(db, userId),
    db.horse.findMany({
      where: { userId, OR: liveAgeBelowClauses(retirementAgeYears, now) },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, customBarnId: true },
    }),
  ]);
  const ranksHeldBy = await loadPrestigeRanks(
    db,
    horses.map(({ id }) => id),
  );
  const rankedHorses = (rankNeeded, scopeKey) => {
    const ranked = horses.filter(
      ({ id }) => prestigeRankRefusal(rankNeeded, ranksHeldBy(id, scopeKey)) === null,
    );
    const offered = ranked.filter(offers).map(({ id }) => id);
    return { offered, elsewhere: ranked.length - offered.length };
  };
  return {
    activeBarn,
    horses: horses.filter(offers).map(({ id, name }) => ({ id, name })),
    rankedHorses,
  };
}

/**
 * The program as one player reads it.
 *
 * @param {{ userId: string, now?: Date,
 *   firstMondays?: { weekly: Date|null, invitational: Date|null }, db?: object }} options
 * @returns {Promise<{ weeks: object[], next: object[], activeBarn: string|null,
 *   horses: { id: number, name: string }[] }>} `horses` are those the entry windows offer
 */
export async function getMajorEvents({
  userId,
  now = new Date(),
  firstMondays = majorEventFirstMondays,
  db = prisma,
}) {
  const [shows, openedKeys] = await Promise.all([
    db.show.findMany({
      where: {
        prestigeEventClass: { in: [...majorEventClasses] },
        status: { in: ['open', 'executing'] },
        closeDate: { not: null },
      },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        name: true,
        showType: true,
        discipline: true,
        ...showEventSelect,
        entryFee: true,
        levelMin: true,
        levelMax: true,
        closeDate: true,
      },
    }),
    readOpenedKeys(db, now, firstMondays),
  ]);
  const showIds = shows.map(({ id }) => id);
  const [enteredHorses, { activeBarn, horses, rankedHorses }] =
    showIds.length === 0
      ? [new Map(), { activeBarn: null, horses: [] }]
      : await Promise.all([
          readEnteredHorses(db, userId, showIds),
          readEntryHorses(db, userId, now),
        ]);
  const view = buildMajorEventsView({
    shows: await withEntryCounts(shows, db),
    openedKeys,
    enteredHorses,
    rankedHorses,
    now,
    firstMondays,
  });
  return { ...view, activeBarn, horses };
}

/**
 * What the Training Grounds page reads (application query layer; Equoria-dcpyc.10,
 * Q-DESK-1215 A): the player's horses in four groups, and one horse's training sheet.
 *
 * Every rule belongs to its module and is only asked here: who may train (training), the
 * standing, level and run day of a show (competition), the shoeing week (economy). The group
 * follows the train call's own order: age and health, then the trainer, then the weekly rest.
 *
 * Ridden shows only: Conformation Shows, Parades and club team events have no discipline a
 * session would change. A show with no closing date never runs.
 *
 * The number of database reads does not depend on the size of the stable. Nothing hidden
 * leaves: the trainer's waiting part-point (`carry`) and trait effects stay in the whole gain.
 */
import prisma from '../../../packages/database/prismaClient.mjs';
import { maxActiveAgeYears, minActiveAgeYears } from '../../constants/horseAgePolicy.mjs';
import { isLevelLimited, maxRiddenHorseLevel } from '../../utils/competitionEntryRules.mjs';
import { breedAllowsDiscipline } from '../../utils/gaitedBreed.mjs';
import { gameDateKey, startOfGameDayIndex } from '../../utils/gameTime.mjs';
import { liveHorseAgeYears } from '../../utils/horseAge.mjs';
import { alreadyFedToday } from '../../utils/horseHealth.mjs';
import { asFlagObject } from '../../utils/jsonbArrayGuard.mjs';
import {
  competitionDisciplines,
  disciplineStandingScore,
  horseLevelSelect,
  levelForScore,
  scheduledRunDayIndex,
  wearsRiddenTack,
} from '../../modules/competition/index.mjs';
import { isShodThisWeek } from '../../modules/economy/index.mjs';
import {
  activeTrainingCooldownEnd,
  focusedStatGainOutcomes,
  horseIdsWithTrainer,
  nextSessionGain,
  trainerRequiredReason,
  trainerStarShareFor,
  trainingRefusalReason,
} from '../../modules/training/index.mjs';
import { competitionDisciplineNamed } from './disciplineSpelling.mjs';

export const trainingGroups = Object.freeze(['ready', 'trained', 'noTrainer', 'ineligible']);
const horsesPerPage = 50;

/** What the group is decided from: age, health, name and the weekly rest. */
const groupSelect = Object.freeze({
  id: true,
  name: true,
  age: true,
  dateOfBirth: true,
  healthStatus: true,
  lastFedDate: true,
  hungerSince: true,
  lastVettedDate: true,
  inFoalSinceDate: true,
  trainingCooldown: true,
});

const byName = new Intl.Collator('en', { sensitivity: 'base' });

/** Why age or health keeps a horse from training, or null. */
function ineligibility(horse, ageYears) {
  const refusal = trainingRefusalReason(horse, ageYears);
  if (refusal === null) {
    return null;
  }
  if (ageYears < minActiveAgeYears) {
    return { reasonKind: 'underAge', reason: `Under ${minActiveAgeYears}` };
  }
  if (ageYears > maxActiveAgeYears) {
    return { reasonKind: 'retired', reason: 'Retired' };
  }
  return { reasonKind: 'badHealth', reason: refusal };
}

/** The group of a horse; a date only for one that is resting (Q-DESK-1112). */
function placeOf(horse, ageYears, hasTrainer, now) {
  const ineligible = ineligibility(horse, ageYears);
  if (ineligible) {
    return { group: 'ineligible', ...ineligible, nextEligibleAt: null };
  }
  if (!hasTrainer) {
    const reason = trainerRequiredReason(horse.name);
    return { group: 'noTrainer', reasonKind: 'noTrainer', reason, nextEligibleAt: null };
  }
  const nextEligibleAt = activeTrainingCooldownEnd(horse.trainingCooldown, now);
  return nextEligibleAt
    ? { group: 'trained', reasonKind: 'trained', reason: null, nextEligibleAt }
    : { group: 'ready', reasonKind: null, reason: null, nextEligibleAt: null };
}

/**
 * The ridden shows still to run that this player entered, soonest first, each with the horses
 * entered. By player as well as horse: a sold horse keeps its old owner's entries.
 */
async function upcomingShows(userId, horseId, client) {
  const entry = { userId, ...(horseId === undefined ? {} : { horseId }) };
  const shows = await client.show.findMany({
    where: {
      status: 'open',
      showType: 'ridden',
      closeDate: { not: null },
      entries: { some: entry },
    },
    orderBy: [{ closeDate: 'asc' }, { id: 'asc' }],
    select: {
      discipline: true,
      showType: true,
      levelMin: true,
      levelMax: true,
      closeDate: true,
      entries: { where: entry, select: { horseId: true } },
    },
  });
  return shows
    .map(show => ({ ...show, discipline: competitionDisciplineNamed(show.discipline) }))
    .filter(({ discipline }) => discipline !== null);
}

/** horseId -> the names of the disciplines it is entered in, soonest first. */
async function enteredDisciplines(userId, horseId, client) {
  const byHorse = new Map();
  for (const { discipline, entries } of await upcomingShows(userId, horseId, client)) {
    for (const entry of entries) {
      byHorse.set(entry.horseId, (byHorse.get(entry.horseId) ?? new Set()).add(discipline));
    }
  }
  return byHorse;
}

/**
 * One page of one group.
 *
 * @param {string} userId - the signed-in player
 * @param {{ group: string, find: string, entered: boolean, page: number }} asked - `find` is
 *   part of a name; `entered` keeps only horses with a show to come
 * @param {Date} [now]
 * @param {object} [client] - a Prisma client
 * @returns {Promise<object>} `counts` are the whole stable's; `total` is this search's
 */
export async function getTrainingGrounds(
  userId,
  { group, find, entered, page },
  now = new Date(),
  client = prisma,
) {
  const stable = await client.horse.findMany({ where: { userId }, select: groupSelect });
  const withTrainer = await horseIdsWithTrainer(
    stable.map(({ id }) => id),
    client,
  );
  const counts = Object.fromEntries(trainingGroups.map(name => [name, 0]));
  let rows = [];
  for (const horse of stable) {
    const ageYears = liveHorseAgeYears(horse, now);
    const { group: own, ...place } = placeOf(horse, ageYears, withTrainer.has(horse.id), now);
    counts[own] += 1;
    if (own === group) {
      rows.push({ id: horse.id, name: horse.name, ageYears, ...place });
    }
  }

  const wanted = find.trim().toLowerCase();
  rows = rows.filter(({ name }) => name.toLowerCase().includes(wanted));
  let shows = null;
  if (entered) {
    shows = await enteredDisciplines(userId, undefined, client);
    rows = rows.filter(({ id }) => shows.has(id));
  }
  rows.sort((a, b) => byName.compare(a.name, b.name) || a.id - b.id);

  const shown = rows.slice((page - 1) * horsesPerPage, page * horsesPerPage);
  const ids = shown.map(({ id }) => id);
  shows ??= await enteredDisciplines(userId, { in: ids }, client);
  const looks = await client.horse.findMany({
    where: { id: { in: ids }, userId },
    select: { id: true, imageUrl: true, breed: { select: { name: true } } },
  });
  const lookById = new Map(looks.map(look => [look.id, look]));
  return {
    counts,
    total: rows.length,
    page,
    totalPages: Math.ceil(rows.length / horsesPerPage),
    horses: shown.map(row => ({
      ...row,
      breed: lookById.get(row.id)?.breed?.name ?? null,
      imageUrl: lookById.get(row.id)?.imageUrl ?? null,
      entered: [...(shows.get(row.id) ?? [])],
    })),
  };
}

/** The day a show runs, in the game's calendar; one that is late runs in the next nightly run. */
function runDayOf(closeDate, now) {
  const day = Math.max(scheduledRunDayIndex(closeDate), scheduledRunDayIndex(now));
  return gameDateKey(startOfGameDayIndex(day));
}

/** A show's levels as players read them: no lowest or highest level is null. */
function bandOf(show) {
  return isLevelLimited(show)
    ? {
        levelMin: Math.max(1, show.levelMin),
        levelMax: show.levelMax >= maxRiddenHorseLevel ? null : show.levelMax,
      }
    : { levelMin: null, levelMax: null };
}

/** One row for each discipline and level band, soonest first. */
function showRows(shows, figuresIn, now) {
  const rows = new Map();
  for (const show of shows) {
    const { discipline } = show;
    const band = bandOf(show);
    const key = `${discipline}|${band.levelMin}|${band.levelMax}`;
    const row = rows.get(key);
    if (row) {
      row.count += 1;
      continue;
    }
    const figures = figuresIn(discipline);
    // Entry judges the level; the nightly run does not ask again, so an entry holds. Judged on
    // the highest figure: a horse that may pass the band may rely on the entry too.
    const level = figures.levelAfterHighest ?? figures.level;
    rows.set(key, {
      discipline,
      count: 1,
      ...band,
      nextRunDay: runDayOf(show.closeDate, now),
      ...figures,
      staysInLevel: band.levelMax !== null && level > band.levelMax,
    });
  }
  return [...rows.values()];
}

/**
 * One horse's training sheet, or null when this player owns no such horse.
 *
 * `gain`, and every figure after a session, is null unless the horse can train now. A revealed
 * Focused also raises one stat of the discipline, drawn at the press: `standingAfter` is the
 * lowest a session can then give and `standingAfterHighest` the highest. The two are equal
 * without that trait.
 *
 * @param {string} userId - the signed-in player
 * @param {number} horseId
 * @param {Date} [now]
 * @param {object} [client] - a Prisma client
 * @returns {Promise<object|null>}
 */
export async function getTrainingSheet(userId, horseId, now = new Date(), client = prisma) {
  const horse = await client.horse.findFirst({
    where: { id: horseId, userId },
    select: {
      ...groupSelect,
      ...horseLevelSelect,
      imageUrl: true,
      lastShod: true,
      epigeneticModifiers: true,
      breed: { select: { name: true, breedGeneticProfile: true } },
    },
  });
  if (!horse) {
    return null;
  }
  const [trainer, shows] = await Promise.all([
    trainerStarShareFor(horseId, client),
    upcomingShows(userId, horseId, client),
  ]);
  const ageYears = liveHorseAgeYears(horse, now);
  const place = placeOf(horse, ageYears, trainer !== null, now);
  const gain = place.group === 'ready' ? nextSessionGain(horse.epigeneticModifiers, trainer) : null;

  const standingIn = name => {
    const standing = disciplineStandingScore(horse, name);
    return { standing, level: levelForScore(standing) };
  };
  const figuresIn = name => {
    const current = standingIn(name);
    if (gain === null) {
      return {
        ...current,
        standingAfter: null,
        levelAfter: null,
        standingAfterHighest: null,
        levelAfterHighest: null,
      };
    }
    const scores = asFlagObject(horse.disciplineScores);
    const trained = {
      ...horse,
      disciplineScores: { ...scores, [name]: (Number(scores[name]) || 0) + gain },
    };
    const focused = focusedStatGainOutcomes(horse.epigeneticModifiers, name).map(
      ({ stat, amount }) =>
        disciplineStandingScore({ ...trained, [stat]: trained[stat] + amount }, name),
    );
    // A Focused session always raises one of those stats, so without the raise is no outcome.
    const reachable = focused.length ? focused : [disciplineStandingScore(trained, name)];
    const standingAfter = Math.min(...reachable);
    const standingAfterHighest = Math.max(...reachable);
    return {
      ...current,
      standingAfter,
      levelAfter: levelForScore(standingAfter),
      standingAfterHighest,
      levelAfterHighest: levelForScore(standingAfterHighest),
    };
  };

  return {
    horse: {
      id: horse.id,
      name: horse.name,
      breed: horse.breed?.name ?? null,
      ageYears,
      imageUrl: horse.imageUrl ?? null,
    },
    ...place,
    trainer: trainer && { name: trainer.name },
    gain,
    care: {
      fedToday: alreadyFedToday(horse.lastFedDate, now),
      shodThisWeek: isShodThisWeek(horse.lastShod, now),
      hasTack: wearsRiddenTack(horse.tack),
    },
    shows: showRows(shows, figuresIn, now),
    disciplines: competitionDisciplines
      .filter(name => breedAllowsDiscipline(horse.breed, name))
      .map(name => ({ name, ...standingIn(name) })),
  };
}

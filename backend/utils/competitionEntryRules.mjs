/**
 * competitionEntryRules.mjs (Equoria-576c0 B9)
 *
 * The show-entry rules as pure data and functions, in the shared layer so
 * every reader applies the same rules without a module cycle: the entry
 * transaction (modules/competition/services/entryEligibility.mjs), the
 * next-action suggestions (modules/users) and the eligibility summary
 * (modules/competition/services/competitionEligibilitySummary.mjs). The users
 * module cannot import the competition barrel because competition imports users.
 *
 * Owner entry rules (2026-10-15) and rulings C10-C12 (2026-10-16):
 *   - age 3-20 game years (utils/horseAge.mjs, Eastern calendar);
 *   - C10: an active rider assignment whose rider is not retired and is
 *     employed by the horse's owner;
 *   - C12: a Gaited show needs gaitScores.gaiting present (a non-empty list);
 *   - no double entry in one show; no general competition cooldown;
 *   - R9: XP and points never gate entry; the level comes from the score.
 *   - the show's level range (Equoria-eb13w, competition bible): the horse's level
 *     in the show's discipline (Conformation: its conformation score) must sit
 *     inside levelMin..levelMax. Parades are open to every horse (Q-DESK-1065).
 *     This layer cannot import competition, so the caller passes the level
 *     (competition rules/competitionLevels horseLevelForShow).
 *   - a Qualifier, Championship or Invitational asks for a Prestige rank in its own kind
 *     of competition (Equoria-3siaj.3; Q-DESK-770, 771), Conformation included. The
 *     caller passes what the show asks (competition rules/majorEventRules rankRuleOf).
 *   - a Registry Championship takes only the horses in its breed's registry
 *     (Equoria-2xni0.6). This layer cannot import horses, so the caller passes the
 *     registry each horse is in (horses loadRegistryBreeds).
 * Health: any horse whose displayed health is Bad is refused, including the
 * stored legacy finding 'Injured' — a horse must be Fair or better to enter (owner rulings
 * 2026-10-22 Equoria-0d4wa, 2026-10-23 Equoria-u0jop).
 * C11: conformation keeps its own age 0+ / groom rules; only double entry
 * applies to it here.
 */

import { getHorseAgeYears } from './horseAge.mjs';
import { hasBadHealth } from './horseHealth.mjs';
import { breedAllowsDiscipline } from './gaitedBreed.mjs';
import { maxActiveAgeYears, minActiveAgeYears } from '../constants/horseAgePolicy.mjs';
import { prestigeRankAtLeast } from '../constants/prestigeRanks.mjs';
import { partShowOf, teamShowType } from '../constants/teamEvents.mjs';

// The ridden entry window is the horse age policy's active window (Equoria-2nacc).
export const minEntryAgeYears = minActiveAgeYears;
export const maxEntryAgeYears = maxActiveAgeYears;
/** At most this many discipline types active at once (owner entry rules; B10). */
export const maxActiveDisciplineTypes = 3;
/** The highest horse level a ridden show can ask for. */
export const maxRiddenHorseLevel = 20;
/** Conformation scores run 0-100, so no horse passes Level 3 there. */
export const maxConformationHorseLevel = 3;

/** Stable refusal codes with their HTTP status and player-facing message. */
export const entryRefusals = Object.freeze({
  ageTooYoung: Object.freeze({
    status: 400,
    message: 'Horse must be at least 3 years old to compete',
  }),
  ageTooOld: Object.freeze({ status: 400, message: 'Horses over 20 years old cannot compete' }),
  // Owner ruling Q-DESK-477 (2026-12-07): health words; there is no injury system. The code
  // stays for the stored legacy finding 'Injured', which reads as Bad health.
  horseInjured: Object.freeze({
    status: 400,
    message: 'A horse in Bad health cannot compete - visit the Vet',
  }),
  // camelCase: new codes may not add snake-case names (Equoria-pjvp8 ratchet).
  // Owner ruling 2026-10-23 (Equoria-u0jop); was horseCriticalHealth.
  horseBadHealth: Object.freeze({
    status: 400,
    message:
      'Horses in Bad health cannot compete. A horse must be in Fair health or better to breed, train or enter a show. Feed and vet to restore health.',
  }),
  riderRequired: Object.freeze({
    status: 400,
    message: 'An assigned rider is required to compete',
  }),
  // Owner ruling Q-DESK-549 (Equoria-6y89o): a Parade horse is groomed by its groom as well as
  // ridden by its rider, so a Parade entry needs an assigned groom who can work.
  groomRequired: Object.freeze({
    status: 400,
    message: 'A Parade horse needs a groom. Assign a groom to this horse before entering.',
  }),
  riderRetired: Object.freeze({ status: 400, message: "This horse's rider is retired" }),
  riderNotEmployed: Object.freeze({
    status: 400,
    message: "This horse's rider is not employed by you",
  }),
  // Owner ruling 2026-10-27 (q111): an unpaid rider cannot ride that week. camelCase: new
  // codes may not add snake-case names (Equoria-pjvp8 ratchet).
  riderFeeUnpaid: Object.freeze({
    status: 400,
    message:
      "This horse's rider has not been paid and cannot ride. Press Pay Rider on the Staff page. The pay week ends Saturday night at midnight (Eastern).",
  }),
  // Owner ruling 2026-10-19 (Equoria-uszhf): Gaited is a breed property. camelCase: new
  // codes may not add snake-case names (Equoria-pjvp8 ratchet).
  gaitedBreedRequired: Object.freeze({
    status: 400,
    message: 'Only gaited breeds can show in Gaited',
  }),
  gaitingRequired: Object.freeze({
    status: 400,
    message: 'Gaited shows require a horse with gaiting ability',
  }),
  showLevelRequired: Object.freeze({
    status: 400,
    message: "This horse is not at this show's level",
  }),
  // A limited Conformation Show has no level to judge without all the scores (Equoria-jfj1u).
  conformationScoresIncomplete: Object.freeze({
    status: 400,
    message:
      "This horse's conformation scores are not complete, so it cannot enter a show with a level limit.",
  }),
  prestigeRankRequired: Object.freeze({
    status: 400,
    message: 'This horse does not have the Prestige rank this show asks for',
  }),
  // Equoria-2xni0.6: a Registry Championship takes one breed (Q-DESK-1082).
  registryBreedRequired: Object.freeze({
    status: 400,
    message: 'This show is for one breed only, and this horse is not in its registry.',
  }),
  alreadyEntered: Object.freeze({ status: 409, message: 'Horse is already entered in this show' }),
  showUndated: Object.freeze({
    status: 409,
    message: 'This show has no closing date and is not taking entries',
  }),
  disciplineTypeLimit: Object.freeze({
    status: 400,
    message:
      'This horse already has shows in 3 discipline types. A new type can be entered once every show of one of them has run.',
  }),
  // Equoria-mwjst: re-checked inside the entry transaction. Not-found and
  // not-yours stay one answer (CWE-639).
  horseNotFound: Object.freeze({ status: 404, message: 'Horse not found' }),
  groomNotOnStaff: Object.freeze({
    status: 400,
    message: 'Groom not found or not on your staff',
  }),
  groomCannotWork: Object.freeze({ status: 400, message: 'This groom cannot work right now' }),
  conformationIneligible: Object.freeze({
    status: 400,
    message: 'Horse does not meet conformation show entry requirements',
  }),
});

/** "Level 4 horses", "Level 6 to 10 horses" or "horses at Level 5 and up". */
function levelRangeWords({ showType, levelMin, levelMax }) {
  const top = showType === 'conformation' ? maxConformationHorseLevel : maxRiddenHorseLevel;
  if (levelMin === levelMax) {
    return `Level ${levelMin} horses`;
  }
  return levelMax >= top
    ? `horses at Level ${levelMin} and up`
    : `Level ${Math.max(1, levelMin)} to ${levelMax} horses`;
}

/**
 * The player-facing message for a refusal. disciplineTypeLimit names the
 * horse's active types when they are known; showLevelRequired names the show's
 * levels and the horse's when both are passed; prestigeRankRequired opens with the
 * show's own requirement text, and registryBreedRequired is it (rankRuleOf).
 * @param {keyof entryRefusals} code
 * @param {{ activeTypes?: string[], show?: object, horseLevel?: number|null,
 *   rankRequirement?: string|null, breedRequirement?: string|null }} [context]
 */
export function entryRefusalMessage(
  code,
  { activeTypes, show, horseLevel, rankRequirement, breedRequirement } = {},
) {
  if (code === 'registryBreedRequired' && breedRequirement) {
    return breedRequirement;
  }
  if (code === 'prestigeRankRequired' && rankRequirement) {
    return `${rankRequirement} This horse has not reached that rank yet.`;
  }
  if (code === 'showLevelRequired' && show && Number.isInteger(horseLevel)) {
    return `This show is for ${levelRangeWords(show)} in ${disciplineTypeOf(show)}. This horse is Level ${horseLevel}.`;
  }
  if (code === 'disciplineTypeLimit' && activeTypes?.length) {
    return `This horse already has shows in ${activeTypes.length} discipline types (${activeTypes.join(', ')}). A new type can be entered once every show of one of them has run.`;
  }
  return entryRefusals[code].message;
}

/**
 * A show's discipline type for the 3-type limit (C13): conformation and parade
 * each count as one type; a ridden show's type is its discipline. In a club team
 * event it is the discipline of the part the horse rides (Equoria-t6jpd.8).
 * @param {{ showType?: string|null, discipline?: string|null }} show
 * @param {string|null} [teamPart] - the entry's ShowEntry.teamPart; needed only for a team show
 * @returns {string}
 * @throws {Error} for a team show without one of its parts
 */
export function disciplineTypeOf(show, teamPart = null) {
  if (show.showType === 'conformation') {
    return 'Conformation';
  }
  if (show.showType === 'parade') {
    return 'Parade';
  }
  if (show.showType === teamShowType) {
    return partShowOf(show, teamPart).discipline;
  }
  return show.discipline;
}

/** An entry in a show of one of these statuses is over. */
const finishedShowStatuses = Object.freeze(['completed', 'cancelled']);

/**
 * Each horse's ACTIVE discipline types: the types of the shows it is entered in
 * whose status is not 'completed' or 'cancelled' (open or executing: entered,
 * not yet run and settled; the executor marks a show completed when it settles;
 * a show the owner cancelled never runs and uses up no slot, Equoria-mm47a). Sorted, unique.
 * An undated RIDDEN show (closeDate null) never runs (the executor only picks
 * closeDate <= now) and refuses new entries, so a legacy entry in one does not
 * count; a conformation show runs 7 days from createdAt, so it always counts.
 * Works with the prisma client or a tx client.
 *
 * @param {object} db
 * @param {number[]} horseIds
 * @returns {Promise<Map<number, string[]>>}
 */
export async function loadActiveDisciplineTypes(db, horseIds) {
  const byHorse = new Map(horseIds.map(id => [id, new Set()]));
  if (horseIds.length > 0) {
    const rows = await db.showEntry.findMany({
      where: {
        horseId: { in: horseIds },
        show: {
          status: { notIn: [...finishedShowStatuses] },
          OR: [{ closeDate: { not: null } }, { showType: 'conformation' }],
        },
      },
      select: {
        horseId: true,
        teamPart: true,
        show: { select: { showType: true, discipline: true } },
      },
    });
    for (const row of rows) {
      byHorse.get(row.horseId)?.add(disciplineTypeOf(row.show, row.teamPart));
    }
  }
  return new Map([...byHorse].map(([id, types]) => [id, [...types].sort()]));
}

/**
 * How many active entries each horse has, with their discipline types: the entries and types of
 * loadActiveDisciplineTypes, counted by the database. One row comes back per horse and kind of
 * entry, however many entries there are, so this is the read for all of a player's horses
 * (Equoria-r29zc). loadActiveDisciplineTypes stays the read inside an entry's transaction.
 *
 * @param {object} db
 * @param {number[]} horseIds
 * @returns {Promise<Map<number, { count: number, types: string[] }>>}
 */
export async function countActiveEntries(db, horseIds) {
  const byHorse = new Map(horseIds.map(id => [id, { count: 0, types: new Set() }]));
  if (horseIds.length > 0) {
    const rows = await db.$queryRaw`
      SELECT entry."horseId", entry."teamPart", show."showType", show."discipline",
             COUNT(*)::int AS "count"
      FROM "show_entries" entry
      JOIN "shows" show ON show."id" = entry."showId"
      WHERE entry."horseId" = ANY(${horseIds}::int[])
        AND show."status"::text <> ALL(${[...finishedShowStatuses]}::text[])
        AND (show."closeDate" IS NOT NULL OR show."showType" = 'conformation')
      GROUP BY entry."horseId", entry."teamPart", show."showType", show."discipline"`;
    for (const { horseId, teamPart, count, ...show } of rows) {
      const active = byHorse.get(horseId);
      active.count += count;
      active.types.add(disciplineTypeOf(show, teamPart));
    }
  }
  return new Map(
    [...byHorse].map(([id, { count, types }]) => [id, { count, types: [...types].sort() }]),
  );
}

/**
 * The Prestige ranks of these horses, read once for any number of shows. Works with the
 * prisma client or a tx client.
 *
 * @param {object} db
 * @param {number[]} horseIds
 * @returns {Promise<(horseId: number, scopeKey: string|null) => string[]>} the ranks one horse
 *   holds in one kind of competition (constants/prestigeRanks prestigeScopeOf)
 */
export async function loadPrestigeRanks(db, horseIds) {
  const rows =
    horseIds.length > 0
      ? await db.horsePrestigeRank.findMany({
          where: { horseId: { in: horseIds } },
          select: { horseId: true, scopeKey: true, rank: true },
        })
      : [];
  const held = new Map();
  for (const { horseId, scopeKey, rank } of rows) {
    const key = `${horseId}:${scopeKey}`;
    held.set(key, [...(held.get(key) ?? []), rank]);
  }
  return (horseId, scopeKey) => held.get(`${horseId}:${scopeKey}`) ?? [];
}

function hasGaiting(gaitScores) {
  return (
    gaitScores !== null &&
    typeof gaitScores === 'object' &&
    Array.isArray(gaitScores.gaiting) &&
    gaitScores.gaiting.length > 0
  );
}

/** The horse fields the entry rules read. */
export const entryRuleHorseSelect = Object.freeze({
  dateOfBirth: true,
  healthStatus: true,
  gaitScores: true,
  // The gaited-breed rule (utils/gaitedBreed.mjs, Equoria-uszhf).
  breed: { select: { breedGeneticProfile: true } },
  // Displayed health (utils/horseHealth.mjs) for the bad-health rule.
  age: true,
  lastFedDate: true,
  hungerSince: true,
  lastVettedDate: true,
});

/** The rider fields C10 reads from the active assignment. */
const assignmentSelect = Object.freeze({
  horseId: true,
  rider: { select: { retired: true, userId: true, feeUnpaidSince: true } },
});

/**
 * The active rider assignment per horse, for C10. Assigning a rider deactivates
 * the horse's other assignments, so there is one; the newest is the one judged
 * if the data says otherwise. Works with the prisma client or a tx client.
 *
 * @param {object} db
 * @param {number[]} horseIds
 * @returns {Promise<Map<number, { rider: { retired: boolean, userId: string|null, feeUnpaidSince: Date|null } }>>}
 */
export async function loadActiveAssignments(db, horseIds) {
  if (horseIds.length === 0) {
    return new Map();
  }
  const rows = await db.riderAssignment.findMany({
    where: { horseId: { in: horseIds }, isActive: true },
    orderBy: [{ startDate: 'desc' }, { id: 'desc' }],
    select: assignmentSelect,
  });
  const byHorse = new Map();
  for (const row of rows) {
    if (!byHorse.has(row.horseId)) {
      byHorse.set(row.horseId, row);
    }
  }
  return byHorse;
}

/** Age rule (3-20 game years from dateOfBirth): a refusal code or null. */
export function ageRefusal(dateOfBirth, now = new Date()) {
  const ageYears = getHorseAgeYears(dateOfBirth, now);
  if (ageYears < minEntryAgeYears) {
    return 'ageTooYoung';
  }
  if (ageYears > maxEntryAgeYears) {
    return 'ageTooOld';
  }
  return null;
}

/**
 * Health rule: a refusal code or null. The stored legacy finding 'Injured'
 * keeps its own code (worded as Bad health, Q-DESK-477); any other horse in
 * Bad health is refused too (owner rulings 2026-10-22
 * Equoria-0d4wa, 2026-10-23 Equoria-u0jop: Fair or better to enter). The gate
 * is the one breeding, training and conformation entry apply: hasBadHealth.
 *
 * @param {{ healthStatus?: string|null, age?: number|null,
 *   lastFedDate?: Date|string|null, lastVettedDate?: Date|string|null }|null|undefined} horse
 * @param {Date} [now]
 */
export function healthRefusal(horse, now = new Date()) {
  if (String(horse?.healthStatus).toLowerCase() === 'injured') {
    return 'horseInjured';
  }
  return horse && hasBadHealth(horse, now) ? 'horseBadHealth' : null;
}

/** C10 rider rule over the horse's active assignment: a refusal code or null. */
export function riderRefusal(assignment, userId) {
  if (!assignment?.rider) {
    return 'riderRequired';
  }
  if (assignment.rider.retired === true) {
    return 'riderRetired';
  }
  if (assignment.rider.userId !== userId) {
    return 'riderNotEmployed';
  }
  if (assignment.rider.feeUnpaidSince) {
    return 'riderFeeUnpaid';
  }
  return null;
}

/**
 * Parade only (Q-DESK-549): the horse needs an assigned groom who can work.
 * Other shows never ask for a groom here. A refusal code or null.
 */
export function paradeGroomRefusal(show, groomReady) {
  return show?.showType === 'parade' && groomReady !== true ? 'groomRequired' : null;
}

/**
 * Whether a show turns any horse away on level. Parades never do (Q-DESK-1065).
 * A show read without its levels is an error, never "open to every level".
 *
 * @param {{ showType?: string|null, levelMin?: number, levelMax?: number }} show
 * @returns {boolean}
 */
export function isLevelLimited(show) {
  if (show.showType === 'parade') {
    return false;
  }
  const { levelMin, levelMax } = show;
  if (!Number.isInteger(levelMin) || !Number.isInteger(levelMax)) {
    throw new Error('A show must be read with levelMin and levelMax to judge a level');
  }
  const top = show.showType === 'conformation' ? maxConformationHorseLevel : maxRiddenHorseLevel;
  return levelMin > 1 || levelMax < top;
}

/**
 * The show's level range (Equoria-eb13w): a refusal code or null. A horse that
 * entered and then outgrew the range stays in: only entry asks.
 *
 * @param {object} show - the show's showType, levelMin and levelMax
 * @param {number|null|undefined} horseLevel - its level in the show's
 *   discipline; needed only for a limited show
 */
export function levelRefusal(show, horseLevel) {
  if (!isLevelLimited(show)) {
    return null;
  }
  if (!Number.isInteger(horseLevel)) {
    throw new Error("A limited show is judged on the horse's level, and none was passed");
  }
  return horseLevel < show.levelMin || horseLevel > show.levelMax ? 'showLevelRequired' : null;
}

/**
 * The Prestige rank a show asks for (Equoria-3siaj.3): a refusal code or null. Only entry
 * asks: an entry already made is never judged again (Q-DESK-771).
 *
 * @param {string|null} rankNeeded - null for a show that asks for none
 * @param {string[]} ranksHeld - the horse's ranks in the show's own kind of competition
 *   (loadPrestigeRanks); needed only when the show asks for a rank
 */
export function prestigeRankRefusal(rankNeeded, ranksHeld) {
  if (rankNeeded === null) {
    return null;
  }
  if (!Array.isArray(ranksHeld)) {
    throw new Error("A show that asks for a rank is judged on the horse's ranks: none were passed");
  }
  return ranksHeld.some(rank => prestigeRankAtLeast(rank, rankNeeded))
    ? null
    : 'prestigeRankRequired';
}

/**
 * The breed a Registry Championship is for (Equoria-2xni0.6): a refusal code or null. Only entry
 * asks, as for the rank.
 *
 * @param {number|undefined} breedNeeded - left out by rankRuleOf for a show open to every breed
 * @param {number|null|undefined} breedHeld - the breed whose registry the horse is in, null for
 *   none (horses loadRegistryBreeds); needed only when the show asks for a breed
 */
export function registryBreedRefusal(breedNeeded, breedHeld) {
  if (breedNeeded === undefined) {
    return null;
  }
  if (!Number.isInteger(breedNeeded) || breedHeld === undefined) {
    throw new Error("A show for one breed is judged on the horse's registry, and it was not read");
  }
  return breedHeld === breedNeeded ? null : 'registryBreedRequired';
}

/**
 * The 3-type limit: a show of an active type is always fine; a new type only
 * while fewer than 3 types are active. A refusal code or null.
 */
export function disciplineTypeRefusal(show, activeTypes = []) {
  if (activeTypes.includes(disciplineTypeOf(show))) {
    return null;
  }
  return activeTypes.length >= maxActiveDisciplineTypes ? 'disciplineTypeLimit' : null;
}

/**
 * C12 Gaited rule: a refusal code or null. Only a gaited breed may show Gaited
 * (owner ruling 2026-10-19, Equoria-uszhf: the breed alone decides, never a
 * trait), and the horse must have named special gaits to be judged on.
 *
 * @param {string} discipline
 * @param {object|null|undefined} gaitScores - horse.gaitScores
 * @param {{ breedGeneticProfile?: unknown }|null|undefined} breed - horse.breed
 */
export function gaitingRefusal(discipline, gaitScores, breed) {
  if (!breedAllowsDiscipline(breed, discipline)) {
    return 'gaitedBreedRequired';
  }
  return discipline === 'Gaited' && !hasGaiting(gaitScores) ? 'gaitingRequired' : null;
}

/**
 * The entry rules over already-loaded data: the first refusal code, or null
 * when the horse may enter. Pure. The one source for the entry transaction, the
 * next-action suggestions and the eligibility summary.
 *
 * @param {object} input
 * @param {{ showType?: string, discipline?: string, levelMin?: number,
 *   levelMax?: number }} input.show - a show, or for a show-less check (the
 *   eligibility summary) just `{ discipline }` with judgeLevel false.
 * @param {number|null} [input.horseLevel] - the horse's level for this show
 *   (competition horseLevelForShow); null for a show that limits no one
 * @param {boolean} [input.judgeLevel] - false only when there is no show
 * @param {string|null} [input.rankNeeded] - the Prestige rank the show asks for
 *   (competition rankRuleOf). Left out only when the show was read without its event
 *   class; a show that carries the class must be judged on it, so that throws.
 * @param {string[]} [input.ranksHeld] - the horse's ranks in the show's own kind of
 *   competition (loadPrestigeRanks)
 * @param {number} [input.breedNeeded] - the breed a Registry Championship is for (rankRuleOf);
 *   such a show judged without it throws
 * @param {number|null} [input.breedHeld] - the breed whose registry the horse is in
 *   (horses loadRegistryBreeds)
 * @param {{ dateOfBirth?: Date|string|null, healthStatus?: string|null,
 *   gaitScores?: object|null, age?: number|null, lastFedDate?: Date|string|null,
 *   lastVettedDate?: Date|string|null }} input.horse - entryRuleHorseSelect fields
 * @param {{ rider?: { retired?: boolean, userId?: string|null } }|null|undefined}
 *   input.assignment - the horse's active assignment (loadActiveAssignments)
 * @param {boolean} [input.alreadyEntered]
 * @param {string[]} [input.activeTypes] - the horse's active discipline types
 *   (loadActiveDisciplineTypes)
 * @param {string} input.userId - the horse's owner
 * @param {boolean} [input.groomReady] - the horse has an assigned groom who can work
 *   (grooms loadHorsesWithConformationGroom); only a Parade asks for it
 * @param {Date} [input.now]
 * @returns {keyof entryRefusals | null}
 */
export function evaluateEntryRules({
  show,
  horse,
  assignment,
  alreadyEntered = false,
  activeTypes = [],
  userId,
  groomReady = false,
  horseLevel = null,
  judgeLevel = true,
  rankNeeded,
  ranksHeld,
  breedNeeded,
  breedHeld,
  now = new Date(),
}) {
  if (rankNeeded === undefined && show.prestigeEventClass !== undefined) {
    throw new Error('A show read with its event class is judged on a rank, and none was passed');
  }
  if (breedNeeded === undefined && show.prestigeEventClass === 'registryChampionship') {
    throw new Error('A Registry Championship is judged on a breed, and none was passed');
  }
  const level = () => (judgeLevel ? levelRefusal(show, horseLevel) : null);
  if (alreadyEntered) {
    return 'alreadyEntered';
  }
  // Owner ruling (2026-10-05/07/12): undated shows refuse entry. Only a show
  // snapshot that carries closeDate is judged (the eligibility summary has no
  // show); conformation keeps its own schedule (7 days from createdAt).
  if (show.showType !== 'conformation' && show.closeDate === null) {
    return 'showUndated';
  }
  // Before the Conformation return: its events ask for a rank too (Equoria-3siaj.3).
  const eventCode =
    registryBreedRefusal(breedNeeded, breedHeld) ??
    prestigeRankRefusal(rankNeeded ?? null, ranksHeld);
  if (eventCode) {
    return eventCode;
  }
  if (show.showType === 'conformation') {
    // C11: conformation's own age 0+ / groom rules live in its controller; it
    // still counts as one discipline type (C13).
    return level() ?? disciplineTypeRefusal(show, activeTypes);
  }
  return (
    ageRefusal(horse?.dateOfBirth, now) ??
    healthRefusal(horse, now) ??
    riderRefusal(assignment, userId) ??
    paradeGroomRefusal(show, groomReady) ??
    gaitingRefusal(show.discipline, horse?.gaitScores, horse?.breed) ??
    level() ??
    disciplineTypeRefusal(show, activeTypes)
  );
}

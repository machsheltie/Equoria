/**
 * Which Prestige ranks a horse's settled results have earned (Equoria-jyf8c.4). One entry
 * point: replayPrestigeRanks. No database, no clock, and nothing here changes a score.
 *
 * Sources: Stacey's rulings Q-DESK-766 (points), 767 (valid fields only), 768 (the new major
 * event for Legendary), 769 (Conformation Legend), 988 (Conformation's own points) and 989
 * (Championship pairs for Elite only); the credential ladder and career patterns of Bible
 * volume 13.
 *
 * How the ladder is read:
 * - A credential is a first, second or third place in a valid field of a Qualifier or higher.
 *   A higher event may fill a lower rank's gate.
 * - One result cannot fill two ranks in a row. It may help again two ranks later.
 * - The evidence kept with a rank proves that rank only. Each rank is worked out afresh, so the
 *   stored lists of two ranks in a row may name the same result: when the higher one was
 *   reached, a later result could stand for the lower.
 * - Row order decides what came first, never the time: a night's shows can share one.
 * - A rank is never taken away. The rows are walked from the first, so one call for a whole
 *   career and a call after every show give the same ranks with the same evidence.
 */

import {
  credentialLevelOf,
  overallPrestigeScope,
  prestigeRankAtLeast,
  prestigeScopeOf,
} from '../../../constants/prestigeRanks.mjs';

/** Stored with every rank, so ranks from later rules can be told apart. */
export const prestigeRankRulesVersion = 'ranks.1';

const rankPoints = Object.freeze({
  /** Q-DESK-766: each ridden discipline, Parades, and the overall rank. */
  standard: Object.freeze({
    recognized: 300,
    accomplished: 1000,
    distinguished: 2500,
    elite: 5000,
    renowned: 10000,
    legendary: 20000,
  }),
  /** Q-DESK-988 A: the Conformation rank only. */
  conformation: Object.freeze({
    recognized: 15,
    accomplished: 50,
    distinguished: 125,
    elite: 250,
    renowned: 500,
    legendary: 1000,
  }),
});

/**
 * Q-DESK-1131 A: the Prestige a horse must have in Conformation, besides being Distinguished
 * there, for Conformation to be one of the three kinds of competition of the Multi-Discipline
 * Great path. None: Distinguished at its own 125 points is enough.
 */
export const conformationPointsForMultiDisciplineGreat = 0;

/**
 * The results each rank asks for: any one of its lists. The lists are tried in this order and
 * filled with the earliest results, so the same ledger always gives the same evidence. A win
 * alone is enough wherever three placings are, so no list mixes the two.
 */
const credentialGates = {
  recognized: [[]],
  accomplished: [
    ['qualifierWin'],
    ['championshipWin'],
    ['majorWin'],
    ['qualifierPlacing', 'qualifierPlacing', 'qualifierPlacing'],
    ['qualifierPlacing', 'qualifierPlacing', 'championshipPlacing'],
    ['qualifierPlacing', 'qualifierPlacing', 'majorPlacing'],
    ['qualifierPlacing', 'championshipPlacing', 'championshipPlacing'],
    ['qualifierPlacing', 'championshipPlacing', 'majorPlacing'],
    ['qualifierPlacing', 'majorPlacing', 'majorPlacing'],
    ['championshipPlacing', 'championshipPlacing', 'championshipPlacing'],
    ['championshipPlacing', 'championshipPlacing', 'majorPlacing'],
    ['championshipPlacing', 'majorPlacing', 'majorPlacing'],
    ['majorPlacing', 'majorPlacing', 'majorPlacing'],
  ],
  distinguished: [
    ['championshipWin'],
    ['majorWin'],
    ['championshipPlacing', 'championshipPlacing', 'championshipPlacing'],
    ['championshipPlacing', 'championshipPlacing', 'majorPlacing'],
    ['championshipPlacing', 'majorPlacing', 'majorPlacing'],
    ['majorPlacing', 'majorPlacing', 'majorPlacing'],
  ],
  // The pair of Championship wins is for Elite alone (Q-DESK-989 A).
  elite: [['majorWin'], ['championshipWin', 'championshipWin']],
  renowned: [
    ['majorWin', 'majorWin', 'majorWin'],
    ['majorWin', 'majorWin', 'majorPlacing'],
  ],
};
/** The ranks that gates decide, lowest first. Legendary has its own rules. */
const gatedRanks = Object.keys(credentialGates);

/**
 * The points each rank needs in one scope.
 *
 * @param {'ridden'|'conformation'|'parade'|null} showType - of the scope; null for overall
 * @returns {Readonly<Record<string, number>>} points by rank
 */
export function prestigeRankPointsFor(showType) {
  if (showType === 'conformation') {
    return rankPoints.conformation;
  }
  if (showType === null || showType === 'ridden' || showType === 'parade') {
    return rankPoints.standard;
  }
  throw new Error(`Unknown show type for Prestige ranks: ${showType}`);
}

/**
 * Whether a result can help fill a rank's gate: first to third, in a valid field (Q-DESK-767),
 * in a Qualifier or higher.
 *
 * @param {{ eventClass: string, placement: number, prestigeValid: boolean }} row
 */
export function isPrestigeCredential({ eventClass, placement, prestigeValid }) {
  const level = credentialLevelOf(eventClass);
  return level !== null && prestigeValid && placement >= 1 && placement <= 3;
}

/** What each career path to Legendary asks for (Bible volume 13; Q-DESK-769). */
const pathNeeds = {
  dominantSpecialist: { majorWins: 5 },
  multiDisciplineGreat: { distinguishedKinds: 3, majorWins: 4, kindsWonIn: 2 },
  conformationLegend: { registryWins: 3, otherResults: 2 },
  majorEventLegend: { majorWins: 4, eventClasses: 2 },
};

const conformationScopeKey = prestigeScopeOf({ showType: 'conformation' }).scopeKey;
const scopeKeyOf = result => prestigeScopeOf(result).scopeKey;

/** The earliest `count` wins that cover at least `groups` different groups, or null. */
function winsAcross(wins, count, groups, groupOf) {
  const firstOfGroup = new Map();
  for (const win of wins) {
    const group = groupOf(win);
    if (!firstOfGroup.has(group)) {
      firstOfGroup.set(group, win);
    }
  }
  if (wins.length < count || firstOfGroup.size < groups) {
    return null;
  }
  const needed = [...firstOfGroup.values()].slice(0, groups);
  const others = wins.filter(win => !needed.includes(win));
  return [...needed, ...others.slice(0, count - groups)];
}

/**
 * The career paths, in the order they are tried: each gives the results that prove it, or null.
 * `majorWin` holds one win for each event, so counting wins counts separate events.
 */
const legendaryPaths = {
  dominantSpecialist({ credentials }) {
    const winsByKind = new Map();
    for (const win of credentials.majorWin) {
      const kind = scopeKeyOf(win);
      winsByKind.set(kind, [...(winsByKind.get(kind) ?? []), win]);
    }
    const { majorWins } = pathNeeds.dominantSpecialist;
    const enough = [...winsByKind.values()].find(wins => wins.length >= majorWins);
    return enough?.slice(0, majorWins) ?? null;
  },
  /** Overall only, without a check: one kind of competition alone never has wins in two. */
  multiDisciplineGreat({ credentials }, distinguishedKinds) {
    const needs = pathNeeds.multiDisciplineGreat;
    if (distinguishedKinds() < needs.distinguishedKinds) {
      return null;
    }
    return winsAcross(credentials.majorWin, needs.majorWins, needs.kindsWonIn, scopeKeyOf);
  },
  conformationLegend({ credentials, conformationByEvent }) {
    const { registryWins, otherResults } = pathNeeds.conformationLegend;
    const wins = credentials.majorWin
      .filter(win => win.showType === 'conformation' && win.eventClass === 'registryChampionship')
      .slice(0, registryWins);
    if (wins.length < registryWins || conformationByEvent.size < registryWins + otherResults) {
      return null;
    }
    const wonAt = new Set(wins.map(win => win.occurrenceKey));
    const others = [...conformationByEvent.values()].filter(r => !wonAt.has(r.occurrenceKey));
    return [...wins, ...others.slice(0, otherResults)];
  },
  majorEventLegend({ credentials }) {
    const { majorWins, eventClasses } = pathNeeds.majorEventLegend;
    return winsAcross(credentials.majorWin, majorWins, eventClasses, win => win.eventClass);
  },
};

/** What the walk knows about one scope so far. Every list of results is in row order. */
function newCareer(heldHere) {
  return {
    points: 0,
    credentials: {
      qualifierWin: [],
      qualifierPlacing: [],
      championshipWin: [],
      championshipPlacing: [],
      majorWin: [],
      majorPlacing: [],
    },
    /** One result for each event: its best major result, or its first Championship win. */
    countedByEvent: new Map(),
    /** The first Conformation result at each Championship or higher. */
    conformationByEvent: new Map(),
    /** How many of gatedRanks these rows have reached. */
    gatesReached: 0,
    held: heldHere,
    /** The row that made the horse Renowned: the stored one when there is one. */
    renowned: heldHere.find(({ rank }) => rank === 'renowned') ?? null,
    /** The first major placing after that row (Q-DESK-768). */
    freshMajor: null,
    legendary: false,
  };
}

function timeOf(value, name) {
  const time = value?.getTime?.();
  if (!Number.isFinite(time)) {
    throw new Error(`Prestige ranks need ${name} as a date`);
  }
  return time;
}

/**
 * How a row stands to the row that completed a rank: below 0 before it, 0 the same, above 0
 * after it. When that row is gone with its show, only the two times can tell.
 */
function comparedWith(row, { prestigeEventId, reachedAt }) {
  return prestigeEventId === null
    ? timeOf(row.settledAt, 'settledAt') - timeOf(reachedAt, 'reachedAt')
    : row.id - prestigeEventId;
}

function addCredential(career, row) {
  const level = credentialLevelOf(row.eventClass);
  const result = {
    prestigeEventId: row.id,
    eventClass: row.eventClass,
    showType: row.showType,
    discipline: row.discipline,
    placement: row.placement,
    occurrenceKey: row.prestigeOccurrenceKey,
  };
  const { credentials, countedByEvent, conformationByEvent, renowned } = career;
  const kind = `${level}${row.placement === 1 ? 'Win' : 'Placing'}`;

  if (level === 'major' || kind === 'championshipWin') {
    // Two results at one event are one result: the better one.
    const counted = countedByEvent.get(result.occurrenceKey);
    if (!counted || result.placement < counted.result.placement) {
      if (counted) {
        credentials[counted.kind] = credentials[counted.kind].filter(r => r !== counted.result);
      }
      countedByEvent.set(result.occurrenceKey, { kind, result });
      credentials[kind].push(result);
    }
  } else {
    credentials[kind].push(result);
  }

  const isChampionshipLevel = level !== 'qualifier';
  if (
    row.showType === 'conformation' &&
    isChampionshipLevel &&
    !conformationByEvent.has(result.occurrenceKey)
  ) {
    conformationByEvent.set(result.occurrenceKey, result);
  }
  if (level === 'major' && renowned && comparedWith(row, renowned) > 0) {
    career.freshMajor ??= result;
  }
}

/** The earliest results of the wanted kinds that the rank below did not use, or null. */
function pickResults(credentials, kinds, usedBelow) {
  const picked = [];
  for (const kind of kinds) {
    const next = credentials[kind].find(r => !usedBelow.includes(r) && !picked.includes(r));
    if (!next) {
      return null;
    }
    picked.push(next);
  }
  return picked;
}

/**
 * Fill the gates of all the given ranks, lowest first, no result in two of them in a row.
 * Returns the results that filled the last one, or null when no arrangement works.
 */
function fillGates(credentials, [rank, ...ranksAbove], usedBelow = []) {
  for (const kinds of credentialGates[rank]) {
    const picked = pickResults(credentials, kinds, usedBelow);
    const last = picked && ranksAbove.length ? fillGates(credentials, ranksAbove, picked) : picked;
    if (last) {
      return last;
    }
  }
  return null;
}

/** The ranks a scope reaches on this row, lowest first. */
function ranksReachedOn(row, career, scope, distinguishedKinds) {
  const needed = prestigeRankPointsFor(scope.showType);
  const reached = [];
  const add = (rank, results, legendaryPath, freshMajor) =>
    reached.push({
      ...scope,
      rank,
      prestigeEventId: row.id,
      prestigeTotal: career.points,
      evidence: {
        results: results.toSorted((a, b) => a.prestigeEventId - b.prestigeEventId),
        freshMajor,
      },
      legendaryPath,
    });

  while (career.gatesReached < gatedRanks.length) {
    const rank = gatedRanks[career.gatesReached];
    const results =
      career.points >= needed[rank]
        ? fillGates(career.credentials, gatedRanks.slice(0, career.gatesReached + 1))
        : null;
    if (!results) {
      break;
    }
    career.gatesReached += 1;
    add(rank, results, null, null);
    if (rank === 'renowned') {
      career.renowned ??= { prestigeEventId: row.id };
    }
  }

  // A new major event exists only after Renowned, so it stands for both.
  if (!career.legendary && career.freshMajor && career.points >= needed.legendary) {
    for (const [path, findResults] of Object.entries(legendaryPaths)) {
      const results = findResults(career, distinguishedKinds);
      if (results) {
        career.legendary = true;
        add('legendary', results, path, career.freshMajor);
        break;
      }
    }
  }
  return reached;
}

function isDistinguishedAt(row, career) {
  const isEnough = rank => prestigeRankAtLeast(rank, 'distinguished');
  return (
    (career.gatesReached > 0 && isEnough(gatedRanks[career.gatesReached - 1])) ||
    career.held.some(held => isEnough(held.rank) && comparedWith(row, held) >= 0)
  );
}

/** Stop on a record that was not read whole: a rank lost in silence would never be noticed. */
function checkRow(row, previousId) {
  if (!Number.isInteger(row.id) || row.id <= previousId) {
    throw new Error(`Prestige ledger rows must be in id order: ${row.id} after ${previousId}`);
  }
  if (!Number.isInteger(row.points) || row.points < 0) {
    throw new Error(`Prestige ledger row ${row.id} has no usable points: ${row.points}`);
  }
  if (!Number.isInteger(row.placement)) {
    throw new Error(`Prestige ledger row ${row.id} has no placement`);
  }
  if (typeof row.prestigeValid !== 'boolean') {
    throw new Error(`Prestige ledger row ${row.id} has no prestigeValid`);
  }
  if (isPrestigeCredential(row) && !row.prestigeOccurrenceKey?.trim()) {
    throw new Error(`Prestige ledger row ${row.id} is a ${row.eventClass} without occurrence key`);
  }
}

function checkHeld(held) {
  prestigeRankAtLeast(held.rank, 'recognized');
  if (!held.scopeKey?.trim()) {
    throw new Error(`Held Prestige rank ${held.rank} has no scopeKey`);
  }
  if (held.prestigeEventId === null) {
    timeOf(held.reachedAt, 'reachedAt');
  } else if (!Number.isInteger(held.prestigeEventId)) {
    throw new Error(`Held Prestige rank ${held.scopeKey} ${held.rank} has no prestigeEventId`);
  }
}

/**
 * Every rank that one horse's ledger has earned and that it does not hold yet, in the order
 * reached: for one row the horse's own kind of competition before overall, and lower ranks
 * before higher ones. Pass ALL the horse's ledger rows, not only the new ones.
 *
 * @param {Array<{ id: number, showType: string, discipline: string, eventClass: string,
 *   prestigeOccurrenceKey: string|null, placement: number, prestigeValid: boolean,
 *   points: number, settledAt: Date }>} rows - horse_prestige_events rows in `id` order.
 *   `points` is prestigeAwarded plus any title or record points of the same row.
 * @param {{ held: Array<{ scopeKey: string, rank: string, prestigeEventId: number|null,
 *   reachedAt: Date }> }} options - the horse's horse_prestige_ranks rows, all scopes
 * @returns {Array<{ scopeKey: string, showType: string|null, discipline: string|null,
 *   rank: string, prestigeEventId: number, prestigeTotal: number, evidence: object,
 *   legendaryPath: string|null }>} `prestigeEventId` is the row that completed the rank and
 *   `prestigeTotal` the scope's points at that row
 */
export function replayPrestigeRanks(rows, { held }) {
  held.forEach(checkHeld);
  const careers = new Map();
  const careerOf = scopeKey => {
    if (!careers.has(scopeKey)) {
      careers.set(scopeKey, newCareer(held.filter(rank => rank.scopeKey === scopeKey)));
    }
    return careers.get(scopeKey);
  };
  // A held rank counts even when every row of its own scope is gone.
  held.forEach(({ scopeKey }) => careerOf(scopeKey));

  const distinguishedKindsAt = row =>
    [...careers].filter(
      ([scopeKey, career]) =>
        scopeKey !== overallPrestigeScope.scopeKey &&
        isDistinguishedAt(row, career) &&
        (scopeKey !== conformationScopeKey ||
          career.points >= conformationPointsForMultiDisciplineGreat),
    ).length;

  const found = [];
  let previousId = 0;
  for (const row of rows) {
    checkRow(row, previousId);
    previousId = row.id;
    for (const scope of [prestigeScopeOf(row), overallPrestigeScope]) {
      const career = careerOf(scope.scopeKey);
      career.points += row.points;
      if (isPrestigeCredential(row)) {
        addCredential(career, row);
      }
      found.push(...ranksReachedOn(row, career, scope, () => distinguishedKindsAt(row)));
    }
  }
  return found.filter(
    ({ scopeKey, rank }) => !held.some(h => h.scopeKey === scopeKey && h.rank === rank),
  );
}

import { ownerPlacementXp } from '../../../constants/ownerPlacementXp.mjs';
import { teamShowType } from '../../../constants/teamEvents.mjs';
import logger from '../../../utils/logger.mjs';
import { getDisciplineStats } from './disciplineRules.mjs';

export { getDisciplineStats as getRelevantStats };

/** The shares for 1st, 2nd, and 3rd. */
const prizeSlots = [0.5, 0.3, 0.2];
export const paidPlaceCount = prizeSlots.length;

/**
 * Coins owed to a staged placing. Shares round down and, in a full podium,
 * the remaining coins go to the winner (Equoria-w7fnz).
 */
export function calculatePlacedPrize(totalPrize, placement, entrantCount) {
  const floorShare = place => Math.floor(totalPrize * (prizeSlots[place - 1] ?? 0));
  return placement === 1 && entrantCount >= paidPlaceCount
    ? totalPrize - floorShare(2) - floorShare(3)
    : floorShare(placement);
}

/**
 * Coins owed to a staged placing of a Parade (Q-DESK-525 and Q-DESK-551, design
 * P-24a, P-24b, P-25d) or of a major event (Q-DESK-1062). The whole pot is always paid: with three or more horses
 * the shares are 50/30/20; with two the placed horses split it 50:30 (62.5% and
 * 37.5%); one horse takes all of it. Each share below first place rounds down
 * and the coins left over go to the winner. Nothing goes back to anyone.
 */
export function calculateParadePrize(totalPrize, placement, entrantCount) {
  const placed = Math.min(entrantCount, paidPlaceCount);
  if (!(placement >= 1) || placement > placed) {
    return 0;
  }
  // Whole-number weights keep every division exact (0.3 is not).
  const weights = [50, 30, 20].slice(0, placed);
  const weightSum = weights.reduce((sum, w) => sum + w, 0);
  const floorShare = place => Math.floor((totalPrize * weights[place - 1]) / weightSum);
  if (placement > 1) {
    return floorShare(placement);
  }
  let rest = totalPrize;
  for (let place = 2; place <= placed; place += 1) {
    rest -= floorShare(place);
  }
  return rest;
}

/**
 * True for a Parade the game itself runs (a seasonal event's): it has no host and no club.
 * Its pot is the entry fees (Q-DESK-487, design P-24).
 *
 * @param {{ showType?: string, createdByUserId?: string|null, createdByClubId?: number|null }} show
 */
export function isGameRunParade(show) {
  return show.showType === 'parade' && !show.createdByUserId && !show.createdByClubId;
}

/**
 * True for a Conformation Show the game itself holds: no host, no creator and no club. The
 * entry fees it holds go back out to its top three (Q-DESK-986, Equoria-cjz1j.1).
 *
 * @param {{ showType?: string, hostUserId?: string|null, createdByUserId?: string|null,
 *   createdByClubId?: number|null }} show
 */
export function isGameHeldConformationShow(show) {
  return show.showType === 'conformation' && nobodyMade(show);
}

/** No host, no creator and no club: the game's own show, or an old one whose host is gone. */
const nobodyMade = show => !show.hostUserId && !show.createdByUserId && !show.createdByClubId;

/** The show types whose theme shows the game pays a prize of its own: ridden and team events. */
const gamePaidShowTypes = Object.freeze(['ridden', teamShowType]);

/**
 * True when a show of a type that can be game-paid was made by nobody and its Prestige event
 * class was not read (the shared client leaves it out of every read). Its class is what tells a
 * theme show from an old show whose host is gone, so it must be read before either rule is asked.
 *
 * @param {{ showType?: string, prestigeEventClass?: string, hostUserId?: string|null,
 *   createdByUserId?: string|null, createdByClubId?: number|null }} show
 */
export function lacksEventClass(show) {
  return (
    gamePaidShowTypes.includes(show.showType) &&
    nobodyMade(show) &&
    show.prestigeEventClass === undefined
  );
}

/** True for a show nobody made of the class seasonalEvent: one the game holds for a theme. */
function isGameSeasonalShow(show) {
  if (lacksEventClass(show)) {
    throw new Error(`Show ${show.id} has no host and its Prestige event class was not read`);
  }
  return nobodyMade(show) && show.prestigeEventClass === 'seasonalEvent';
}

/**
 * True for a show of a month's theme: its top three take home pieces of the month's material
 * (Q-DESK-981 A, Equoria-hmm14.2) and its placings earn double Horse Points. These are the game's
 * own Parades and the shows of the class seasonalEvent the game holds. Never a test for how a show
 * pays: see isGamePaidShow and paysFeesToPlacings.
 *
 * @param {{ showType?: string, prestigeEventClass?: string, hostUserId?: string|null,
 *   createdByUserId?: string|null, createdByClubId?: number|null }} show
 */
export function isThemeShow(show) {
  return isGameRunParade(show) || isGameSeasonalShow(show);
}

/**
 * True for a ridden or team theme show (Equoria-4m2ca.6, Q-DESK-583 A): the game pays its prize
 * from coins held when it opens, its entry fees leave the game and what nobody wins is burned.
 * A Parade and a Conformation theme show pay out their own entry fees instead. A theme show must
 * never be listed in majorEventClasses, or its fees would be paid out on top of the prize.
 *
 * @param {{ showType?: string, prestigeEventClass?: string, hostUserId?: string|null,
 *   createdByUserId?: string|null, createdByClubId?: number|null }} show
 */
export function isGamePaidShow(show) {
  return gamePaidShowTypes.includes(show.showType) && isGameSeasonalShow(show);
}

/** The event classes whose entry fees are their prize (Q-DESK-1062). */
export const majorEventClasses = Object.freeze([
  'qualifier',
  'championship',
  'prestigeInvitational',
]);

/**
 * True for a Qualifier, Championship or Prestige Invitational the game holds (Equoria-3siaj.4).
 * It is known by its class, never by having no host: an old ridden show whose host is gone has
 * none either, and its fees still burn. The shared client leaves the class out of every read, so
 * a ridden show nobody made whose class was not read throws: it must never pass for a regular one.
 *
 * @param {{ id?: number, showType?: string, prestigeEventClass?: string, hostUserId?: string|null,
 *   createdByUserId?: string|null, createdByClubId?: number|null }} show
 */
export function isMajorEvent(show) {
  if (!nobodyMade(show)) {
    return false;
  }
  if (show.showType === 'ridden' && show.prestigeEventClass === undefined) {
    throw new Error(`Show ${show.id} has no host and its Prestige event class was not read`);
  }
  return majorEventClasses.includes(show.prestigeEventClass);
}

/**
 * True for an event the game holds whose entry fees are its prize, whatever its show type: a major
 * event, and a Registry Championship (Equoria-2xni0.6). The game opens the latter in Conformation
 * only, which pays them anyway; a ridden one must not burn them. It is not a major event: the
 * Arena's program lists those by kind, and it has none.
 */
function feesAreItsPrize(show) {
  return (
    isMajorEvent(show) || (nobodyMade(show) && show.prestigeEventClass === 'registryChampionship')
  );
}

/**
 * True for a show that pays the entry fees it holds to its top three, 50/30/20: the game's own
 * Parades (Q-DESK-487), Conformation Shows (Q-DESK-986), major events (Q-DESK-1062) and Registry
 * Championships (Q-DESK-1083: "the same as a Championship").
 */
export function paysFeesToPlacings(show) {
  return isGameRunParade(show) || isGameHeldConformationShow(show) || feesAreItsPrize(show);
}

/**
 * True for a show the game itself holds, whichever of the two ways it pays: nobody hosts it, so
 * none of its coins ever go to a host, and what its placings do not take leaves the game.
 */
export function isGameHeldShow(show) {
  return isGamePaidShow(show) || paysFeesToPlacings(show);
}

/**
 * True for a show that always pays its whole pot to the horses that placed, a short field too
 * (calculateParadePrize): any Parade (Q-DESK-525, Q-DESK-551) and an event whose entry fees are
 * its prize (Q-DESK-1062).
 */
export function paysWholePot(show) {
  return show.showType === 'parade' || feesAreItsPrize(show);
}

/**
 * Design P-16 / P-16b (Equoria-k1p62.10) and Q-DESK-487: Horse Points are doubled at the game's
 * monthly-theme shows, so a theme show pays 20/10/6 and 2 for every other finisher. A club Parade
 * pays the normal 10/5/3/1. Player experience is never doubled (20/15/10).
 */
export const themeShowHorsePointsMultiplier = 2;

/**
 * How a placement's awards differ from an ordinary ridden show's (empty for every such show): a
 * theme show doubles Horse Points, and a Parade, whoever runs it, has no post-show stat roll
 * (P-16a, Equoria-giu86).
 *
 * @param {{ showType?: string, prestigeEventClass?: string, hostUserId?: string|null,
 *   createdByUserId?: string|null, createdByClubId?: number|null }} show
 * @returns {{ skipStatGain?: boolean, horsePointsMultiplier?: number }}
 */
export function placementAwardOptions(show) {
  const horsePointsMultiplier = isThemeShow(show) ? themeShowHorsePointsMultiplier : 1;
  if (show.showType === 'parade') {
    return { skipStatGain: true, horsePointsMultiplier };
  }
  return horsePointsMultiplier === 1 ? {} : { horsePointsMultiplier };
}

/** Design P-18: the ribbons of 1st, 2nd and 3rd at a Parade. */
const paradePodiumRibbons = Object.freeze(['Blue', 'Red', 'Yellow']);

/** Design P-18: the ribbon of every Parade finisher placed 4th or lower. */
export const paradeFinisherRibbon = 'White';

/**
 * The ribbon a Parade placement wins (design P-18 and P-20, Equoria-k1p62.10).
 *
 * The colours are the ones Stacey's Parade-awards question listed for every choice
 * (Q-DESK-487: "ribbons (Blue, Red, Yellow, White)"), in the order of the live
 * conformation ribbons (`rewardTable` in conformationShowScoring.mjs): Blue, Red and
 * Yellow for 1st to 3rd, White for every other finisher. Nothing else rides on a
 * Parade ribbon (no title points or breeding boost). The ribbon is not stored: it
 * follows from the place recorded on the result.
 *
 * @param {number} placement - 1-indexed place.
 * @returns {string|null} The ribbon, or null for anything that is not a place.
 */
export function paradeRibbon(placement) {
  if (!Number.isInteger(placement) || placement < 1) {
    return null;
  }
  return paradePodiumRibbons[placement - 1] ?? paradeFinisherRibbon;
}

/**
 * Calculate the prize for a placing in a field of the given size.
 * @param {number} totalPrizePool - Total prize money available
 * @param {number} placement - Horse's placement (1st, 2nd, 3rd, etc.)
 * @param {number} totalEntries - Total number of entries
 * @returns {number} Prize amount
 */
export function calculatePrizeAmount(totalPrizePool, placement, totalEntries) {
  try {
    if (placement <= 0 || placement > totalEntries) {
      return 0;
    }

    return calculatePlacedPrize(Math.max(0, totalPrizePool), placement, totalEntries);
  } catch (error) {
    logger.error('[competitionRewards.calculatePrizeAmount] Error:', error.message);
    return 0;
  }
}

/** The paid shares for a full podium. */
export function calculatePrizeDistribution(totalPrize) {
  return {
    first: calculatePrizeAmount(totalPrize, 1, paidPlaceCount),
    second: calculatePrizeAmount(totalPrize, 2, paidPlaceCount),
    third: calculatePrizeAmount(totalPrize, 3, paidPlaceCount),
  };
}

/**
 * Award table. Horse Points (stored as `horseXp`) are 10 / 5 / 3 for 1st / 2nd /
 * 3rd and 1 for every other finisher: owner ruling R8 (Stacey, 2026-10-15) and
 * BIBLE 13:209-210 [LOCKED] (Equoria-576c0 B1; was PRD-03 §2.1's 30/27/25/20).
 * Player XP 20/15/10 (BIBLE 13:86-88) and the 10/5/3% stat-gain chances are
 * unchanged. Frozen and pinned by competitionAwards.test.mjs.
 */
const placementAwardTable = Object.freeze({
  1: Object.freeze({
    horseXp: 10,
    userXp: ownerPlacementXp[1],
    statGainChance: 0.1,
    ordinal: '1st',
  }),
  2: Object.freeze({
    horseXp: 5,
    userXp: ownerPlacementXp[2],
    statGainChance: 0.05,
    ordinal: '2nd',
  }),
  3: Object.freeze({
    horseXp: 3,
    userXp: ownerPlacementXp[3],
    statGainChance: 0.03,
    ordinal: '3rd',
  }),
});

// Every completed competition earns Horse Points, including non-placement
// (BIBLE 13:209): 1 Horse Point for 4th and beyond, but NO player XP and NO
// stat-gain roll.
const participationAward = Object.freeze({ horseXp: 1, userXp: 0, statGainChance: 0 });

/**
 * Map a NUMERIC placement (the executor stores the Int rank, Equoria-f46tb; this
 * takes the 1-based number) to its award row. Placements 1-3 get the podium row;
 * 4th+ (and any non-integer/invalid input, defensively) get the participation
 * row. The returned `ordinal` ('1st'/'2nd'/'3rd' or `${n}th`) is what
 * `calculateStatGains` keys on and what the audit reason strings read.
 *
 * @param {number} placementNumber - 1-based finishing position.
 * @returns {{horseXp:number, userXp:number, statGainChance:number, ordinal:string}}
 */
export function computePlacementAwards(placementNumber) {
  const n = Number(placementNumber);
  const podium = Number.isInteger(n) ? placementAwardTable[n] : undefined;
  if (podium) {
    return podium;
  }
  const ordinal = Number.isInteger(n) && n >= 1 ? `${n}th` : 'participant';
  return { ...participationAward, ordinal };
}

const podiumByOrdinal = new Map(
  Object.values(placementAwardTable).map(award => [award.ordinal, award]),
);

/**
 * Calculate stat gains for competition winners
 * @param {string} placement - "1st", "2nd", or "3rd"
 * @param {string} discipline - Competition discipline
 * @param {Function} _rngFn - RNG function (default Math.random); injectable for deterministic tests
 * @returns {Object|null} - Stat gain object or null if no gain
 */
export function calculateStatGains(placement, discipline, _rngFn = Math.random) {
  const chance = podiumByOrdinal.get(placement)?.statGainChance;
  if (!chance || _rngFn() > chance) {
    return null; // No stat gain
  }

  // Select random stat from relevant discipline stats
  const relevantStats = getDisciplineStats(discipline);
  const randomStat = relevantStats[Math.floor(_rngFn() * relevantStats.length)];

  logger.info(
    `[competitionRewards.calculateStatGains] ${placement} place winner gained +1 ${randomStat} (${Math.round(chance * 100)}% chance)`,
  );

  return {
    stat: randomStat,
    gain: 1,
  };
}

/** Numeric-placement form of the same post-show stat roll. */
export function calculateStatGain(placement, discipline) {
  try {
    const { ordinal } = computePlacementAwards(placement);
    const gain = calculateStatGains(ordinal, discipline);
    return gain && { stat: gain.stat, amount: gain.gain };
  } catch (error) {
    logger.error('[competitionRewards.calculateStatGain] Error:', error.message);
    return null;
  }
}

/**
 * Calculate total entry fees collected from participants
 * @param {number} entryFee - Entry fee per horse
 * @param {number} numEntries - Number of horses entered
 * @returns {number} - Total entry fees collected
 */
export function calculateEntryFees(entryFee, numEntries) {
  return entryFee * numEntries;
}

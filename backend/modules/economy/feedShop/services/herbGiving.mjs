/**
 * Giving a horse an herb or supplement (Equoria-t4ekc.3, .4; owner rulings Q-DESK-959 A to 961 A,
 * 963 A): what each one does, when it is refused, and the day's mark on the horse. Pure.
 *
 * Economy cannot import Horses, so the facts about the horse are handed in. The mark is
 * `Horse.tack.herb = { givenOn: 'YYYY-MM-DD' }`, the Eastern day of the last one given: a day's
 * name, never a clock. No answer sends it (storedCareRecords.mjs), and none names a chance.
 */

import { isPlainObject } from '../../../../utils/copyOnWriteRewrite.mjs';
import { gameDateKey } from '../../../../utils/gameTime.mjs';
import { usableUnits } from '../../inventory/services/withoutOneItem.mjs';
import { feedCatalog } from './feedCatalog.mjs';
import { herbCatalog } from './herbCatalog.mjs';

/** What each herb adds to the feeding it is given with. The Rosehip Treat goes with none. */
const feedingEffects = Object.freeze({
  sweetCloverBundle: { hungerLevels: 2 },
  raspberryLeafBlend: { pregnancyPoints: 5 },
  goldenOatTonic: { statChancePoints: 5 },
  maresGoldMash: { pregnancyPoints: 10 },
});

/** The most a feeding's stat chance can be with an herb, in percent (Q-DESK-961 A). */
const statChanceMax = 30;

/** The Rosehip Treat, given from the player's hand, and the bond it adds (Q-DESK-959 A). */
export const rosehipTreat = herbCatalog.find(({ itemId }) => itemId === 'rosehipTreat');
export const rosehipTreatBond = 2;

const feedById = new Map(feedCatalog.map(feed => [feed.id, feed]));
/** What the best feed gives a mare in foal for one day: the most a day can ever give. */
const pregnancyPointsMax = Math.max(...feedCatalog.map(feed => feed.pregnancyBonusPct));

/**
 * The herb a feeding can take, by its id, or null for the Rosehip Treat and anything else.
 * @param {unknown} itemId
 */
export function feedingHerbById(itemId) {
  return typeof itemId === 'string' && Object.hasOwn(feedingEffects, itemId)
    ? herbCatalog.find(herb => herb.itemId === itemId)
    : null;
}

/**
 * What one feeding does, with an herb or (null) without.
 *
 * @param {{ itemId: string }|null} herb
 * @param {string} feedTier the feed it is given with
 * @returns {{ hungerLevels: number, statChancePoints: number, pregnancyPoints: number }}
 */
export function herbFeedingEffects(herb, feedTier) {
  const {
    hungerLevels = 1,
    statChancePoints = 0,
    pregnancyPoints = 0,
  } = herb ? feedingEffects[herb.itemId] : {};
  const { statRollPct = 0, pregnancyBonusPct = 0 } = feedById.get(feedTier) ?? {};
  return {
    hungerLevels,
    statChancePoints: Math.min(statChancePoints, statChanceMax - statRollPct),
    pregnancyPoints: Math.min(pregnancyPoints, pregnancyPointsMax - pregnancyBonusPct),
  };
}

/** Has the horse had one on `now`'s Eastern day? Unreadable tack holds no mark. */
export function herbGivenToday(tack, now) {
  return isPlainObject(tack) && isPlainObject(tack.herb) && tack.herb.givenOn === gameDateKey(now);
}

/** The tack document with today's mark. Nothing else on it changes. */
export function withHerbGiven(tack, now) {
  return { ...(isPlainObject(tack) ? tack : {}), herb: { givenOn: gameDateKey(now) } };
}

const hungerThatNeedsTwo = ['Good', 'Fair', 'Bad'];

function sweetCloverRefusal({ name, hunger }) {
  if (hunger === 'Very Good') {
    return { code: 'oneIsEnough', message: 'One ordinary feeding is enough today.' };
  }
  return hungerThatNeedsTwo.includes(hunger)
    ? null
    : { code: 'wellFed', message: `${name} isn't hungry, so this would do nothing.` };
}

function pregnancyHerbRefusal(herb, { inFoal, feedingDaysOver, feedTier, firstFeedingToday }) {
  if (!inFoal) {
    return { code: 'notInFoal', message: 'Only a mare in foal can have this.' };
  }
  if (feedingDaysOver) {
    return {
      code: 'feedingDaysOver',
      message: 'Her seven feeding days are over, so this would do nothing.',
    };
  }
  if (herbFeedingEffects(herb, feedTier).pregnancyPoints === 0) {
    return { code: 'eliteFeed', message: 'Elite Feed already gives her all she can use.' };
  }
  return firstFeedingToday
    ? null
    : {
        code: 'alreadyCounted',
        message:
          "Today's feeding already counts for her foal. Give this with tomorrow's first feeding.",
      };
}

/**
 * Why a horse cannot have this herb now, or null. The day's mark comes before every other reason.
 *
 * @param {{ itemId: string }} herb
 * @param {{ name: string, tack: unknown, hunger: string, inFoal: boolean, feedingDaysOver: boolean,
 *   feedTier: string|null, firstFeedingToday: boolean, bondFull: boolean }} horse `hunger` is the
 *   horse's hunger word, not its shown health, which the vet can lower. `feedingDaysOver` matters
 *   only for a mare in foal.
 * @param {Date} now
 * @returns {{ code: string, message: string }|null}
 */
export function herbRefusal(herb, horse, now) {
  if (herbGivenToday(horse.tack, now)) {
    return {
      code: 'givenToday',
      message: `${horse.name} has already had an herb or supplement today.`,
    };
  }
  switch (herb.itemId) {
    case 'sweetCloverBundle':
      return sweetCloverRefusal(horse);
    case 'raspberryLeafBlend':
    case 'maresGoldMash':
      return pregnancyHerbRefusal(herb, horse);
    case 'rosehipTreat':
      return horse.bondFull
        ? {
            code: 'bondFull',
            message: `Your bond with ${horse.name} is already as strong as it can be.`,
          }
        : null;
    default:
      return null;
  }
}

const isHeld = (record, itemId) => record?.itemId === itemId && usableUnits(record) > 0;

/**
 * Where the inventory holds one of this herb, or -1. Found by what it is: one bought from the
 * shelf has another kind of record id than one the player made, and no made date.
 */
export function heldHerbIndex(inventory, itemId) {
  return inventory.findIndex(record => isHeld(record, itemId));
}

/** The herbs an inventory holds, in the shelf's order, each with how many. */
export function heldHerbs(inventory) {
  return herbCatalog
    .map(herb => ({
      herb,
      count: inventory
        .filter(record => isHeld(record, herb.itemId))
        .reduce((sum, record) => sum + usableUnits(record), 0),
    }))
    .filter(({ count }) => count > 0);
}

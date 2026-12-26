/**
 * paradeDecorationPlaces.mjs (economy / tackShop, Equoria-uhk47, design B-9)
 *
 * A horse has four Parade item places. Glitter Spray is not an ordinary
 * decoration: it is applied once to one horse and lasts a week, the Eastern day
 * it is sprayed plus the next six, and while that week runs it fills one of the
 * four places. It is stored on the horse's tack document as
 * `tack.glitterSpray = { sprayedAt: <ISO instant> }`; it is never an entry of
 * `tack.decorations`. Read by the equip path (the four-place limit) and by the
 * Parade scorer (competition/rules/paradeShowRules.mjs).
 *
 * Owner rulings (Stacey): Q-DESK-486 (applied once, a week, then gone),
 * Q-DESK-521 (all different), Q-DESK-522 (Glitter takes a place, a glittering
 * horse wears at most three others), Q-DESK-523 (spray day plus six, game time
 * Eastern; no re-spray while it lasts).
 */

import { gameDayIndex } from '../../../../utils/gameTime.mjs';

/** Up to four Parade items (P-14b). */
export const paradeItemPlaces = 4;

/** The catalogue id of Glitter Spray. */
export const glitterSprayItemId = 'glitter-spray';

/** The spray day plus the next six (P-12a). */
export const glitterSprayWeekDays = 7;

/**
 * The Eastern game day a horse was sprayed, or null when it has no valid spray record.
 * @param {unknown} tack - Horse.tack
 * @returns {number|null} a gameDayIndex
 */
export function glitterSprayDayIndex(tack) {
  const sprayedAt = tack !== null && typeof tack === 'object' ? tack.glitterSpray?.sprayedAt : null;
  if (typeof sprayedAt !== 'string') {
    return null;
  }
  const at = new Date(sprayedAt);
  return Number.isNaN(at.getTime()) ? null : gameDayIndex(at);
}

/**
 * Is the spray's week running on this Eastern game day?
 * @param {unknown} tack - Horse.tack
 * @param {number|null|undefined} dayIndex - a gameDayIndex
 * @returns {boolean}
 */
export function glitterSprayActiveOn(tack, dayIndex) {
  const sprayed = glitterSprayDayIndex(tack);
  if (sprayed === null || !Number.isInteger(dayIndex)) {
    return false;
  }
  return dayIndex >= sprayed && dayIndex < sprayed + glitterSprayWeekDays;
}

/**
 * The ordinary decoration ids on a tack document: `tack.decorations` without repeats
 * (Q-DESK-521) and without Glitter Spray, which is only ever the spray week.
 * @param {unknown} tack - Horse.tack
 * @returns {string[]}
 */
export function ordinaryDecorationIds(tack) {
  const listed =
    tack !== null && typeof tack === 'object' && Array.isArray(tack.decorations)
      ? tack.decorations
      : [];
  return [...new Set(listed.filter(id => typeof id === 'string' && id !== glitterSprayItemId))];
}

/**
 * How many of the four places are taken on a game day: the ordinary decorations
 * plus the spray while its week runs.
 * @param {unknown} tack - Horse.tack
 * @param {number} dayIndex - a gameDayIndex
 * @returns {number}
 */
export function paradeItemPlacesUsed(tack, dayIndex) {
  return ordinaryDecorationIds(tack).length + (glitterSprayActiveOn(tack, dayIndex) ? 1 : 0);
}

/**
 * Every refusal here carries a `code` (Equoria-v2ims): the Parade window picks its
 * own words by it and never shows the server's sentence.
 */
const refusals = {
  paradePlacesFull: 'A horse wears at most four Parade items. Take one off first.',
  paradePlacesFullGlitter:
    'A horse wears at most four Parade items, and its Glitter Spray holds one of the places while it lasts. Take one off first.',
  paradeDesignWorn:
    'This horse already wears that Parade item. A horse wears each design only once.',
  glitterSprayStillOn:
    'This horse is still glittering. Glitter Spray can be used again when its week ends.',
  glitterSprayPlacesFull:
    'This horse already wears four Parade items. Take one off before using Glitter Spray.',
};

const refusal = code => ({ code, message: refusals[code] });

function placeRefusalOf(tack, itemId, now) {
  if (ordinaryDecorationIds(tack).includes(itemId)) {
    return null;
  }
  if (paradeItemPlacesUsed(tack, gameDayIndex(now)) < paradeItemPlaces) {
    return null;
  }
  return refusal(
    glitterSprayActiveOn(tack, gameDayIndex(now)) ? 'paradePlacesFullGlitter' : 'paradePlacesFull',
  );
}

/**
 * The reason a decoration cannot go on, or null: a decoration the horse does not
 * yet wear needs a free place.
 * @param {unknown} tack - Horse.tack
 * @param {string} itemId - the decoration being equipped
 * @param {Date} now
 * @returns {string|null}
 */
export function decorationPlaceRefusal(tack, itemId, now) {
  return placeRefusalOf(tack, itemId, now)?.message ?? null;
}

/** What the equip path says when Glitter Spray is offered as a decoration. */
export const glitterSprayNotWornRefusal =
  'Glitter Spray is used on a horse, not worn. Use it from your inventory.';

/**
 * The equip path's check (Equoria-uhk47): a decoration needs a free place, and a
 * horse never wears two of one design (Q-DESK-521, "all different"). Re-equipping
 * the very record already worn by this horse is a no-op, not a repeat. Throws an
 * Error with `status` 400 and a `code` (the inventory controller's refusal shape); any other
 * category passes. Call it on the tack read under the User row lock, so a refusal
 * rolls the equip back.
 * @param {{ category: string, itemId: string, equippedToHorseId?: number|null }} item
 * @param {unknown} tack - Horse.tack
 * @param {Date} now
 * @param {number} horseId - the horse being equipped
 */
export function assertDecorationPlace(item, tack, now, horseId) {
  if (item.category !== 'decorative') {
    return;
  }
  const isRepeat =
    ordinaryDecorationIds(tack).includes(item.itemId) && item.equippedToHorseId !== horseId;
  const placeRefusal = isRepeat
    ? refusal('paradeDesignWorn')
    : placeRefusalOf(tack, item.itemId, now);
  // Glitter Spray is sprayed on a horse (Q-DESK-486), never worn as a decoration (Equoria-7344q).
  const refused =
    placeRefusal ??
    (item.itemId === glitterSprayItemId
      ? { code: 'glitterSprayNotWorn', message: glitterSprayNotWornRefusal }
      : null);
  if (refused) {
    throw Object.assign(new Error(refused.message), { status: 400, code: refused.code });
  }
}

/**
 * The reason Glitter Spray cannot be applied now, or null: not while the horse
 * still glitters, and not while four other Parade items fill every place.
 * @param {unknown} tack - Horse.tack
 * @param {Date} now
 * @returns {string|null}
 */
export function glitterSprayRefusal(tack, now) {
  return glitterSprayRefusalDetail(tack, now)?.message ?? null;
}

/**
 * `glitterSprayRefusal` with its `code`.
 * @param {unknown} tack - Horse.tack
 * @param {Date} now
 * @returns {{ code: string, message: string }|null}
 */
export function glitterSprayRefusalDetail(tack, now) {
  if (glitterSprayActiveOn(tack, gameDayIndex(now))) {
    return refusal('glitterSprayStillOn');
  }
  if (ordinaryDecorationIds(tack).length >= paradeItemPlaces) {
    return refusal('glitterSprayPlacesFull');
  }
  return null;
}

/**
 * The tack document after Glitter Spray is applied, or an Error carrying the
 * refusal. Nothing else on the tack changes.
 * @param {unknown} tack - Horse.tack
 * @param {Date} now
 * @returns {object}
 */
export function withGlitterSpray(tack, now) {
  const reason = glitterSprayRefusal(tack, now);
  if (reason) {
    throw new Error(reason);
  }
  const base = tack !== null && typeof tack === 'object' && !Array.isArray(tack) ? tack : {};
  return { ...base, glitterSpray: { sprayedAt: now.toISOString() } };
}

/**
 * competitionAwards.mjs (Equoria-oey96.4)
 *
 * Single source of truth for the post-placement PROGRESSION awards a competition
 * grants: horse XP, owner (user) XP, and a chance-gated stat gain. Extracted so
 * the overnight show executor (`executeClosedShows`) and any future competition
 * path award the same thing the same way — instead of the awards living only in
 * the now-410 legacy `enterAndRunShow` controller (the P1-3 audit gap: the live
 * cron path awarded prize money + rider XP but ZERO horse/owner progression).
 *
 * Current behavior is owned by this module, its callers, and focused tests;
 * the completed design record has been retired from active documentation.
 *
 * TWO CONSTRAINTS shape this module:
 *   1. No `prisma.$transaction` is ever opened here — `awardPlacementProgression`
 *      ALWAYS receives a client (`db`) and calls the TX-AWARE cores
 *      (`addXpToHorseCore` / `addXpToUserCore`). The executor calls it INSIDE its
 *      per-entry interactive tx; calling the public self-transacting writers there
 *      would open a nested tx on a second connection and self-deadlock on the
 *      user-row lock the outer tx already holds (P2028). This file holds no
 *      `$transaction` of its own.
 *   2. The award TABLE is the owner-ruled table (R8, 2026-10-15), frozen and pinned by a
 *      sentinel test — editing a constant away from the ruling fails CI.
 */

// Cross-module imports go through the module barrels (ESLint-enforced boundary,
// Equoria-v8l96.4). Both cores are tx-aware (accept a `db` client first arg).
import { addXpToHorseCore } from '../../horses/index.mjs';
import { addXpToUserCore } from '../../users/index.mjs';
import logger from '../../../utils/logger.mjs';
import { isKnownDiscipline } from '../rules/disciplineRules.mjs';
import { calculateStatGains, computePlacementAwards } from '../rules/competitionRewards.mjs';

export { computePlacementAwards };

/**
 * The XpEvent reason of a placing's owner XP. It names the show, so the event is the record that
 * this show gave this place its XP: the payout of a placing whose horse has since gone looks it
 * up (shows/vanishedShare.mjs), so its wording must not change. Without a `showId` it is the
 * wording used before Equoria-74dda fix 1, which events of that time still carry.
 */
export function ownerPlacementXpReason(placementNumber, horseName, discipline, showId) {
  const { ordinal } = computePlacementAwards(placementNumber);
  const reason = `${ordinal} place with horse ${horseName ?? 'Unknown'} in ${discipline}`;
  return showId ? `${reason} (show ${showId})` : reason;
}

/**
 * Perform ALL progression writes for one placed entry, on the supplied client.
 *
 * Order (matches the legacy semantics + the PRD):
 *   1. Horse XP — EVERY entrant (podium and participation) via addXpToHorseCore.
 *   2. User (owner) XP — top-3 only (userXp > 0) via addXpToUserCore.
 *   3. Stat gain — top-3 only, chance-gated; applied as an atomic +1 with no
 *      ceiling: stats are never capped (owner ruling R8, 2026-10-15).
 *      `updateHorseRewards`/`updateHorseStat` are deliberately NOT reused — they
 *      are separate un-transacted writes that also bundle earnings (the executor
 *      adds totalEarnings in its own payout leg, Equoria-xal4m).
 *
 * `db` MUST be a transaction client when atomicity with sibling writes is
 * required (the executor passes its per-entry `tx`); a root client is acceptable
 * for standalone/unit use. No `$transaction` is opened here.
 *
 * @param {object} db - prisma client or `$transaction` tx client.
 * @param {object} params
 * @param {number} params.horseId - Horse receiving XP / a possible stat gain.
 * @param {string} [params.ownerId] - Owner user id (top-3 user XP recipient).
 * @param {number} params.placementNumber - 1-based finishing position.
 * @param {string} params.discipline - Show discipline (reason strings + stat map).
 * @param {string} [params.horseName] - Horse name for the user-XP reason string.
 * @param {number} [params.showId] - Show id, named in the owner XP event (the record that this
 *   show gave this place its XP) and in the unknown-discipline log.
 * @param {boolean} [params.skipStatGain] - True for a Parade (design P-16a): no stat roll at
 *   all; horse XP, owner XP and the awards table are unchanged.
 * @param {number} [params.horsePointsMultiplier] - 2 for a theme show of the game (design P-16b,
 *   Equoria-k1p62.10, Equoria-4m2ca.6): the Horse Points of the place are doubled; owner XP never is.
 * @param {Function} [params.rng] - Injectable RNG (defaults Math.random); tests
 *   pass () => 0 (always gain) / () => 0.999 (never gain).
 * @returns {Promise<{awards:object, statGain:{stat:string,gain:number}|null, statGainApplied:boolean}>}
 *   for the caller's logging / notification payloads and the result record.
 */
export async function awardPlacementProgression(
  db,
  {
    horseId,
    ownerId,
    placementNumber,
    discipline,
    horseName,
    showId,
    rng = Math.random,
    skipStatGain = false,
    horsePointsMultiplier = 1,
  },
) {
  const placeAwards = computePlacementAwards(placementNumber);
  // `awards.horseXp` is the Horse Points this placement actually pays, after the
  // multiplier (doubled at a theme show of the game). It is what the horse receives below and
  // what recordProgressionOnResult stores as `horsePointsAwarded`, so any log or
  // notification built from it shows the paid figure. The name stays `horseXp`
  // because the awards table and its callers use it.
  const awards = { ...placeAwards, horseXp: placeAwards.horseXp * horsePointsMultiplier };

  // 1. Horse XP — all entrants.
  await addXpToHorseCore(
    db,
    horseId,
    awards.horseXp,
    `Competition: ${awards.ordinal} place in ${discipline}`,
  );

  // 2. Owner XP — top-3 only.
  if (awards.userXp > 0 && ownerId) {
    await addXpToUserCore(
      db,
      ownerId,
      awards.userXp,
      ownerPlacementXpReason(placementNumber, horseName, discipline, showId),
    );
  }

  // 3. Stat gain — top-3 only, chance-gated. calculateStatGains returns
  // { stat, gain } or null; `stat` comes from a hardcoded discipline->stats map
  // (allow-listed constants — safe to interpolate as a column key).
  // A show row whose discipline is outside the 24 (a legacy name) still settles:
  // only its random stat gain is skipped, because there is no stat to raise.
  // Throwing here would abort the entry's tx and the whole nightly run
  // (Equoria-576c0 B3 review).
  let statGain = null;
  if (awards.statGainChance > 0 && !skipStatGain) {
    if (isKnownDiscipline(discipline)) {
      statGain = calculateStatGains(awards.ordinal, discipline, rng);
    } else {
      logger.error(
        `[competitionAwards] show ${showId ?? 'unknown'}: discipline "${discipline}" is not a competition discipline; stat gain skipped for horse ${horseId}, placement and awards kept`,
      );
    }
  }
  // statGainApplied: whether the stat really rose (the update matched the horse).
  // The result record stores only a gain that happened (Equoria-q4uem.10).
  // No ceiling: stats are never capped (owner ruling R8; Equoria-576c0 B2).
  let statGainApplied = false;
  if (statGain) {
    const { count } = await db.horse.updateMany({
      where: { id: horseId },
      data: { [statGain.stat]: { increment: statGain.gain } },
    });
    statGainApplied = count === 1;
  }

  return { awards, statGain, statGainApplied };
}

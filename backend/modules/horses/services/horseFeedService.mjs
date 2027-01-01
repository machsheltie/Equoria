/**
 * Horse Feed Service (feed-system redesign 2026-04-29, Equoria-l5kf,
 * parent: Equoria-3gqg).
 *
 * Provides the daily feed action: transactional inventory decrement,
 * lastFedDate set, and stat-boost RNG roll. Single source of truth for
 * feed-action pre-conditions — the controller is a thin HTTP shim around
 * `feedHorse()`.
 *
 * Pre-conditions (all checked inside the transaction):
 *   - horse exists (404 if not)
 *   - horse belongs to caller (404, NOT 403, for CWE-639 disclosure
 *     resistance — see commit 892fc812 / requireOwnership middleware in
 *     backend/middleware/ownership.mjs:14-15). This branch is unreachable
 *     when the route is wired with requireOwnership('horse'), but
 *     defense-in-depth still warrants the check.
 *   - age < 21, or 21+ and still in foal (else returns { skipped: 'retired' },
 *     no inventory mutation). Owner ruling 2026-10-23 (Equoria-6p398.14): a
 *     mare who turns 21 in foal is fed until she foals; the foal depends on it.
 *   - equippedFeedType is set (else 400)
 *   - hungerFeedingPlan allows a feeding (else 400): below Excellent a horse is
 *     fed again and again, each feeding raising hunger one level; at Excellent
 *     once per Eastern game day (owner ruling 2026-10-23, Equoria-qwz60). Or today is
 *     one of a mare's seven days in foal and no feed has it: a time-back can put her
 *     feed clock on a day she was not fed on (Equoria-n7kna)
 *   - inventory has >= 1 unit of equipped tier (else 400 + auto-clear
 *     equippedFeedType per the feed contract's player loop)
 *
 * One herb or supplement may be given with a feeding (Equoria-t4ekc.3, Q-DESK-959 A to 963 A). It
 * is asked for only after every pre-condition above, leaves the inventory in the same write as the
 * feed, and marks the horse's day in the same guarded UPDATE, so a refusal uses up neither.
 *
 * RNG is injectable for deterministic service-level tests (Task A9).
 */

import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { feedCatalog, feedingHerbById, herbFeedingEffects } from '../../economy/index.mjs';
import { hungerFeedingPlan } from '../../../utils/horseHealth.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { retirementAgeYears } from '../../../constants/horseAgePolicy.mjs';
import { liveHorseAgeYears } from '../../../utils/horseAge.mjs';
import { updateUserSettingsPaths } from '../../../utils/userSettingsPaths.mjs';
import { gameDateKey } from '../../../utils/gameTime.mjs';
import { herbError, takeHerbFor } from './horseHerbService.mjs';
import { isPregnancyFeedingDay } from './pregnancyBonus.mjs';
import { pregnancyFeedEntry, pregnancyFeedingNow } from './pregnancyFeedDays.mjs';

// Stat boost pool. Names match Horse schema fields exactly. The retired numeric
// endurance and boldness stats are not in it (CHAT-1208-TEN-STAT, Equoria-10u77.2 and
// Equoria-10u77.4): every stat reward is limited to the ten stats.
const STATS = [
  'precision',
  'strength',
  'speed',
  'agility',
  'intelligence',
  'stamina',
  'balance',
  'flexibility',
  'obedience',
  'focus',
];

const tierById = Object.fromEntries(feedCatalog.map(t => [t.id, t]));

// Equoria-zvp4 / Equoria-lnblu: the optimistic-claim UPDATE interpolates the
// stat-boost column name as a raw identifier (`Prisma.raw`) — a parameterized
// tagged template binds VALUES, not IDENTIFIERS, so a column name cannot be a
// bound parameter. That interpolation is only safe because the name can ONLY be
// one of these hardcoded literals — `rollStatBoost()` returns
// `STATS[Math.floor(rng()*STATS.length)]`, never user input. This Set is the
// belt-and-braces assertion that the value about to be interpolated is a
// known column; an unrecognised name throws rather than reaching SQL. All
// VALUES (lastFedDate, tier id, horse id, start-of-today) are bound via ${}.
const statColumnWhitelist = new Set(STATS);

// Equoria-7uphu: "lastFedDate" is `timestamp without time zone` holding UTC wall
// time (what every typed Prisma write stores). A JS Date bound into raw SQL
// arrives as timestamptz and Postgres converts it in the SESSION time zone, so
// on a non-UTC server the claim stored local wall time and its guard compared
// against a shifted bound. Pass instants as text converted to UTC explicitly
// (the ticketEmailOutbox precedent) so the session zone never shifts them.
const utc = date => Prisma.sql`(${date.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;

// Equoria-7x9po: isRetryableTxError (Equoria-55m83) moved to the shared util
// backend/utils/retryableTransaction.mjs so every interactive-$transaction call
// site maps a transient P2028 timeout -> 503 through ONE place. Re-exported
// here for backward compatibility with existing importers
// (feedHorseRetryableTxError.test.mjs).
export { isRetryableTxError } from '../../../utils/retryableTransaction.mjs';

/**
 * `tack` with a mare's feeding noted on its day, an herb's day marked, or both: one expression, as a
 * column may be set once. Onto an object always: jsonb_set answers NULL for SQL NULL and fails on an
 * array, and either way the mark would be lost. A day to note means the record is there.
 */
function tackWith({ feedDayKey, feedEntry, herbDay }) {
  let tack = Prisma.sql`CASE WHEN jsonb_typeof("tack") = 'object' THEN "tack" ELSE '{}'::jsonb END`;
  if (feedDayKey) {
    tack = Prisma.sql`jsonb_set(${tack}, ARRAY['pregnancyFeeds', 'fed', ${feedDayKey}::text], ${JSON.stringify(feedEntry)}::jsonb, true)`;
  }
  if (herbDay) {
    tack = Prisma.sql`jsonb_set(${tack}, '{herb}', jsonb_build_object('givenOn', ${herbDay}::text), true)`;
  }
  return tack;
}

// The claim's compare-and-swap operand: the feed clock exactly as this feeding
// read it (NULL stays NULL), converted to UTC wall time like utc() above.
const asRead = date => (date ? utc(date) : null);

function getInventory(settings) {
  if (!settings || typeof settings !== 'object') {
    return [];
  }
  return Array.isArray(settings.inventory) ? settings.inventory : [];
}

/**
 * Roll for a stat boost based on the tier's statRollPct.
 *
 * Calls `rng()` twice — once for the threshold check, once for the stat
 * selection — so deterministic tests can drive both outcomes by seeding
 * the rng with a sequence of known values.
 *
 * @param {string} feedTier - Tier id (one of feedCatalog ids)
 * @param {() => number} [rng=Math.random] - 0..1 random function
 * @param {number} [extraPct=0] - points an herb adds to the chance
 * @returns {{ stat: string, amount: number } | null}
 */
export function rollStatBoost(feedTier, rng = Math.random, extraPct = 0) {
  const tier = tierById[feedTier];
  const chancePct = tier ? tier.statRollPct + extraPct : 0;
  if (chancePct === 0) {
    return null;
  }
  if (rng() * 100 >= chancePct) {
    return null;
  }
  const stat = STATS[Math.floor(rng() * STATS.length)];
  return { stat, amount: 1 };
}

/**
 * The herb a feeding was asked to give, or null when it was asked for none.
 * @throws {Error & { status: number, code: string }} for anything else, a Rosehip Treat included:
 *   it goes with no feeding, so here it would be used up for nothing.
 */
function herbAskedFor(herbItemId) {
  if (herbItemId === undefined) {
    return null;
  }
  const herb = feedingHerbById(herbItemId);
  if (!herb) {
    throw herbError(400, { code: 'unknownHerb', message: 'There is no such herb.' });
  }
  return herb;
}

/**
 * Feed a horse. Transactional. Validates pre-conditions, decrements the
 * pooled inventory by 1 unit of the equipped tier, sets lastFedDate, rolls
 * a stat boost, and (when inventory hits 0 for that tier) prunes the
 * inventory row AND clears horse.equippedFeedType.
 *
 * @param {{ userId: string, horseId: number|string, herbItemId?: unknown, rng?: () => number }} args
 *   `herbItemId` straight from the request; checked here.
 * @returns {Promise<
 *   | { skipped: 'retired', horse: object }
 *   | {
 *       horse: object,
 *       feed: { tier: string, name: string },
 *       remainingUnits: number,
 *       statBoost: { stat: string, amount: number } | null,
 *       equippedFeedClearedDueToEmpty: boolean,
 *       herb?: { itemId: string, name: string },
 *     }
 * >}
 * @throws {Error & { status: number, code?: string }} 400/404 on pre-condition failures; the
 *   herb's refusals carry a code
 */
export async function feedHorse({ userId, horseId, herbItemId, rng = Math.random }) {
  const herb = herbAskedFor(herbItemId);
  // Out-of-feed strategy: do the contract-required auto-clear INSIDE the
  // transaction so it commits atomically with the rest of the read state,
  // then return a discriminator and have the OUTER scope throw the 400.
  // Throwing inside the txn would roll back the clear; throwing outside,
  // after the txn has committed, preserves the clear. This is atomic with
  // the surrounding reads — no race window between commit and clear.
  //
  // Concurrency model (Equoria-zvp4 — optimistic concurrency):
  //   The pre-checks below (alreadyFedToday, inventory) are advisory — they
  //   produce friendly 400s on the COMMON path. They do NOT close the
  //   lost-update race on their own, because under READ COMMITTED two
  //   concurrent feeds of the same horse can both read the stale
  //   lastFedDate and both pass `alreadyFedToday()`. The race is actually
  //   closed by the ATOMIC GUARDED UPDATE further down: a single
  //   `UPDATE "horses" … WHERE lastFedDate-is-not-today` whose affected-row
  //   count must be exactly 1. The first feed to commit flips lastFedDate to
  //   today; the loser's WHERE clause then matches 0 rows, so it neither
  //   sets lastFedDate AGAIN, nor applies a second stat boost, nor bumps the
  //   pregnancy counter twice — and crucially the inventory decrement is
  //   gated on that count===1, so it cannot double-decrement.
  //
  //   This replaces the removed SELECT…FOR-UPDATE lock (Equoria-5g5k) that
  //   caused Prisma transaction timeouts under test-pool pressure: the
  //   optimistic UPDATE decides the race. Since Equoria-t4ekc.3 the horse's row
  //   is held a little before that UPDATE, only so the time is read after the
  //   wait. It is the lock the UPDATE takes, in the same User -> Horse order,
  //   and the race is still decided by the UPDATE.
  const result = await withRetryableTxMapping(
    prisma.$transaction(async tx => {
      // Equoria-lmer7 lock order (User -> Horse): a guarded no-op update takes the owner's User row lock
      // BEFORE the fed-today claim locks the horse. Equip, crafting and the
      // shops lock User first; claiming the horse first let a feed and an
      // equip on one horse each hold one row and deadlock (40P01). The reads
      // below therefore also see every User-first writer's committed state.
      const serialized = await tx.user.updateMany({
        where: { id: userId },
        data: { money: { increment: 0 } },
      });
      if (serialized.count !== 1) {
        const e = new Error('Horse not found');
        e.status = 404;
        throw e;
      }
      const horse = await tx.horse.findUnique({ where: { id: Number(horseId) } });
      if (!horse) {
        const e = new Error('Horse not found');
        e.status = 404;
        throw e;
      }
      // CWE-639 disclosure resistance: cross-user access returns 404 (not 403)
      // so authenticated attackers cannot enumerate horse IDs. Mirrors the
      // pattern from requireOwnership middleware (backend/middleware/ownership.mjs).
      // Defense-in-depth — the route already wires requireOwnership('horse').
      if (horse.userId !== userId) {
        const e = new Error('Horse not found');
        e.status = 404;
        throw e;
      }
      // The claim below would wait for the horse after the time was read, and a feeding that waited
      // past midnight would be written down under yesterday (Equoria-t4ekc.3). So wait for it here,
      // with the lock the claim takes anyway, and read the time once, after both locks. The horse
      // read above stays the claim's operand: a feed clock that moved during the wait is refused there.
      // Whether today counts for her foal is asked of the held row: Time Back can move the pregnancy
      // and leave the feed clock (Equoria-t7nit).
      const [held] = await tx.$queryRaw`
        SELECT "inFoalSinceDate", "tack" FROM "horses" WHERE "id" = ${horse.id} FOR NO KEY UPDATE`;
      const feedNow = new Date();
      // Equoria-66qkj: the live age (a pending 21st birthday already counts).
      const retired = liveHorseAgeYears(horse, feedNow) >= retirementAgeYears;
      if (retired && horse.inFoalSinceDate === null) {
        return { kind: 'retired', horse };
      }
      if (!horse.equippedFeedType) {
        const e = new Error(
          'No feed currently selected. Please purchase feed from the feed store and equip it to your horse.',
        );
        e.status = 400;
        throw e;
      }
      // Equoria-n7kna: whether this is the day's first feed for her foal. The held row says it, by
      // the days her feeds lie on once a time-back has moved her pregnancy.
      const forFoal = await pregnancyFeedingNow(tx, { ...horse, ...held }, feedNow);
      const countsForFoal =
        forFoal.firstToday && isPregnancyFeedingDay(held?.inFoalSinceDate, feedNow);
      if (!hungerFeedingPlan(horse, feedNow).canFeed && !countsForFoal) {
        const e = new Error('Already fed today. Try again tomorrow.');
        e.status = 400;
        throw e;
      }

      const tier = tierById[horse.equippedFeedType];
      if (!tier) {
        const e = new Error(`Unknown feed tier: ${horse.equippedFeedType}`);
        e.status = 400;
        throw e;
      }

      const dbUser = await tx.user.findUnique({
        where: { id: userId },
        select: { settings: true },
      });
      const settings =
        dbUser?.settings && typeof dbUser.settings === 'object' ? dbUser.settings : {};
      // `inventoryAsRead` is the compare-and-swap precondition for the write
      // below (Equoria-bvddn.13); `inventory` is the copy this feed mutates.
      const inventoryAsRead = getInventory(settings);
      const inventory = inventoryAsRead.map(i => ({ ...i }));
      const idx = inventory.findIndex(i => i.id === `feed-${tier.id}`);

      if (idx < 0 || !Number.isFinite(inventory[idx].quantity) || inventory[idx].quantity < 1) {
        // Auto-clear equippedFeedType atomically with the rest of the txn
        // so the clear isn't visible only after a second round-trip. Then
        // signal the out-of-feed case so the outer scope can throw the 400.
        await tx.horse.update({
          where: { id: horse.id },
          data: { equippedFeedType: null },
        });
        return { kind: 'outOfFeed', tier };
      }

      inventory[idx].quantity -= 1;
      const equippedFeedClearedDueToEmpty = inventory[idx].quantity <= 0;
      const remainingUnits = equippedFeedClearedDueToEmpty ? 0 : inventory[idx].quantity;
      if (equippedFeedClearedDueToEmpty) {
        inventory.splice(idx, 1);
      }
      // The herb second: removing the feed's record moves every record after it.
      const inventoryLeft = herb
        ? takeHerbFor(inventory, herb, horse, feedNow, forFoal.firstToday)
        : inventory;
      const effects = herbFeedingEffects(herb, tier.id);
      const { hungerSince } = hungerFeedingPlan(horse, feedNow, effects.hungerLevels);

      const statBoost = rollStatBoost(tier.id, rng, effects.statChancePoints);

      // ── ATOMIC OPTIMISTIC CLAIM (Equoria-zvp4) ──────────────────────────
      // A single guarded UPDATE on the horse row is the linearisation point
      // for "I am today's feed". Everything that must happen exactly once per
      // feed-day rides on this ONE statement so none of it can be lost to a
      // concurrent feed:
      //   - lastFedDate := now, hungerSince := the hunger clock (the claim itself)
      //   - <stat> := <stat> + 1        (stat boost, when rolled)
      //   - lastFedTier := tier         (the day's first feed only)
      //   - equippedFeedType := NULL    (when inventory hit 0)
      //   - pregnancyFeedingsByTier[tier] += 1  (on her seven days in foal — JSONB increment)
      //   - tack.herb := today          (when an herb is given)
      //   - tack.pregnancyFeeds.fed[today] := this feeding (a mare in foal, once a day)
      //
      // The WHERE clause is a compare-and-swap on the feed clock exactly as this
      // feeding read it (lastFedDate and hungerSince): whether a feeding is
      // allowed (hungerFeedingPlan, or an open day of hers in foal) was decided
      // from that read, so it only applies while the row still holds it. Postgres
      // evaluates the WHERE against the COMMITTED row at statement time, so the
      // loser of a race sees the winner's new clock and matches 0 rows.
      //
      // affected === 1 → we won; proceed to decrement inventory.
      // affected === 0 → a concurrent feed already won. We must NOT
      //   double-decrement inventory, NOT re-apply a boost, NOT bump the
      //   counter — reject with the same "already fed today" 400 the
      //   advisory pre-check uses. (Fail-closed: a conflict rejects, it never
      //   silently double-applies.)

      // Equoria-lnblu: migrated off `tx.$executeRawUnsafe` (allowlisted unsafe
      // raw SQL) to the parameterized `tx.$executeRaw(Prisma.sql\`…\`)` form.
      // Every VALUE is bound via ${} (Prisma binds, never string-splices); the
      // ONLY raw interpolation is the stat-column identifier, which cannot be a
      // bound parameter and is provably one of the ten STATS (whitelist-checked
      // below). The pregnancy JSONB bump uses jsonb_set on a COALESCE'd base so a
      // NULL/absent counter starts at 0 then becomes 1.
      const setFragments = [
        Prisma.sql`"lastFedDate" = ${utc(feedNow)}`,
        Prisma.sql`"hungerSince" = ${utc(hungerSince)}`,
      ];

      if (equippedFeedClearedDueToEmpty) {
        setFragments.push(Prisma.sql`"equippedFeedType" = NULL`);
      }

      if (statBoost) {
        if (!statColumnWhitelist.has(statBoost.stat)) {
          // Unreachable in practice (rollStatBoost only returns STATS members),
          // but fail-closed rather than interpolate an unvetted identifier.
          const e = new Error(`Refusing to apply boost to unknown stat column: ${statBoost.stat}`);
          e.status = 500;
          throw e;
        }
        // Safe identifier interpolation: statBoost.stat is provably one of the ten
        // STATS. Column identifiers cannot be bound parameters, so Prisma.raw is
        // the documented mechanism for trusted (non-user-input) identifiers.
        const statCol = Prisma.raw(`"${statBoost.stat}"`);
        setFragments.push(Prisma.sql`${statCol} = ${statCol} + 1`);
      }

      if (!forFoal.fedToday) {
        // Equoria-kwdrn: a mare bred later today counts this feed (breedingDayFeedingsTx). A feed
        // clock a time-back moved onto today is no feed of today (Equoria-n7kna).
        setFragments.push(Prisma.sql`"lastFedTier" = ${tier.id}`);
      }

      if (countsForFoal) {
        // pregnancyFeedingsByTier[tier.id] += 1 at most once per Eastern game day
        // (Equoria-6euf8 / BF-13): same-day catch-up feeds restore hunger but must
        // not double-count gestation days toward the all-7-days stat boost.
        // tier.id is a feedCatalog id (basic/performance/…); bound as a param.
        const counted = Prisma.sql`jsonb_set(COALESCE("pregnancyFeedingsByTier", '{}'::jsonb), ARRAY[${tier.id}], to_jsonb(COALESCE(("pregnancyFeedingsByTier" ->> ${tier.id})::int, 0) + 1), true)`;
        // The herb's points go beside the counts, in the one expression a column may be set by.
        setFragments.push(
          effects.pregnancyPoints > 0
            ? Prisma.sql`"pregnancyFeedingsByTier" = jsonb_set(${counted}, '{herbPoints}', to_jsonb(COALESCE(("pregnancyFeedingsByTier" ->> 'herbPoints')::int, 0) + ${effects.pregnancyPoints}::int), true)`
            : Prisma.sql`"pregnancyFeedingsByTier" = ${counted}`,
        );
      }

      const alsoUnchanged = [];
      const today = gameDateKey(feedNow);
      if (herb || forFoal.dayKey) {
        const tack = tackWith({
          feedDayKey: forFoal.dayKey,
          feedEntry: pregnancyFeedEntry({
            tier: tier.id,
            herbPoints: effects.pregnancyPoints,
            at: feedNow,
          }),
          herbDay: herb ? today : null,
        });
        setFragments.push(Prisma.sql`"tack" = ${tack}`);
      }
      if (herb) {
        alsoUnchanged.push(
          Prisma.sql`AND "tack" #>> '{herb,givenOn}' IS DISTINCT FROM ${today}::text`,
        );
      }
      if (effects.pregnancyPoints > 0) {
        // Foaling locks the mare and not her owner, so it can land after the read above. The
        // points would then go to a mare no longer in foal, and the herb would be lost.
        alsoUnchanged.push(
          Prisma.sql`AND "inFoalSinceDate" IS NOT DISTINCT FROM ${asRead(horse.inFoalSinceDate)}`,
        );
      }

      const affected = await tx.$executeRaw(Prisma.sql`
      UPDATE "horses" SET ${Prisma.join(setFragments, ', ')}
      WHERE "id" = ${horse.id}
      AND "lastFedDate" IS NOT DISTINCT FROM ${asRead(horse.lastFedDate)}
      AND "hungerSince" IS NOT DISTINCT FROM ${asRead(horse.hungerSince)}
      ${alsoUnchanged.length > 0 ? Prisma.join(alsoUnchanged, ' ') : Prisma.empty}`);

      if (affected === 0 && herb) {
        throw herbError(409, {
          code: 'horseChanged',
          message: `${horse.name} just changed. Please try again.`,
        });
      }
      if (affected === 0) {
        // A concurrent feed already claimed today. Reject — do NOT decrement
        // inventory or apply any side-effect. Mirrors the advisory pre-check's
        // message/status so the loser sees the same 400 as a sequential repeat.
        const e = new Error('Already fed today. Try again tomorrow.');
        e.status = 400;
        throw e;
      }

      // We won the claim: now (and only now) decrement the inventory. Because
      // the horse-row claim already committed-or-conflicted atomically, this
      // user-settings write can never run for a losing feed.
      // Finding 1 (Equoria-6p398.1): write ONLY the `inventory` path so the
      // weekly bank-claim marker, materials and onboarding state are never
      // replayed from this transaction's earlier settings snapshot.
      // Equoria-bvddn.13: the new array is computed from the plain (unlocked)
      // read above, so a feed purchase or another horse's feed that committed
      // since then would be erased by writing it back. The `expect`
      // compare-and-swap (same idiom as equip and crafting) makes that write
      // affect 0 rows instead; the 409 rolls back this whole transaction,
      // including the horse claim, so the player can simply feed again.
      const affectedSettings = await updateUserSettingsPaths(tx, userId, {
        set: { inventory: inventoryLeft },
        expect: { inventory: { equals: inventoryAsRead, whenMissing: [] } },
      });
      if (affectedSettings !== 1) {
        const e = new Error('Your feed inventory changed while feeding. Please try again.');
        e.status = 409;
        throw e;
      }

      // Re-read the horse to return the post-update state (stat boost + counter
      // applied) in the spec shape. Within the same txn this reflects our write.
      const updatedHorse = await tx.horse.findUnique({ where: { id: horse.id } });

      return {
        kind: 'fed',
        horse: updatedHorse,
        feed: { tier: tier.id, name: tier.name },
        remainingUnits,
        statBoost,
        equippedFeedClearedDueToEmpty,
        ...(herb ? { herb: { itemId: herb.itemId, name: herb.name } } : {}),
      };
    }),
    // Equoria-55m83/7x9po: a transient Prisma transaction-timeout (P2028 —
    // maxWait pool-acquire OR interactive-timeout exceeded) is RETRYABLE; the
    // shared helper maps it to a 503 ("busy, retry shortly") instead of a 500
    // that wrongly signals a permanent fault. Genuine faults (the 404/400 thrown
    // inside the txn, other Prisma codes, logic errors) are NOT retryable and
    // rethrow UNCHANGED so they keep surfacing as their own status / 500 —
    // masking a real bug behind a 503 is the failure mode this guard must never
    // introduce (CLAUDE.md §3, OPTIMAL_FIX_DISCIPLINE.md §2).
    { message: 'Feeding is busy right now, please retry in a moment.' },
  );

  // Out-of-feed: auto-clear already happened inside the txn. Throw the 400
  // here so the txn's clear stays committed (a throw inside the txn would
  // have rolled it back).
  if (result.kind === 'outOfFeed') {
    const e = new Error(`Out of ${result.tier.name}. Purchase more from the feed shop.`);
    e.status = 400;
    throw e;
  }

  if (result.kind === 'retired') {
    return { skipped: 'retired', horse: result.horse };
  }

  // result.kind === 'fed' — strip the discriminator and return the spec shape
  const { kind: _kind, ...fedResult } = result;
  return fedResult;
}

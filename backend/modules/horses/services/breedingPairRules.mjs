/**
 * Breeding-pair eligibility rules and the pregnancy-claim data, shared by every
 * path that starts a pregnancy (Equoria-q4uem.9).
 *
 * Extracted verbatim from horseFoalingController.createFoal so the own-pair
 * route (POST /horses/foals) and the stud-booking routes apply ONE set of rules
 * with ONE set of messages. The guarded claims stay inline in each caller's
 * transaction, where the lock-order sentinel can see them; nothing here writes.
 *
 * Rules (unchanged; owner rulings cited where they exist):
 *   - both horses Fair or better: neither in Bad displayed health (Equoria-2e7e;
 *     owner ruling 2026-10-23, Equoria-u0jop — was 'critical' only)
 *   - sire and dam are different horses, exactly 'Stallion' and 'Mare'
 *     (Equoria-mhdul)
 *   - both between minBreedingAgeYears (3) and maxBreedingAgeYears (20)
 *     game-years old, inclusive; a retired horse (21+) cannot breed (owner
 *     ruling, Stacey 2026-10-23, Equoria-e7tgc.4)
 *   - the DAM is off cooldown: damBreedingCooldownDays (7 real days) after
 *     foaling (`lastBredDate`, stamped atomically in `foalingService.mjs` when
 *     the foal is born — owner ruling 2026-12-04, BF-06 / Equoria-kvire).
 *     Mares only; stallions have no cooldown or limit (owner rulings 2026-07-02,
 *     2026-10-02, S2 2026-10-15, S-Q1 2026-10-16).
 *   - sire and dam are the SAME breed, and the foal is always born that breed
 *     (owner ruling, Stacey 2026-10-20, Equoria-5nwwf). Nobody chooses a foal's
 *     breed; there are no grade horses and no crossbreeds.
 *   - the foal's breed exists and has a breed profile (Equoria-6w3ur)
 *   - the dam is not already in foal (advisory; the guarded claim is the race
 *     guard — Equoria-9gsxg)
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { getBreedProfile } from '../data/breedProfileLoader.mjs';
import { maxActiveAgeYears, minActiveAgeYears } from '../../../constants/horseAgePolicy.mjs';
import { badHealthMessage, hasBadHealth } from '../../../utils/horseHealth.mjs';
import { getHorseAgeDays, getHorseAgeYears, liveHorseSex } from '../../../utils/horseAge.mjs';
import { calendarDateDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { listedStudStatuses } from '../../../constants/schema.mjs';
import { isPlainObject } from '../../../utils/copyOnWriteRewrite.mjs';
import { newPregnancyFeeds, realFeedToday } from './pregnancyFeedDays.mjs';
import { horseSexFilterValues } from '../../../../packages/database/horseSexCanonical.mjs';

/** Minimum breeding age in game-years (PRD-08 s2.5). 3 game-years = 21 real days. */
export const minBreedingAgeYears = minActiveAgeYears;

/**
 * Maximum breeding age in game-years, inclusive (owner ruling, Stacey
 * 2026-10-23, Equoria-e7tgc.4): mares and stallions breed only at 3-20; at 21
 * a horse is retired and cannot breed. The same last year as the active-age
 * window in constants/horseAgePolicy.mjs.
 */
export const maxBreedingAgeYears = maxActiveAgeYears;

/**
 * Dam cooldown in real days after FOALING (owner ruling 2026-12-04, BF-06 /
 * Equoria-kvire; 7-day duration confirmed 2026-07-02 & S-Q1 2026-10-16):
 * 1 game year = 7 real days, DAM only, stallions unrestricted.
 *
 * Anchor is lastBredDate, stamped atomically when the foal is born in
 * foalingService.createFoalFromPregnancy (NOT at conception, which overlapped
 * 7-day gestation and left 0 days of post-foaling rest).
 * Semantics: a mare who foals any time on day D is breedable from 00:00 Eastern
 * on D+7 (mirrors the Equoria-vdw5 date-only, Eastern game clock convention).
 */
export const damBreedingCooldownDays = 7;

function refuse(status, message, kind) {
  return { ok: false, status, message, kind };
}

/*
 * Which side of a pair a horse can be is its sex GROUP: a filly is a young mare, a
 * colt a young stallion (owner ruling 2026-08-19). Whether it is old enough is the
 * age window's question, read from the birth date, so a horse is never refused on
 * its 3rd birthday because the nightly pass has not stored Mare or Stallion yet
 * (Equoria-wa1ze).
 */
const femaleSexes = new Set(horseSexFilterValues('Mare'));
const maleSexes = new Set(horseSexFilterValues('Stallion'));

/** A stallion or a colt; the age window says whether he may breed. */
export function isMaleHorse(horse) {
  return maleSexes.has(horse?.sex);
}

/** 'tooYoung', 'retired' or null: the breeding age window, the same for both sexes. */
export function breedingAgeState(horse, now = new Date()) {
  const ageYears = getHorseAgeYears(horse.dateOfBirth, now);
  if (ageYears < minBreedingAgeYears) {
    return 'tooYoung';
  }
  return ageYears > maxBreedingAgeYears ? 'retired' : null;
}

/*
 * Each horse's own half of the rules (Equoria-7ho8q.3, Equoria-1sx3d.3).
 * validateBreedingPair applies each in its place among the pair's checks;
 * mareBreedingRefusal and stallionBreedingRefusal apply one side's all.
 * Each returns a refusal, or null when the horse passes.
 */

function mareHealthRefusal(dam, now) {
  return hasBadHealth(dam, now) ? refuse(400, badHealthMessage(dam.name, 'breed'), 'mare') : null;
}

export function mareSexRefusal(dam, now) {
  return femaleSexes.has(dam.sex)
    ? null
    : refuse(400, `Dam must be a Mare (${dam.name} is ${liveHorseSex(dam, now)})`, 'mare');
}

export function mareAgeRefusal(dam, now) {
  const ageState = breedingAgeState(dam, now);
  const damAgeYears = getHorseAgeYears(dam.dateOfBirth, now);
  if (ageState === 'tooYoung') {
    return refuse(
      400,
      `${dam.name} is too young to breed (${damAgeYears} game-year(s); minimum is ${minBreedingAgeYears})`,
      'mare',
    );
  }
  if (ageState === 'retired') {
    return refuse(
      400,
      `${dam.name} is retired and can no longer breed (${damAgeYears} game-years; horses breed until ${maxBreedingAgeYears})`,
      'mare',
    );
  }
  return null;
}

function mareInFoalRefusal(dam) {
  // Already in foal (advisory 400 on the common path; the race is closed by the
  // caller's guarded claim WHERE inFoalSinceDate IS NULL). Checked before
  // post-foaling cooldown and breed so a pregnant mare always reports "already
  // in foal" (matching frontend studBreeding.ts).
  return dam.inFoalSinceDate ? refuse(400, `${dam.name} is already in foal.`, 'mare') : null;
}

function mareRestingRefusal(dam, now) {
  // Post-foaling cooldown (1 game year = 7 real days after foaling; owner ruling
  // 2026-12-04 BF-06 / Equoria-kvire). Stallions are unrestricted. Null-check
  // FIRST — getHorseAgeDays(null) returns 0 which would be <
  // damBreedingCooldownDays and block every first breeding (trap).
  if (dam.lastBredDate) {
    const daysSinceLastBred = getHorseAgeDays(dam.lastBredDate, now);
    if (daysSinceLastBred < damBreedingCooldownDays) {
      const daysRemaining = damBreedingCooldownDays - daysSinceLastBred;
      return refuse(
        400,
        `${dam.name} is on breeding cooldown for ${daysRemaining} more day(s) (one breeding per game year)`,
        'mare',
      );
    }
  }
  return null;
}

const hasBreedOnRecord = horse => Number.isInteger(horse.breedId) && horse.breedId > 0;

function mareBreedOnRecordRefusal(dam) {
  if (hasBreedOnRecord(dam)) {
    return null;
  }
  // COPY EDITORS — this message is REACHABLE and its wording is load-bearing
  // (Equoria-m9lz1 fix round 3, finding 5): it says only what is true — the
  // missing fact is on the mare's record — and promises no control the
  // breeding surface does not have.
  return refuse(
    400,
    `${dam.name} has no breed on record, so there is no telling what her foal would be. Her breed needs to be on her record before she can be bred.`,
    'mare',
  );
}

/** The foal's breed exists and foaling can build it, or the refusal saying why not. */
function foalBreedRefusal(breedId, breedName) {
  if (!breedName) {
    return refuse(400, `No breed found for id ${breedId}`, 'pair');
  }

  // The breed's NAME must have a usable profile: foaling calls the same loader
  // and throws on a missing profile. `getBreedProfile` throws rather than
  // returning null, so this asks "would foaling succeed?" with the very
  // function foaling will call.
  try {
    getBreedProfile(breedName);
  } catch (profileError) {
    // Only the loader's load-failure arms (breedProfileLoader.mjs) attach
    // `{ cause: JSON_LOAD_ERROR }`; genuine absence throws without a cause. A
    // broken profile SOURCE is a server outage (500), never the mare's fault.
    if (profileError.cause) {
      logger.error(
        `[breedingPairRules] Breed profile source unavailable while checking breed ${breedId} ("${breedName}") — ${profileError.message}`,
      );
      return refuse(
        500,
        'Breed data is unavailable right now, so breeding cannot start. Try again later.',
        'server',
      );
    }

    logger.error(
      `[breedingPairRules] Rejected: breed ${breedId} ("${breedName}") has no usable breed profile — ${profileError.message}`,
    );
    return refuse(
      400,
      `${breedName} has no breed profile on file, so a foal of that breed cannot be born yet.`,
      'pair',
    );
  }
  return null;
}

/**
 * Every check a mare must pass whichever stallion she goes to, for a read that
 * lists breedable mares with no sire in hand (Equoria-7ho8q.3). A pending stud
 * request (S-Q4) is not a pair rule and is the caller's to check, as it is on
 * every breeding path. Reads nothing.
 *
 * @param {object} dam - the horse row with `breed: { name }` loaded
 * @param {Date} [now]
 * @returns {null | { ok: false, status: 400 | 500, message: string, kind: 'mare' | 'pair' | 'server' }}
 */
export function mareBreedingRefusal(dam, now = new Date()) {
  return (
    mareHealthRefusal(dam, now) ??
    mareSexRefusal(dam, now) ??
    mareAgeRefusal(dam, now) ??
    mareInFoalRefusal(dam) ??
    mareRestingRefusal(dam, now) ??
    mareBreedOnRecordRefusal(dam) ??
    foalBreedRefusal(dam.breedId, dam.breed?.name)
  );
}

function sireHealthRefusal(sire, now) {
  return hasBadHealth(sire, now) ? refuse(400, badHealthMessage(sire.name, 'breed'), 'sire') : null;
}

export function sireSexRefusal(sire, now) {
  return isMaleHorse(sire)
    ? null
    : refuse(400, `Sire must be a Stallion (${sire.name} is ${liveHorseSex(sire, now)})`, 'sire');
}

export function sireAgeRefusal(sire, now) {
  const ageState = breedingAgeState(sire, now);
  const sireAgeYears = getHorseAgeYears(sire.dateOfBirth, now);
  if (ageState === 'tooYoung') {
    return refuse(
      400,
      `${sire.name} is too young to breed (${sireAgeYears} game-year(s); minimum is ${minBreedingAgeYears})`,
      'sire',
    );
  }
  if (ageState === 'retired') {
    return refuse(
      400,
      `${sire.name} is retired and can no longer breed (${sireAgeYears} game-years; horses breed until ${maxBreedingAgeYears})`,
      'sire',
    );
  }
  return null;
}

/**
 * Every check a stallion must pass whichever mare comes to him: the sire's half
 * of validateBreedingPair, plus a breed a foal can be born as (the pair rule
 * refuses a sire whose breed is not the mare's, and hers must be one).
 */
function stallionBreedingRefusal(sire, now) {
  return (
    sireHealthRefusal(sire, now) ??
    sireSexRefusal(sire, now) ??
    sireAgeRefusal(sire, now) ??
    (hasBreedOnRecord(sire)
      ? foalBreedRefusal(sire.breedId, sire.breed?.name)
      : refuse(400, `${sire.name} has no breed on record`, 'sire'))
  );
}

/**
 * Check a sire/dam pair against every breeding rule, in the order createFoal
 * always applied them. Reads only (the breed row).
 *
 * @param {{ sire: object, dam: object, client?: object }} params
 *   `client` may be a transaction client so the breed read joins the caller's tx.
 * @returns {Promise<{ ok: true }
 *   | { ok: false, status: 400 | 500, message: string, kind: 'sire' | 'mare' | 'pair' | 'server' }>}
 */
export async function validateBreedingPair({ sire, dam, client = prisma }) {
  const now = new Date();
  // Health gate (Equoria-2e7e, Equoria-u0jop): both horses Fair or better.
  const sireUnwell = sireHealthRefusal(sire, now);
  if (sireUnwell) {
    logger.info(`[breedingPairRules] Rejected: sire ${sire.id} is in Bad health`);
    return sireUnwell;
  }
  const healthRefusal = mareHealthRefusal(dam, now);
  if (healthRefusal) {
    logger.info(`[breedingPairRules] Rejected: dam ${dam.id} is in Bad health`);
    return healthRefusal;
  }

  // Guard 1: self-cross (CONTRIBUTING.md s4 pattern)
  if (Number(sire.id) === Number(dam.id)) {
    return refuse(400, 'Sire and dam cannot be the same horse', 'pair');
  }

  // Guard 2: sex validation
  const sexRefusal = sireSexRefusal(sire, now) ?? mareSexRefusal(dam, now);
  if (sexRefusal) {
    return sexRefusal;
  }

  // Guard 3: breeding age window, 3-20 game-years inclusive (3 game-years = 21
  // real days; owner ruling 2026-10-23 closes the top at 20 for both sexes).
  // Uses horseAge.mjs date-only, Eastern game clock arithmetic (Equoria-vdw5) — never inline math.
  // Guard 4: the mare's age, then already in foal, then resting after a foal.
  const ageOrRestRefusal =
    sireAgeRefusal(sire, now) ??
    mareAgeRefusal(dam, now) ??
    mareInFoalRefusal(dam) ??
    mareRestingRefusal(dam, now);
  if (ageOrRestRefusal) {
    return ageOrRestRefusal;
  }

  // ── SAME BREED, AND THE FOAL'S BREED (Equoria-5nwwf; Equoria-6w3ur) ──────
  // Owner ruling (Stacey, 2026-10-20): sire and dam must be the same breed and
  // the foal is born that breed. There is no caller-chosen breed and no
  // authorised-crossbreed exception. Because Gaited is inherited only through
  // the breed, this rule also keeps Gaited inside its breed.
  //
  // The foal's breed must also be one foaling can build: a null, unknown or
  // profile-less breed would make the foaling job throw SEVEN DAYS LATER and
  // retry forever (a permanently stuck pregnancy), so it is refused here,
  // BEFORE any claim stamps the cooldown.
  const noBreedRefusal = mareBreedOnRecordRefusal(dam);
  if (noBreedRefusal) {
    logger.info(`[breedingPairRules] Rejected: dam ${dam.id} has no breed on record`);
    return noBreedRefusal;
  }

  const foalBreedId = dam.breedId;
  if (sire.breedId !== foalBreedId) {
    logger.info(
      `[breedingPairRules] Rejected: sire ${sire.id} (breed ${sire.breedId ?? 'none'}) and dam ${dam.id} (breed ${foalBreedId}) are different breeds`,
    );
    return refuse(
      400,
      `${dam.name} and ${sire.name} are not the same breed. A mare and stallion must be the same breed to breed.`,
      'pair',
    );
  }

  const breedRecord = await client.breed.findUnique({
    where: { id: foalBreedId },
    select: { name: true },
  });
  return foalBreedRefusal(foalBreedId, breedRecord?.name) ?? { ok: true };
}

/**
 * Hold both horses of a pair, lowest id first (the repository lock ruling), and answer the time
 * the breeding happens. Call it after the players' User rows and before the claims; every date
 * the breeding saves and every day it checks from here on uses this one time, so a breeding that
 * waited past Eastern midnight begins on the new day, with all seven feeding days left
 * (Equoria-a7fvr). It takes the lock the claims take anyway.
 *
 * @param {object} tx - the caller's interactive transaction client, holding the players' rows
 * @param {{ sireId: number, damId: number }} pair
 * @returns {Promise<Date>}
 */
export async function holdBreedingPairTx(tx, { sireId, damId }) {
  await tx.$queryRaw`
    SELECT "id" FROM "horses" WHERE "id" IN (${sireId}, ${damId})
    ORDER BY "id" FOR NO KEY UPDATE`;
  return new Date();
}

/**
 * The health and breeding ages of a pair, asked again by a transaction that holds both rows
 * (Equoria-wa1ze). Staff can change a horse's age between validateBreedingPair and the claim,
 * and either can change with the day while the claim waits (Equoria-a7fvr); this fresh statement
 * reads what the locked rows really have, and nobody can change them before the caller commits.
 * The caller throws on a refusal, so its claim rolls back.
 *
 * @param {object} tx - the caller's interactive transaction client, holding both rows
 * @param {{ sireId: number, damId: number, now: Date }} pair - now: from holdBreedingPairTx
 * @returns {Promise<null | { ok: false, status: 400, message: string, kind: 'sire' | 'mare' }>}
 */
export async function heldPairRefusal(tx, { sireId, damId, now }) {
  const held = await tx.horse.findMany({
    where: { id: { in: [sireId, damId] } },
    select: {
      id: true,
      name: true,
      age: true,
      dateOfBirth: true,
      healthStatus: true,
      lastVettedDate: true,
      lastFedDate: true,
      hungerSince: true,
      inFoalSinceDate: true,
    },
  });
  const sire = held.find(horse => horse.id === sireId);
  const dam = held.find(horse => horse.id === damId);
  return (
    sireHealthRefusal(sire, now) ??
    mareHealthRefusal(dam, now) ??
    sireAgeRefusal(sire, now) ??
    mareAgeRefusal(dam, now)
  );
}

/**
 * The column values the guarded pregnancy claim writes on the dam. Everything
 * that must happen exactly once per pregnancy rides on that ONE statement:
 * the claim itself, the sire, the per-tier feed counters and the record of her feeding
 * days on her tack (both from breedingDayFeedingsTx), and the pending foal name. `lastBredDate`
 * (the 7-day mare cooldown anchor) is NOT stamped at conception — it is stamped
 * atomically at foaling in `foalingService.createFoalFromPregnancy` (owner
 * ruling 2026-12-04, BF-06 / Equoria-kvire). The foal's breed is NOT stored: it
 * is always the parents' breed, read at foaling (Equoria-5nwwf).
 *
 * @param {{ sireId: number, name?: string | null, now: Date,
 *   feedings: { pregnancyFeedingsByTier: Record<string, number>, tack: object } }} params
 */
export function pregnancyClaimData({ sireId, name, now, feedings }) {
  return {
    inFoalSinceDate: now,
    pregnancySireId: sireId,
    ...feedings,
    pendingFoalName: name ?? null,
  };
}

/**
 * The feed the mare already had on her breeding day, as the count her pregnancy starts with
 * (Equoria-kwdrn, BF-13-FINAL: all 7 days fed earns the birth stat boost). The breeding day is
 * one of the 7 and she is fed once a day, so without this a mare fed in the
 * morning and bred that afternoon could reach only 6.
 *
 * Call it between holdBreedingPairTx and the pregnancy claim, which writes the count: her row
 * is held, so no feed can land between this read and the commit. The claim must stay the only
 * update of her row: from a second one on PostgreSQL checks all her foreign keys again and so
 * takes her owner's and her breeder's accounts after the horses, a deadlock with the undo of a
 * time-back (Equoria-dtzxr). A mare with no recorded tier (one who arrived fed) starts empty.
 *
 * `now` is read once her row is held (holdBreedingPairTx), so a feed that landed
 * first is never dated a later day than it. "On or after" the breeding day, not
 * "on" it, stays as the safe side should one ever be: that day is in the
 * pregnancy too, and she cannot be fed on it again. Only a real feed counts: a time-back can move
 * yesterday's feed clock onto today, and she may still be fed today (realFeedToday).
 *
 * Her tack is written whole with the new record of her feeding days on it (Equoria-n7kna), so the
 * caller must also hold her owner's User row: an equip writes the whole tack back under that row
 * alone. Every breeding path takes it before the horses.
 *
 * @param {object} tx - the caller's interactive transaction client, holding the mare's row and her
 *   owner's account
 * @param {number} damId
 * @param {Date} now - the instant the claim writes as inFoalSinceDate
 * @returns {Promise<{ pregnancyFeedingsByTier: Record<string, number>, tack: object }>} for
 *   pregnancyClaimData
 */
export async function breedingDayFeedingsTx(tx, damId, now) {
  const dam = await tx.horse.findUnique({
    where: { id: damId },
    select: { id: true, lastFedDate: true, lastFedTier: true, tack: true },
  });
  const fedAt = dam?.lastFedTier ? await realFeedToday(tx, dam, now) : null;
  const feed = fedAt ? { tier: dam.lastFedTier, at: fedAt } : null;
  return {
    pregnancyFeedingsByTier: feed ? { [feed.tier]: 1 } : {},
    tack: {
      ...(isPlainObject(dam?.tack) ? dam.tack : {}),
      pregnancyFeeds: newPregnancyFeeds(now, feed),
    },
  };
}

/** Owner ruling S-Q4 (Stacey, 2026-10-16): the 409 every other breeding path answers. */
export function pendingRequestMessage(damName) {
  return `${damName} has a pending stud request. Cancel it before breeding her elsewhere.`;
}

/**
 * When a MARE's breeding cooldown ends, or null (Equoria-q4uem.9 slice 6).
 * Mares only — a stallion never has one (owner rulings 2026-10-02 / S-Q1
 * 2026-10-16). The same Eastern day arithmetic the breeding guard uses: she is
 * on cooldown while the Eastern game day is before bred-day +
 * damBreedingCooldownDays, so it ends at 00:00 Eastern that day
 * (lastBredDate is a date-only column: calendarDateDayIndex, never UTC ms).
 *
 * @param {{ sex?: string, lastBredDate?: Date|string|null, inFoalSinceDate?: Date|string|null }} horse
 * @param {Date} [now]
 * @returns {string | null} ISO instant, or null when not a mare, in foal, or not on cooldown
 */
export function damBreedingCooldownEndsAt(horse, now = new Date()) {
  // Case-insensitive, as next-actions reads sex (Equoria-kha18 review).
  // While in foal the mare is pregnant rather than on post-foaling rest
  // (Equoria-kvire / BF-06; also protects legacy pre-fix pregnancies).
  const isFemale = ['mare', 'filly'].includes(String(horse?.sex).toLowerCase());
  if (!isFemale || horse.inFoalSinceDate || !horse.lastBredDate) {
    return null;
  }
  const ends = startOfGameDayIndex(
    calendarDateDayIndex(horse.lastBredDate) + damBreedingCooldownDays,
  );
  return ends.getTime() > now.getTime() ? ends.toISOString() : null;
}

/**
 * The one breeding state the Horse Roster writes under a horse (Equoria-1sx3d.3;
 * rebuild plan section 4). The first that applies wins, and null means none does,
 * which the screen shows as a dash. A mare is 'breedable' only when
 * mareBreedingRefusal passes her and no stud request holds her, the same answer
 * GET /stable-home gives (Equoria-7ho8q.3). Reads nothing.
 *
 * A request is its owner's to know, so for another viewer a mare who would
 * otherwise be 'breedable' gets null: the request was not read.
 *
 * @returns {'inFoal'|'tooYoung'|'retired'|'badHealth'|'resting'|'requestWaiting'|'atStud'|'breedable'|null}
 */
function rosterBreedingState(horse, pending, { viewerOwns, now }) {
  if (horse.inFoalSinceDate) {
    return 'inFoal';
  }
  const ageState = breedingAgeState(horse, now);
  if (ageState) {
    return ageState;
  }
  if (hasBadHealth(horse, now)) {
    return 'badHealth';
  }
  if (isMaleHorse(horse)) {
    if (listedStudStatuses.includes(horse.studStatus)) {
      return 'atStud';
    }
    return stallionBreedingRefusal(horse, now) ? null : 'breedable';
  }
  if (mareRestingRefusal(horse, now)) {
    return 'resting';
  }
  if (mareBreedingRefusal(horse, now)) {
    return null;
  }
  if (pending) {
    return 'requestWaiting';
  }
  return viewerOwns ? 'breedable' : null;
}

/**
 * The breeding-state fields the horse list and detail add (slice 6):
 * mare-only cooldown end, in-foal flag, the roster's one breedingState, and —
 * for the horse's OWNER only — the pending private stud request holding her
 * (S-Q4). `pending` is the PENDING BreedingRecord for this dam, or null; pass
 * null and `viewerOwns: false` for a viewer who does not own the horse.
 *
 * @param {object} horse - with `breed: { name }` loaded
 * @param {{ id: number, sireId: number|null, sireName: string } | null} pending
 * @param {{ viewerOwns?: boolean, now?: Date }} [options]
 */
export function breedingStateFields(horse, pending, { viewerOwns = true, now = new Date() } = {}) {
  return {
    breedingState: rosterBreedingState(horse, pending, { viewerOwns, now }),
    breedingCooldownEndsAt: damBreedingCooldownEndsAt(horse, now),
    inFoal: Boolean(horse.inFoalSinceDate),
    pendingStudRequest: pending
      ? { id: pending.id, stallionId: pending.sireId, stallionName: pending.sireName }
      : null,
  };
}

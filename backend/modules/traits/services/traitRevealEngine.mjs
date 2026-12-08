/**
 * Trait reveal engine: grooming and neglect days turn carried traits on and off
 * (owner rulings 2026-10-26, q98 + q87, and 2026-10-27, q113-q118, q134,
 * q135, q139; Equoria-2d55z).
 *
 * A horse carries a trait or it doesn't. In Horse.epigeneticModifiers a carried
 * trait sits in exactly one array:
 *   - `hidden`              carried, hidden and inactive (has no effect, admin-only);
 *   - `positive`/`negative` revealed and active;
 *   - `dormant`             revealed and inactive (has no effect; Equoria-nrto5).
 * This engine never adds a trait a horse does not carry; it only moves carried
 * traits between those arrays.
 *
 * Each Eastern game day of a horse's first 21 days of life (the birth day is
 * day 1) is either a GROOMED day (the player pressed "groom horse") or a
 * NEGLECTED day. The counts are cumulative over the window.
 *
 * The ladder (q113): a rarity's gate opens once the horse has had that many
 * groomed days (3 / 6 / 12 / 16 / 19 for Common .. Legendary). The groomed day
 * that opens a gate rolls (q139), and so does every groomed day after it: a
 * chance (25%, q114) for each hidden positive trait at or below the opened
 * gates, so a higher gate adds that tier's traits while the lower tiers keep
 * rolling. On
 * the same groomed days an active negative trait past its switch-off gate rolls
 * to switch off (q116, q118: any active negative). A neglected day is the
 * mirror image: hidden negative traits roll to reveal and active positive
 * traits roll to switch off, counted in neglected days. A trait that switches
 * off becomes `dormant`: still revealed and carried, but inactive. It is never
 * hidden again (owner ruling 2026-10-22 recorded on Equoria-q4uem.17). A
 * dormant trait can turn back on by the same gate and chance that reveal a
 * hidden one, as a switched-off trait could before it stayed revealed.
 *
 * Curious (owner ruling 2026-12-07, Q-DESK-444): on a groomed day before age 3
 * when the groom did Environment Exploration or Showground Exposure, active
 * Curious rolls the first other trait this day would roll anyway at 35% instead
 * of 25%. One trait, no extra roll, gates unchanged, never itself, never a
 * negative; hidden or dormant Curious does nothing.
 *
 * Brave (owner ruling 2026-12-07, Q-DESK-513 A): a groomed day before age 3 on
 * which the groom did a desensitizing activity counts two groomed days toward
 * Brave's gate instead of one, once per game day. It only moves a carried Brave,
 * adds no roll and leaves the gate, the chance and every other trait's count alone.
 *
 * Fearful (owner ruling 2026-12-07, Q-DESK-513 A; Equoria-04snf): "Gentle or
 * Patient grooms can deactivate it before 3." Only a groomed day before age 3
 * whose groom is Gentle or Patient counts toward switching an active Fearful off,
 * and only such a day rolls (the settings' groomCareSwitchOff). Its gate and the
 * daily chance are unchanged; grooming by any other groom no longer switches it
 * off. It goes dormant like any switched-off trait, never hidden or removed.
 *
 * Insecure (owner ruling 2026-12-07, Q-DESK-513 A; Equoria-r9t0h): "Gentle or
 * Patient grooms can deactivate it before 3; Confident on the same horse can
 * switch it off before 3." Gentle or Patient care uses Fearful's groom-care rule
 * above. And on a day of life before age 3 that ends with Confident active, an
 * active Insecure becomes dormant with no roll of its own, and a dormant one
 * cannot turn back on that day (the settings' activeTraitSwitchOff). Hidden or
 * dormant Confident does nothing; from age 3 nothing changes.
 *
 * Every number lives in modules/traits/config/traitRevealSettings.mjs, and each
 * trait's rarity (q134) and polarity (q135) come from the roster. A name off
 * the roster has neither and is never touched. Players can
 * never trigger an evaluation: there is no route to this engine; the nightly
 * job and protected admin action share this same guarded pass.
 *
 * Grooming is READ here, never recorded. The default reader takes
 * GroomInteraction rows (the record the "groom horse" action writes, see the
 * care API contract); the grooming write path is owned elsewhere, so the
 * reader is injectable.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import {
  calendarDateDayIndex,
  gameDayIndex,
  startOfGameDayIndex,
} from '../../../utils/gameTime.mjs';
import { traitRarities, traitRevealSettings } from '../config/traitRevealSettings.mjs';
import { logTraitAssignment } from './traitHistoryService.mjs';

const isCount = v => Number.isInteger(v) && v >= 0;
const isChance = v => typeof v === 'number' && v >= 0 && v <= 1;

/**
 * True when every number the engine needs has been filled in. Per-trait rarity
 * and polarity may stay null: such a trait is simply never evaluated.
 * @param {object} settings
 * @returns {boolean}
 */
export function revealSettingsReady(settings) {
  if (!settings) {
    return false;
  }
  const tablesReady = traitRarities.every(
    r =>
      isCount(settings.revealDays?.positive?.[r]) &&
      isCount(settings.revealDays?.negative?.[r]) &&
      isCount(settings.switchOffDays?.positive?.[r]) &&
      isCount(settings.switchOffDays?.negative?.[r]) &&
      isChance(settings.dailyChance?.[r]),
  );
  const last = settings.lastDayOfLife;
  const windowReady = last === Infinity || (Number.isInteger(last) && last > 0);
  return tablesReady && windowReady;
}

/** The four trait arrays, whatever the stored Json holds. */
export function traitArrays(raw) {
  const value = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const list = key => (Array.isArray(value[key]) ? [...value[key]] : []);
  return {
    positive: list('positive'),
    negative: list('negative'),
    hidden: list('hidden'),
    dormant: list('dormant'),
  };
}

/**
 * The traits the engine may evaluate: rarity and polarity both ruled.
 * @param {object} settings
 * @returns {Map<string, {rarity:string, polarity:'positive'|'negative'}>}
 */
export function ruledTraits(settings) {
  const ruled = new Map();
  for (const [trait, rarity] of Object.entries(settings?.traitRarity ?? {})) {
    const polarity = settings?.traitPolarity?.[trait];
    if (traitRarities.includes(rarity) && (polarity === 'positive' || polarity === 'negative')) {
      ruled.set(trait, { rarity, polarity });
    }
  }
  return ruled;
}

/**
 * Whether active Curious lifts a roll on this day (Q-DESK-444): Curious is
 * revealed and active at the start of the day, the day is a groomed day of life
 * no later than the boost's last day (before age 3), and the groom did one of
 * the approved activities. Hidden or dormant Curious, an unknown day of life or
 * an unknown activity never lift anything.
 */
function curiousLiftsToday(traits, day, boost) {
  return Boolean(
    boost &&
    day.groomed &&
    traits.positive.includes(boost.trait) &&
    Number.isInteger(day.dayOfLife) &&
    day.dayOfLife <= boost.lastDayOfLife &&
    Array.isArray(day.activities) &&
    day.activities.some(a => boost.activities.includes(a)),
  );
}

/**
 * Whether a day of life is a desensitizing day for Brave (Q-DESK-513): a groomed
 * day no later than the rule's last day (before age 3) on which the groom did one
 * of the rule's activities. A day is one day however many activities it holds.
 */
export function braveDesensitizingDay(rule, { groomed, dayOfLife, activities }) {
  return Boolean(
    rule &&
    groomed &&
    Number.isInteger(dayOfLife) &&
    dayOfLife <= rule.lastDayOfLife &&
    Array.isArray(activities) &&
    activities.some(a => rule.activities.includes(a)),
  );
}

/**
 * Whether a day of life is switch-off evidence for a trait with a groom-care rule
 * (settings.groomCareSwitchOff, Q-DESK-513): a groomed day no later than the
 * rule's last day (before age 3) on which a groom with one of the rule's
 * personalities did the care. A day is one day however many groom rows it holds.
 */
export function groomCareSwitchOffDay(rule, { groomed, dayOfLife, groomPersonalities }) {
  return Boolean(
    rule &&
    groomed &&
    Number.isInteger(dayOfLife) &&
    dayOfLife <= rule.lastDayOfLife &&
    Array.isArray(groomPersonalities) &&
    groomPersonalities.some(p => rule.groomPersonalities.includes(p)),
  );
}

/** The groom-care switch-off rule of one trait, if it has one. */
const groomCareRuleOf = (settings, trait) =>
  settings.groomCareSwitchOff && Object.hasOwn(settings.groomCareSwitchOff, trait)
    ? settings.groomCareSwitchOff[trait]
    : null;

/**
 * Apply ONE completed game day to a horse's traits. Pure: no I/O.
 *
 * @param {{positive:string[], negative:string[], hidden:string[], dormant:string[]}} traits
 * @param {{groomed:boolean, groomedDays:number, neglectedDays:number, dayOfLife?:number, activities?:string[], desensitizedDays?:number, groomPersonalities?:string[], careDays?:Record<string, number>}} day -
 *   counts INCLUDE this day, so a gate of N rolls first when the count is N (q139);
 *   `activities` are the foal care activity ids the groom did that day;
 *   `desensitizedDays` is how many of the groomed days counted so far were Brave
 *   desensitizing days (see braveDesensitizingDay);
 *   `groomPersonalities` are the personalities of the grooms who did that day's care;
 *   `careDays`, per trait with a groom-care switch-off rule, is how many days so far
 *   were that rule's evidence (see groomCareSwitchOffDay)
 * @param {object} settings - a ready settings object (see revealSettingsReady)
 * @param {() => number} rng - returns [0, 1)
 * @returns {{traits: object, changes: Array<{trait:string, change:'revealed'|'reactivated'|'switchedOff', polarity:string}>}}
 */
export function applyTraitDay(traits, day, settings, rng) {
  const next = traitArrays(traits);
  const changes = [];
  const ruled = ruledTraits(settings);
  const roll = chance => rng() < chance;
  const count = day.groomed ? day.groomedDays : day.neglectedDays;
  // Brave (Q-DESK-513): each desensitizing day adds the rule's extra units to Brave's own
  // groomed count. Only a groomed day reveals a positive trait, so only there.
  const brave = settings.braveDesensitization;
  const desensitized = Number.isInteger(day.desensitizedDays) ? day.desensitizedDays : 0;
  const revealCount = trait =>
    brave && day.groomed && trait === brave.trait
      ? count + desensitized * (brave.unitsPerDay - 1)
      : count;
  // A groomed day reveals positives and switches negatives off; a neglected day the reverse.
  const revealPolarity = day.groomed ? 'positive' : 'negative';
  const switchOffPolarity = day.groomed ? 'negative' : 'positive';

  // Hidden and dormant traits are both inactive; either can turn on.
  const inactive = [...new Set([...next.hidden, ...next.dormant])].sort();
  const eligible = trait => {
    const rule = ruled.get(trait);
    return (
      rule !== undefined &&
      rule.polarity === revealPolarity &&
      revealCount(trait) >= settings.revealDays[revealPolarity][rule.rarity]
    );
  };
  // Curious lifts the first trait the ladder would roll anyway, in the same
  // order, never itself: it changes that one roll's chance and adds no roll.
  const boost = settings.curiousBoost;
  const liftedTrait = curiousLiftsToday(next, day, boost)
    ? (inactive.find(t => t !== boost.trait && eligible(t)) ?? null)
    : null;
  for (const trait of inactive) {
    if (!eligible(trait)) {
      continue;
    }
    const rule = ruled.get(trait);
    const chance = trait === liftedTrait ? boost.chance : settings.dailyChance[rule.rarity];
    if (roll(chance)) {
      const wasHidden = next.hidden.includes(trait);
      next.hidden = next.hidden.filter(t => t !== trait);
      next.dormant = next.dormant.filter(t => t !== trait);
      next[revealPolarity].push(trait);
      changes.push({
        trait,
        change: wasHidden ? 'revealed' : 'reactivated',
        polarity: revealPolarity,
      });
    }
  }

  const active = [...new Set([...next.positive, ...next.negative])].sort();
  for (const trait of active) {
    const rule = ruled.get(trait);
    if (!rule || rule.polarity !== switchOffPolarity) {
      continue;
    }
    if (changes.some(c => c.trait === trait)) {
      continue;
    }
    // Fearful (Q-DESK-513): a trait with a groom-care rule switches off on a groomed day
    // only when that day is the rule's evidence, counted in such days, never in groomed days.
    const careRule = day.groomed ? groomCareRuleOf(settings, trait) : null;
    if (careRule && !groomCareSwitchOffDay(careRule, day)) {
      continue;
    }
    const switchOffCount = careRule
      ? Number.isInteger(day.careDays?.[trait])
        ? day.careDays[trait]
        : 0
      : count;
    if (
      switchOffCount >= settings.switchOffDays[switchOffPolarity][rule.rarity] &&
      roll(settings.dailyChance[rule.rarity])
    ) {
      next.positive = next.positive.filter(t => t !== trait);
      next.negative = next.negative.filter(t => t !== trait);
      if (!next.dormant.includes(trait)) {
        next.dormant.push(trait);
      }
      changes.push({ trait, change: 'switchedOff', polarity: switchOffPolarity });
    }
  }

  applyActiveTraitSwitchOff(next, changes, day, settings, ruled);
  return { traits: next, changes };
}

/** A trait is active when it is revealed (positive / negative) and not hidden or dormant. */
const isActiveIn = (traits, trait) =>
  (traits.positive.includes(trait) || traits.negative.includes(trait)) &&
  !traits.hidden.includes(trait) &&
  !traits.dormant.includes(trait);

/**
 * Insecure (Q-DESK-513; settings.activeTraitSwitchOff): at the end of a day of life up to the
 * rule's last day (before age 3), when the rule's `byTrait` is active, an active listed trait
 * becomes dormant with no roll. A trait reactivated earlier the same day is put back as it was
 * (no change reported); one revealed from hidden the same day is reported revealed, then
 * switched off. Mutates `next` and `changes`.
 */
function applyActiveTraitSwitchOff(next, changes, day, settings, ruled) {
  for (const [trait, rule] of Object.entries(settings.activeTraitSwitchOff ?? {})) {
    const polarity = ruled.get(trait)?.polarity;
    if (
      !polarity ||
      !Number.isInteger(day.dayOfLife) ||
      day.dayOfLife > rule.lastDayOfLife ||
      !isActiveIn(next, rule.byTrait) ||
      !isActiveIn(next, trait)
    ) {
      continue;
    }
    next.positive = next.positive.filter(t => t !== trait);
    next.negative = next.negative.filter(t => t !== trait);
    next.dormant.push(trait);
    const reactivated = changes.findIndex(c => c.trait === trait && c.change === 'reactivated');
    if (reactivated >= 0) {
      changes.splice(reactivated, 1);
    } else {
      changes.push({ trait, change: 'switchedOff', polarity });
    }
  }
}

/**
 * Default grooming reader: the Eastern game-day indexes in [fromDay, toDay] on
 * which the horse has a GroomInteraction row, each with the activity ids the
 * groom did that day and the personalities of the grooms who did it. "Groom
 * horse" stores the chosen foal care activity in taskType and the horse's
 * active assigned groom in groomId, in the same transaction as the rest of the
 * groom, so a refused or rolled-back press leaves neither a groomed day nor an
 * activity.
 * @returns {Promise<Map<number, {activities: string[], groomPersonalities: string[]}>>}
 */
export async function readGroomedGameDays(client, horseId, fromDay, toDay) {
  const rows = await client.groomInteraction.findMany({
    where: {
      foalId: horseId,
      timestamp: { gte: startOfGameDayIndex(fromDay), lt: startOfGameDayIndex(toDay + 1) },
    },
    select: { timestamp: true, taskType: true, groom: { select: { personality: true } } },
  });
  const days = new Map();
  for (const row of rows) {
    const dayIndex = gameDayIndex(row.timestamp);
    const day = days.get(dayIndex) ?? { activities: [], groomPersonalities: [] };
    if (typeof row.taskType === 'string' && !day.activities.includes(row.taskType)) {
      day.activities.push(row.taskType);
    }
    const personality = row.groom?.personality;
    if (typeof personality === 'string' && !day.groomPersonalities.includes(personality)) {
      day.groomPersonalities.push(personality);
    }
    days.set(dayIndex, day);
  }
  return days;
}

/**
 * What a reader recorded for a game day: its activity ids and its grooms'
 * personalities. A reader may return a plain Set of groomed days, or a Map of
 * activity-id arrays; it then knows no groom, so no groom-care rule counts it.
 */
function careOn(groomedDays, dayIndex) {
  const value = groomedDays instanceof Map ? groomedDays.get(dayIndex) : undefined;
  if (Array.isArray(value)) {
    return { activities: value, groomPersonalities: [] };
  }
  if (value !== null && typeof value === 'object') {
    return {
      activities: Array.isArray(value.activities) ? value.activities : [],
      groomPersonalities: Array.isArray(value.groomPersonalities) ? value.groomPersonalities : [],
    };
  }
  return { activities: [], groomPersonalities: [] };
}

/** epigeneticModifiers key holding the last day of life this engine evaluated. */
export const revealProgressKey = 'revealEvaluatedThroughDay';

/**
 * Evaluate every completed, not-yet-evaluated day of one horse's window, in one
 * transaction under the horse's row lock, so two runs cannot roll the same day.
 *
 * @param {number} horseId
 * @param {object} opts
 * @param {object} opts.settings - ready settings
 * @param {() => number} opts.rng
 * @param {Date} [opts.now]
 * @param {Function} [opts.readGroomedDays] - (client, horseId, fromDay, toDay) =>
 *   Map<dayIndex, {activities, groomPersonalities}> (or Map<dayIndex, activityIds[]>,
 *   or a Set<dayIndex>, which record no groom and, for a Set, no activities)
 * @returns {Promise<{horseId:number, daysEvaluated:number, changes:Array}>}
 */
export async function evaluateHorseTraitReveal(
  horseId,
  { settings, rng, now = new Date(), readGroomedDays = readGroomedGameDays, client = prisma },
) {
  if (!revealSettingsReady(settings)) {
    throw new Error('evaluateHorseTraitReveal: trait reveal settings are not ruled yet');
  }
  return client.$transaction(async tx => {
    const rows = await tx.$queryRaw`
      SELECT "id", "dateOfBirth", "epigeneticModifiers", "traitRevealCompletedAt"
      FROM "horses" WHERE "id" = ${horseId} FOR UPDATE`;
    const horse = rows[0];
    if (!horse) {
      return { horseId, daysEvaluated: 0, changes: [] };
    }
    const stored =
      horse.epigeneticModifiers !== null &&
      typeof horse.epigeneticModifiers === 'object' &&
      !Array.isArray(horse.epigeneticModifiers)
        ? horse.epigeneticModifiers
        : {};
    const birthDay = calendarDateDayIndex(horse.dateOfBirth);
    // The birth day is day 1 (q115), so today is day (today - birthDay + 1) and
    // the last completed day of life is the one before it.
    const lastCompletedDay = gameDayIndex(now) - birthDay;
    const calendarDayOf = dayOfLife => birthDay + dayOfLife - 1;
    const throughDay = Math.min(lastCompletedDay, settings.lastDayOfLife);
    const evaluatedThrough = Number.isInteger(stored[revealProgressKey])
      ? stored[revealProgressKey]
      : 0;
    const shouldComplete =
      Number.isFinite(settings.lastDayOfLife) &&
      throughDay === settings.lastDayOfLife &&
      horse.traitRevealCompletedAt === null;
    if (throughDay <= evaluatedThrough) {
      // Reissue only a receipt cleared by a still-applied time-back. A horse
      // that finished before receipts existed has no recorded completion time.
      if (shouldComplete) {
        await tx.$executeRaw`
          UPDATE "horses" h
          SET "traitRevealCompletedAt" = ${now.toISOString()}::timestamp
          WHERE h."id" = ${horseId} AND EXISTS (
            SELECT 1 FROM "time_back_changes" c
            JOIN "time_backs" b ON b."id" = c."timeBackId"
            WHERE c."tableName" = 'horses' AND c."field" = 'traitRevealCompletedAt'
              AND c."rowId" = h."id"::text AND c."newValue" IS NULL AND b."reversedAt" IS NULL
          )`;
      }
      return { horseId, daysEvaluated: 0, changes: [] };
    }

    const groomedDays = await readGroomedDays(
      tx,
      horseId,
      calendarDayOf(1),
      calendarDayOf(throughDay),
    );
    const brave = settings.braveDesensitization;
    const careRules = Object.entries(settings.groomCareSwitchOff ?? {});
    const dayFacts = d => {
      const groomed = groomedDays.has(calendarDayOf(d));
      const { activities, groomPersonalities } = groomed
        ? careOn(groomedDays, calendarDayOf(d))
        : { activities: [], groomPersonalities: [] };
      const desensitizing = braveDesensitizingDay(brave, { groomed, dayOfLife: d, activities });
      const careTraits = careRules
        .filter(([, rule]) =>
          groomCareSwitchOffDay(rule, { groomed, dayOfLife: d, groomPersonalities }),
        )
        .map(([trait]) => trait);
      return { groomed, activities, groomPersonalities, desensitizing, careTraits };
    };
    let groomedCount = 0;
    let desensitizedCount = 0;
    const careCount = Object.fromEntries(careRules.map(([trait]) => [trait, 0]));
    const countCare = careTraits => {
      for (const trait of careTraits) {
        careCount[trait] += 1;
      }
    };
    for (let d = 1; d <= evaluatedThrough; d++) {
      const facts = dayFacts(d);
      groomedCount += facts.groomed ? 1 : 0;
      desensitizedCount += facts.desensitizing ? 1 : 0;
      countCare(facts.careTraits);
    }
    let traits = traitArrays(stored);
    const changes = [];
    for (let d = evaluatedThrough + 1; d <= throughDay; d++) {
      const { groomed, activities, groomPersonalities, desensitizing, careTraits } = dayFacts(d);
      groomedCount += groomed ? 1 : 0;
      desensitizedCount += desensitizing ? 1 : 0;
      countCare(careTraits);
      const result = applyTraitDay(
        traits,
        {
          groomed,
          groomedDays: groomedCount,
          neglectedDays: d - groomedCount,
          dayOfLife: d,
          activities,
          desensitizedDays: desensitizedCount,
          groomPersonalities,
          careDays: { ...careCount },
        },
        settings,
        rng,
      );
      traits = result.traits;
      for (const change of result.changes) {
        changes.push({ ...change, dayOfLife: d, groomed });
      }
    }

    // Set only the keys this engine owns; every other key (e.g. the age-1
    // milestone's tags) is kept as stored. The row lock above makes this safe.
    await tx.$executeRaw`
      UPDATE "horses"
      SET "epigeneticModifiers" = jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(
        CASE WHEN jsonb_typeof("epigeneticModifiers") = 'object'
          THEN "epigeneticModifiers" ELSE '{}'::jsonb END,
        '{positive}', ${JSON.stringify(traits.positive)}::jsonb),
        '{negative}', ${JSON.stringify(traits.negative)}::jsonb),
        '{hidden}', ${JSON.stringify(traits.hidden)}::jsonb),
        '{dormant}', ${JSON.stringify(traits.dormant)}::jsonb),
        ARRAY[${revealProgressKey}::text], ${JSON.stringify(throughDay)}::jsonb),
        "traitRevealCompletedAt" = COALESCE("traitRevealCompletedAt", ${shouldComplete ? now.toISOString() : null}::timestamp)
      WHERE "id" = ${horseId}`;

    for (const change of changes) {
      await logTraitAssignment(
        {
          horseId,
          traitName: change.trait,
          sourceType: change.groomed ? 'grooming' : 'neglect',
          isEpigenetic: true,
        },
        tx,
      );
    }
    return { horseId, daysEvaluated: throughDay - evaluatedThrough, changes };
  });
}

/**
 * Nightly pass over every horse still inside the evaluated window
 * (services/jobs/nightlyTraitRevealJob.mjs).
 *
 * @param {object} [opts]
 * @param {object} [opts.settings=traitRevealSettings]
 * @param {() => number} [opts.rng=Math.random]
 * @param {Date} [opts.now]
 * @param {number[]} [opts.horseIds] - restrict the pass (tests)
 * @param {Function} [opts.readGroomedDays]
 */
export async function runNightlyTraitReveal({
  settings = traitRevealSettings,
  rng = Math.random,
  now = new Date(),
  horseIds,
  readGroomedDays = readGroomedGameDays,
} = {}) {
  if (!revealSettingsReady(settings)) {
    logger.info('[traitRevealEngine] Skipped: trait reveal settings are waiting on the owner');
    return { skipped: 'settingsPendingOwner', horsesEvaluated: 0, changes: 0, errors: 0 };
  }
  if (ruledTraits(settings).size === 0) {
    // No trait has both a rarity and a polarity yet: nothing could change, so
    // no horse's days are marked evaluated. Once the owner rules them, the days
    // already lived in the window are rolled on the next night.
    logger.info('[traitRevealEngine] Skipped: no trait has a ruled rarity and polarity yet');
    return { skipped: 'noTraitsRuled', horsesEvaluated: 0, changes: 0, errors: 0 };
  }
  const where = {};
  if (Number.isFinite(settings.lastDayOfLife)) {
    // Born on or after (today - lastDayOfLife - 1): the window may still have a
    // day to evaluate (day lastDayOfLife is calendar day birth + lastDayOfLife - 1,
    // completed once today is birth + lastDayOfLife). One spare day of slack.
    // An outage can also have reopened a receipt after that normal pass window.
    // Revisit only horses with a still-applied, recorded reset; old horses that
    // never had a receipt are not turned into catch-up roll candidates.
    const reopened = await prisma.$queryRaw`
      SELECT DISTINCT h."id"
      FROM "time_back_changes" c
      JOIN "time_backs" b ON b."id" = c."timeBackId"
      JOIN "horses" h ON h."id"::text = c."rowId"
      WHERE c."tableName" = 'horses' AND c."field" = 'traitRevealCompletedAt'
        AND c."newValue" IS NULL AND b."reversedAt" IS NULL
        AND h."traitRevealCompletedAt" IS NULL`;
    where.OR = [
      {
        dateOfBirth: {
          gte: new Date((gameDayIndex(now) - settings.lastDayOfLife - 1) * 86_400_000),
        },
      },
      { id: { in: reopened.map(row => row.id) } },
    ];
  }
  if (Array.isArray(horseIds)) {
    where.id = { in: horseIds };
  }
  const horses = await prisma.horse.findMany({
    where,
    select: { id: true },
    orderBy: { id: 'asc' },
  });

  let changes = 0;
  let errors = 0;
  for (const { id } of horses) {
    try {
      const result = await evaluateHorseTraitReveal(id, { settings, rng, now, readGroomedDays });
      changes += result.changes.length;
    } catch (error) {
      errors++;
      logger.error(`[traitRevealEngine] Horse ${id} failed: ${error.message}`);
    }
  }
  return { skipped: null, horsesEvaluated: horses.length, changes, errors };
}

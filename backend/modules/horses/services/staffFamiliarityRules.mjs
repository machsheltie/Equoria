/**
 * Horse–staff familiarity rules (Equoria-40uae; owner ruling 2026-12-02, numbers
 * approved as proposed in Q-DESK-445, 2026-12-07). Pure: no database. Persistence
 * and the paths that call these are in staffFamiliarityService.mjs.
 *
 * A horse remembers each groom, rider and trainer it has been assigned. The
 * pair's familiarity (0..100) is separate from the horse's global bondScore.
 * A groom pair grows only on days the player presses "groom horse"; riders and
 * trainers once per Eastern day while actively assigned.
 *
 * Daily gain while the person is actively assigned, in the owner's order:
 *   1. base +2;
 *   2. Insecure, during the pair's first seven active assignment days: base +1;
 *   3. staff compatibility: positive +1, neutral 0, negative -1; for a groom, an active
 *      Excitable horse also finds an Energetic groom incompatible: -1 more
 *      (Equoria-p0jtz, owner ruling 2026-12-07, Q-DESK-444), on its own breakdown line;
 *      an active Brave horse finds an Energetic groom or a Daring rider favorable: +1 more
 *      (Equoria-s5zpx, owner ruling 2026-12-07, Q-DESK-513), on its own breakdown line;
 *      an active Skittish horse finds an Energetic groom or a Daring rider incompatible (-1)
 *      and a Patient groom favorable (+1) (Equoria-y1tql, owner ruling 2026-12-07,
 *      Q-DESK-513), on its own breakdown line;
 *      then an active Confident takes one point off a clash: when these personality points
 *      add up below 0 it moves them one step toward 0 (today's -1 becomes 0), never past it
 *      (Equoria-dmuf0, owner ruling 2026-12-07, Q-DESK-513), on its own breakdown line;
 *   4. Affectionate +2; Playful +1 for a groom on a foal enrichment day (Equoria-rqyh2, owner
 *      ruling 2026-12-07, Q-DESK-444), on its own breakdown line. Both are the horse's own
 *      traits, not staff pairings, so 5-7 never touch them;
 *   5. Adaptable cancels one point of an incompatible staff penalty (never a bonus);
 *   6. Resilient cancels personality penalties from Strict grooms and Competitive
 *      riders/trainers;
 *   7. Aloof forces every staff-personality modifier to 0 (base and Affectionate stay);
 *   8. Fearful: when a groom pairing still clashes after 3-7, an active Fearful caps the day
 *      at +1 (Equoria-04snf, owner ruling 2026-12-07, Q-DESK-513), on its own breakdown line;
 *   9. the day's gain is clamped to 0..5 (the score itself to 0..100 by the service).
 * A rider or trainer day of an owner who holds the Competitor job (Equoria-prcv0, owner
 * ruling Q-DESK-977 A) gains 1 more: the day is floored at 0, then +1, then capped at 5.
 * It is the player's job, not a personality point, so 5-7 never touch it. Never a groom's.
 *
 * Compatibility sources (no copies of either matrix):
 *   - groom: the sign of temperamentGroomSynergy (temperamentService.mjs), plus the
 *     explicit trait rule: an active Excitable horse with an Energetic groom is -1.
 *     No groom temperament cell is negative for Energetic, so a groom pair's
 *     compatibility stays within -1..+1;
 *   - trainer: the sign of trainerCompatibility (constants/trainerCompatibility.mjs).
 *     Familiarity only: ordinary training stays a flat +5 and nothing here touches it;
 *   - rider: no general table. Only the explicit trait rules: an active Fearful or
 *     Insecure horse finds Daring and Competitive riders incompatible, an active
 *     Brave horse finds a Daring rider favorable, and an active Skittish horse finds a
 *     Daring rider incompatible.
 *
 * Starting score of a genuinely new pair: 0; 5 with People Trusting; 10 with Outgoing
 * (any kind of staff, Q-DESK-679); 10 for a new rider with Adaptable when any prior rider
 * pair of the horse reached 80. The larger applies, never the sum. A returning pair keeps its row and gets no start again.
 *
 * Only ACTIVE traits act: revealed (positive / negative) and not dormant. A hidden or
 * dormant trait is inert, so a breakdown never names a hidden trait.
 */

import { groomPersonalityValues } from '../../../constants/schema.mjs';
// Equoria-z4v77.5 moved the authored trait names into the traits module.
import { activeTraitKeys, playerTraitLabel } from '../../traits/index.mjs';
import { trainerCompatibility } from '../../../constants/trainerCompatibility.mjs';
import { getTemperamentGroomSynergy } from './temperamentService.mjs';

/** The owner's numbers. */
export const familiarityRules = Object.freeze({
  scoreMin: 0,
  scoreMax: 100,
  dailyGainMin: 0,
  dailyGainMax: 5,
  baseGain: 2,
  insecureEarlyBaseGain: 1,
  insecureEarlyDays: 7,
  affectionateBonus: 2,
  peopleTrustingStart: 5,
  outgoingStart: 10,
  adaptableRiderStart: 10,
  adaptablePriorRiderScore: 80,
});

/** The three kinds of staff a horse can be familiar with. */
export const staffFamiliarityKinds = Object.freeze(['groom', 'rider', 'trainer']);

/** Staff personalities each kind's Resilient rule names. */
const resilientCancels = Object.freeze({
  groom: 'strict',
  rider: 'competitive',
  trainer: 'competitive',
});

/** Rider personalities a Fearful or Insecure horse finds incompatible. */
const unsettlingRiders = Object.freeze(new Set(['daring', 'competitive']));

/**
 * Excitable (Equoria-p0jtz; owner ruling 2026-12-07, Q-DESK-444): an active Excitable
 * horse finds an Energetic groom incompatible, -1 a day to that pair's familiarity.
 * Every other groom personality, and every rider and trainer, gets nothing from it.
 */
export const excitableFamiliarityRule = Object.freeze({
  trait: 'excitable',
  groomPersonality: 'energetic',
  points: -1,
});

if (!groomPersonalityValues.includes(excitableFamiliarityRule.groomPersonality)) {
  throw new Error(
    `[staffFamiliarityRules] "${excitableFamiliarityRule.groomPersonality}" is not a canonical groom personality`,
  );
}

/**
 * The Excitable points for one pair: -1 for an active Excitable horse and an Energetic
 * groom, otherwise 0.
 * @param {{kind:string, staffPersonality:string|null, activeTraits:Set<string>}} input
 * @returns {number}
 */
export function excitableGroomPoints({ kind, staffPersonality, activeTraits }) {
  return kind === 'groom' &&
    activeTraits.has(excitableFamiliarityRule.trait) &&
    lower(staffPersonality) === excitableFamiliarityRule.groomPersonality
    ? excitableFamiliarityRule.points
    : 0;
}

/**
 * Brave (Equoria-s5zpx; owner ruling 2026-12-07, Q-DESK-513 A): an active Brave horse finds
 * an Energetic groom and a Daring rider favorable, +1 a day to that pair's familiarity.
 * Every other groom and rider personality, and every trainer, gets nothing from it. It is a
 * staff-personality term, so it joins the personality points and an active Aloof cancels it.
 */
export const braveFamiliarityRule = Object.freeze({
  trait: 'brave',
  personalities: Object.freeze({ groom: 'energetic', rider: 'daring' }),
  points: 1,
});

if (!groomPersonalityValues.includes(braveFamiliarityRule.personalities.groom)) {
  throw new Error(
    `[staffFamiliarityRules] "${braveFamiliarityRule.personalities.groom}" is not a canonical groom personality`,
  );
}

/**
 * The Brave points for one pair: +1 for an active Brave horse with an Energetic groom or a
 * Daring rider, otherwise 0.
 * @param {{kind:string, staffPersonality:string|null, activeTraits:Set<string>}} input
 * @returns {number}
 */
export function braveStaffPoints({ kind, staffPersonality, activeTraits }) {
  const favored = own(braveFamiliarityRule.personalities, kind)
    ? braveFamiliarityRule.personalities[kind]
    : null;
  return favored !== null &&
    activeTraits.has(braveFamiliarityRule.trait) &&
    lower(staffPersonality) === favored
    ? braveFamiliarityRule.points
    : 0;
}

/**
 * Skittish (Equoria-y1tql; owner ruling 2026-12-07, Q-DESK-513 A, approved as written in the
 * bead): an active Skittish horse finds an Energetic groom and a Daring rider incompatible, -1
 * a day to that pair's familiarity, and Patient handling (a Patient groom) favorable, +1. No
 * trainer modifier, and every other personality gets nothing from it. It is a staff-personality
 * term, so it joins the personality points: Confident, Adaptable and Aloof act on it.
 */
export const skittishFamiliarityRule = Object.freeze({
  trait: 'skittish',
  points: Object.freeze({
    groom: Object.freeze({ energetic: -1, patient: 1 }),
    rider: Object.freeze({ daring: -1 }),
  }),
});

for (const personality of Object.keys(skittishFamiliarityRule.points.groom)) {
  if (!groomPersonalityValues.includes(personality)) {
    throw new Error(
      `[staffFamiliarityRules] "${personality}" is not a canonical groom personality`,
    );
  }
}

/**
 * The Skittish points for one pair: -1 for an active Skittish horse with an Energetic groom or
 * a Daring rider, +1 with a Patient groom, otherwise 0.
 * @param {{kind:string, staffPersonality:string|null, activeTraits:Set<string>}} input
 * @returns {number}
 */
export function skittishStaffPoints({ kind, staffPersonality, activeTraits }) {
  if (
    !activeTraits.has(skittishFamiliarityRule.trait) ||
    !own(skittishFamiliarityRule.points, kind)
  ) {
    return 0;
  }
  const byPersonality = skittishFamiliarityRule.points[kind];
  const personality = lower(staffPersonality);
  return own(byPersonality, personality) ? byPersonality[personality] : 0;
}

/**
 * Confident (Equoria-dmuf0; owner ruling 2026-12-07, Q-DESK-513 A): an active Confident horse
 * "takes 1 point off any staff personality clash". Once the pair's personality points
 * (compatibility, Excitable and Brave) are known, a negative total moves one step toward 0;
 * a neutral or positive total is left alone, so it never becomes a bonus. It is itself part of
 * the personality points, so Adaptable, Resilient and Aloof act on what remains and never
 * take the same clash back twice.
 */
export const confidentFamiliarityRule = Object.freeze({
  trait: 'confident',
  points: 1,
});

/**
 * The Confident points for one pair's day: +1 when the horse has an active Confident and the
 * pair's personality points are negative, otherwise 0. Never more than the clash.
 * @param {{personalityPoints:number, activeTraits:Set<string>}} input
 * @returns {number}
 */
export function confidentClashPoints({ personalityPoints, activeTraits }) {
  return personalityPoints < 0 && activeTraits.has(confidentFamiliarityRule.trait)
    ? Math.min(confidentFamiliarityRule.points, -personalityPoints)
    : 0;
}

/**
 * Fearful (Equoria-04snf; owner ruling 2026-12-07, Q-DESK-513 A, approved as written in the
 * bead): "clashing-groom familiarity capped at +1 a day". When an active Fearful horse's day
 * with its groom still ends as a staff-personality clash (the personality points left after
 * Confident, Adaptable, Resilient and Aloof are below 0, the same "the day actually ends as a
 * clash" reading as Q-DESK-506 A), that day's final gain is at most +1. Positive and neutral
 * grooming is not capped, and riders and trainers are not grooms. It only lowers a day: one
 * already at +1 or below is left alone. Fearful's rider clash (Daring and Competitive riders,
 * -1) is the compatibility rule below and is unchanged.
 */
export const fearfulFamiliarityRule = Object.freeze({
  trait: 'fearful',
  kind: 'groom',
  maxDailyGain: 1,
});

/**
 * Playful (Equoria-rqyh2; owner ruling 2026-12-07, Q-DESK-444): an active Playful horse
 * under 3 gains +1 more familiarity with its groom on a day the groom does one of the foal
 * care schedule's activities with it (the player's daily "groom horse" press for a foal).
 * The rules compute one day, so it can count at most once a day per pair, and it sits
 * before the 0..5 clamp. Riders and trainers get nothing from it.
 */
export const playfulFamiliarityRule = Object.freeze({
  trait: 'playful',
  points: 1,
});

/**
 * The Playful points for one pair's day: +1 for a groom pair whose horse has an active
 * Playful on a foal enrichment day, otherwise 0.
 * @param {{kind:string, activeTraits:Set<string>, foalEnrichment?:boolean}} input
 *   foalEnrichment: true only when the day is a foal enrichment day for this pair (the
 *   horse is under 3 and its assigned groom did one of the day's scheduled activities)
 * @returns {number}
 */
export function playfulGroomPoints({ kind, activeTraits, foalEnrichment = false }) {
  return kind === 'groom' &&
    foalEnrichment === true &&
    activeTraits.has(playfulFamiliarityRule.trait)
    ? playfulFamiliarityRule.points
    : 0;
}

const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

/**
 * The horse's active traits: revealed (positive / negative), minus anything hidden
 * or dormant, as the one active-trait gate (traits activeTraitKeys, Equoria-suky9) decides.
 * @param {unknown} modifiers - Horse.epigeneticModifiers
 * @returns {Set<string>}
 */
export function activeTraitSet(modifiers) {
  return new Set(activeTraitKeys(modifiers));
}

const lower = value => (typeof value === 'string' ? value.trim().toLowerCase() : '');

function trainerSign(personality, temperament) {
  if (!own(trainerCompatibility, personality)) {
    return 0;
  }
  const row = trainerCompatibility[personality];
  return own(row, temperament) ? Math.sign(row[temperament]) : 0;
}

/**
 * The staff-personality compatibility of a pair: 1, 0 or -1.
 * @param {{kind:string, staffPersonality:string|null, horseTemperament:string|null,
 *          activeTraits:Set<string>}} input
 * @returns {-1|0|1}
 */
export function staffPersonalityCompatibility({
  kind,
  staffPersonality,
  horseTemperament,
  activeTraits,
}) {
  const personality = lower(staffPersonality);
  const temperament = typeof horseTemperament === 'string' ? horseTemperament.trim() : '';
  if (kind === 'groom') {
    return Math.sign(getTemperamentGroomSynergy(temperament || null, personality || null)) || 0;
  }
  if (kind === 'trainer') {
    return trainerSign(personality, temperament) || 0;
  }
  if (kind === 'rider') {
    const wary = activeTraits.has('fearful') || activeTraits.has('insecure');
    return wary && unsettlingRiders.has(personality) ? -1 : 0;
  }
  return 0;
}

const line = (key, label, points) => ({ key, label, points });

/**
 * One day's familiarity gain for a pair that is actively assigned.
 * @param {{kind:string, staffPersonality:string|null, horseTemperament:string|null,
 *          activeTraits:Set<string>, dayNumber:number, foalEnrichment?:boolean,
 *          competitorJob?:boolean}} input
 *   dayNumber: which active assignment day this is for the pair (1 = the first).
 *   foalEnrichment: the day is a foal enrichment day for a groom pair (see playfulGroomPoints).
 *   competitorJob: the horse's owner holds the Competitor job; ignored for a groom.
 * @returns {{gain:number, breakdown:{key:string,label:string,points:number}[]}}
 *   The breakdown's points always add up to the gain.
 */
export function dailyFamiliarityGain({
  kind,
  staffPersonality,
  horseTemperament,
  activeTraits,
  dayNumber,
  foalEnrichment = false,
  competitorJob = false,
}) {
  const rules = familiarityRules;
  const breakdown = [line('timeTogether', 'Time together', rules.baseGain)];

  // 2. Insecure: still new to each other for the first seven active days.
  if (activeTraits.has('insecure') && dayNumber <= rules.insecureEarlyDays) {
    breakdown.push(
      line(
        'insecureFirstDays',
        playerTraitLabel('insecure'),
        rules.insecureEarlyBaseGain - rules.baseGain,
      ),
    );
  }

  // 3. Staff compatibility.
  const compatibility = staffPersonalityCompatibility({
    kind,
    staffPersonality,
    horseTemperament,
    activeTraits,
  });
  if (compatibility > 0) {
    breakdown.push(line('personalityMatch', 'Personalities suit each other', compatibility));
  } else if (compatibility < 0) {
    breakdown.push(line('personalityClash', 'Personalities clash', compatibility));
  }
  // Excitable with an Energetic groom: an incompatible pairing on its own line, part of
  // the personality points that Adaptable and Aloof act on below.
  const excitablePoints = excitableGroomPoints({ kind, staffPersonality, activeTraits });
  if (excitablePoints !== 0) {
    breakdown.push(line('excitable', playerTraitLabel('excitable'), excitablePoints));
  }
  // Brave with an Energetic groom or a Daring rider: a favorable pairing on its own line,
  // part of the personality points, so Aloof takes it back below.
  const bravePoints = braveStaffPoints({ kind, staffPersonality, activeTraits });
  if (bravePoints !== 0) {
    breakdown.push(line('brave', playerTraitLabel('brave'), bravePoints));
  }
  // Skittish: Energetic groom or Daring rider -1, Patient groom +1, on its own line; part of
  // the personality points, so Confident, Adaptable and Aloof act on it below.
  const skittishPoints = skittishStaffPoints({ kind, staffPersonality, activeTraits });
  if (skittishPoints !== 0) {
    breakdown.push(line('skittish', playerTraitLabel('skittish'), skittishPoints));
  }
  // Confident: one point off a clash, once the pairing's points are known. Part of the
  // personality points, so 5-7 below see what is left of the clash.
  const confidentPoints = confidentClashPoints({
    personalityPoints: compatibility + excitablePoints + bravePoints + skittishPoints,
    activeTraits,
  });
  if (confidentPoints !== 0) {
    breakdown.push(line('confident', playerTraitLabel('confident'), confidentPoints));
  }

  // 4. Affectionate.
  if (activeTraits.has('affectionate')) {
    breakdown.push(line('affectionate', playerTraitLabel('affectionate'), rules.affectionateBonus));
  }
  // Playful: a foal enrichment day with its groom. The horse's own trait, outside the
  // personality points below, and inside the day's clamp.
  const playfulPoints = playfulGroomPoints({ kind, activeTraits, foalEnrichment });
  if (playfulPoints !== 0) {
    breakdown.push(line('playful', playerTraitLabel('playful'), playfulPoints));
  }

  // 5-7 act on the personality points only.
  let personalityPoints =
    compatibility + excitablePoints + bravePoints + skittishPoints + confidentPoints;
  if (personalityPoints < 0 && activeTraits.has('adaptable')) {
    breakdown.push(line('adaptable', playerTraitLabel('adaptable'), 1));
    personalityPoints += 1;
  }
  if (
    personalityPoints < 0 &&
    activeTraits.has('resilient') &&
    lower(staffPersonality) === resilientCancels[kind]
  ) {
    breakdown.push(line('resilient', playerTraitLabel('resilient'), -personalityPoints));
    personalityPoints = 0;
  }
  if (personalityPoints !== 0 && activeTraits.has('aloof')) {
    breakdown.push(line('aloof', playerTraitLabel('aloof'), -personalityPoints));
    personalityPoints = 0;
  }

  // 8. Fearful: a groom day that still ends as a clash is capped at +1.
  const beforeCap = breakdown.reduce((sum, entry) => sum + entry.points, 0);
  if (
    kind === fearfulFamiliarityRule.kind &&
    personalityPoints < 0 &&
    activeTraits.has(fearfulFamiliarityRule.trait) &&
    beforeCap > fearfulFamiliarityRule.maxDailyGain
  ) {
    breakdown.push(
      line(
        fearfulFamiliarityRule.trait,
        playerTraitLabel(fearfulFamiliarityRule.trait),
        fearfulFamiliarityRule.maxDailyGain - beforeCap,
      ),
    );
  }

  // The Competitor job's point goes on a day that is not below 0, so a clash keeps it.
  let raw = breakdown.reduce((sum, entry) => sum + entry.points, 0);
  if (competitorJob && (kind === 'rider' || kind === 'trainer')) {
    if (raw < rules.dailyGainMin) {
      breakdown.push(line('dailyLimit', 'Daily limit', rules.dailyGainMin - raw));
      raw = rules.dailyGainMin;
    }
    breakdown.push(line('competitor', 'Competitor', 1));
    raw += 1;
  }

  // 9. Clamp the day.
  const gain = Math.min(rules.dailyGainMax, Math.max(rules.dailyGainMin, raw));
  if (gain !== raw) {
    breakdown.push(line('dailyLimit', 'Daily limit', gain - raw));
  }
  return { gain, breakdown };
}

/**
 * The lines a groom row may show while the groom's personality fit is unrevealed: the
 * ones whose presence and words never depend on the groom's personality. Owner rulings
 * Q-DESK-505 and Q-DESK-546 A (2026-12-09, Equoria-07ymp): a groom's fit shows only once
 * the groom's stars reveal it, and no star level reveals the personality fit itself.
 * - timeTogether: every day has it.
 * - insecureFirstDays: the horse's own trait and the pair's day count only.
 * - affectionate: the horse's own trait only.
 * - playful: the horse's own trait and a foal enrichment day only.
 * Every other line is withheld for a groom: personalityMatch/Clash (the fit itself);
 * excitable, brave, skittish (each appears only with a given groom personality);
 * confident, adaptable, resilient, aloof and the fearful cap (each appears only from
 * the pairing's personality points); dailyLimit (it appears only when the total,
 * personality points included, passes a bound). A line added later is withheld until
 * it is placed here on purpose.
 */
const groomLinesBeforeFitReveal = new Set([
  'timeTogether',
  'insecureFirstDays',
  'affectionate',
  'playful',
]);

/**
 * What a player reads of one day of a pair (the horse familiarity panel). Each line is
 * its authored label (and its key, for the code), never its points (Q-DESK-505 with
 * q164: words, not numbers); the points stay in the stored row and the rules.
 *
 * A groom row (Q-DESK-546 A, see groomLinesBeforeFitReveal) carries neither the day's
 * gain, which differs by personality fit (a suiting groom +2 where a clashing one +0
 * beside the same reasons), nor any line whose presence depends on the pairing: the
 * fields are left out of the response, not blanked. A rider or trainer row keeps the
 * gain and every line (the ruling is about grooms).
 * @param {string} kind
 * @param {{accrued:boolean, gain:number, breakdown:{key:string,label:string}[]}} day
 * @returns {{accrued:boolean, gain?:number, breakdown:{key:string,label:string}[]}}
 */
export function playerDayView(kind, { accrued, gain, breakdown }) {
  const lines = breakdown.map(({ key, label }) => ({ key, label }));
  if (kind === 'groom') {
    return { accrued, breakdown: lines.filter(({ key }) => groomLinesBeforeFitReveal.has(key)) };
  }
  return { accrued, gain, breakdown: lines };
}
/**
 * The score a genuinely new pair starts at.
 * @param {{kind:string, activeTraits:Set<string>, bestPriorRiderScore?:number|null}} input
 *   bestPriorRiderScore: the highest score among the horse's OTHER rider pairs.
 * @returns {number}
 */
export function startingFamiliarityScore({ kind, activeTraits, bestPriorRiderScore = null }) {
  const rules = familiarityRules;
  let start = 0;
  if (activeTraits.has('peopleTrusting')) {
    start = Math.max(start, rules.peopleTrustingStart);
  }
  if (activeTraits.has('outgoing')) {
    start = Math.max(start, rules.outgoingStart);
  }
  if (
    kind === 'rider' &&
    activeTraits.has('adaptable') &&
    Number.isFinite(bestPriorRiderScore) &&
    bestPriorRiderScore >= rules.adaptablePriorRiderScore
  ) {
    start = Math.max(start, rules.adaptableRiderStart);
  }
  return start;
}

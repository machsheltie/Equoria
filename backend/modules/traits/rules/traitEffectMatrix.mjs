/**
 * traitEffectMatrix.mjs (Equoria-suky9): what each of the twenty approved traits does, and
 * where in the live game it does it.
 *
 * Built on the canonical roster (epigeneticTraits.mjs, owner ruling 2026-10-27, q117): one
 * row per roster trait, no row for any other name. It is the one source of trait EFFECT
 * identifiers and their descriptions; the roster keeps the names, polarity, rarity and the
 * short player description. The numbers themselves stay in each consumer (the matrix
 * describes them in words, it never feeds a formula), so a rule has one home.
 *
 * Row: `status` is 'active' (at least one live effect) or 'informational' (no effect yet;
 * nothing may advertise one), with `reason` and, when work is queued, `pendingBead`.
 *
 * Effect fields:
 *   id         camelCase effect identifier, unique across the matrix
 *   loop       the game loop: riddenShowScoring | staffFamiliarity | weeklyTraining |
 *              foalTraitReveal
 *   stateGate  'active': only an active trait acts (revealed, not hidden, not dormant; the
 *              one gate is rules/activeTraitState.mjs). 'carried': the effect is on how a
 *              carried, inactive trait gets revealed; the trait itself still does nothing.
 *   boundary   the event or write that applies it, once
 *   formula, cap, stacking   in words
 *   authority  the owner rulings it rests on (ids in the vault's rulings ledger, or the
 *              trait bead that carries the owner's 2026-12-02 wording)
 *   consumer   { file, fn }: the live production function that applies it; `setting` names
 *              the traitRevealSettings entry when the numbers live there
 *   appliedBy  the one production file whose calls change game state through `fn`
 *   previewBy  production files that call `fn` only to show what would happen
 *   advertisedBy  production files that tell the player the effect exists (a discipline's
 *              beneficial / detrimental list); optional, registered for the trait in T8
 *   tests      integration tests on the real database that prove it
 *   summary    the effect in plain words, for people reading the matrix (never sent to players)
 *
 * scripts/doctrine-checks/check-trait-effect-parity.mjs enforces this file against the code.
 */
import { traitRosterIds } from './epigeneticTraits.mjs';

const comp = 'backend/modules/competition';
const scoring = `${comp}/services/competitionScoring.mjs`;
const famRules = 'backend/modules/horses/services/staffFamiliarityRules.mjs';
const famService = 'backend/modules/horses/services/staffFamiliarityService.mjs';
const revealEngine = 'backend/modules/traits/services/traitRevealEngine.mjs';
const trainingTx = 'backend/modules/training/services/trainingSessionTx.mjs';
// Calls each ridden-show effect's own function only to learn what it does in a discipline,
// so GET /competition/disciplines can list the trait there (Equoria-i1t2k, Q-DESK-599).
const showTraitRules = `${comp}/rules/showTraitRules.mjs`;

/** A ridden-show percent term: one per entry, summed once with every other term. */
const showTerm = (id, { fn, file, formula, authority, test, summary, cap, advertisedBy }) => ({
  id,
  loop: 'riddenShowScoring',
  stateGate: 'active',
  boundary: 'nightly show settlement: scoreShowEntries, one entry at a time',
  formula,
  cap: cap ?? 'one term per entry; ridden shows only, never Conformation or Parade (Q-DESK-450)',
  stacking:
    'its own percent term, summed once with luck, rider, temperament, health and the other trait terms; Resilient may cancel one negative trait term',
  authority,
  consumer: { file: `${comp}/rules/${file}`, fn },
  appliedBy: [scoring],
  previewBy: [showTraitRules],
  advertisedBy: advertisedBy ?? [],
  tests: [`${comp}/__tests__/${test}`],
  summary,
});

/** A staff familiarity term inside the one daily rule (dailyFamiliarityGain). */
const familiarityTerm = (id, { fn, formula, authority, test, summary, appliedBy }) => ({
  id,
  loop: 'staffFamiliarity',
  stateGate: 'active',
  boundary:
    "staff familiarity accrual: once per pair per Eastern game day (grooms only on a 'Groom horse' day), in accrueStaffFamiliarityTx",
  formula,
  cap: 'the day is clamped to 0..5 and the score to 0..100',
  stacking:
    'computed once in dailyFamiliarityGain, in the owner order: base, Insecure, personality terms, Confident, Affectionate, Playful, Adaptable, Resilient, Aloof, Fearful cap, clamp',
  authority,
  consumer: { file: famRules, fn },
  appliedBy: appliedBy ?? [fn === 'dailyFamiliarityGain' ? famService : famRules],
  previewBy: [],
  tests: [`backend/__tests__/${test}`],
  summary,
});

/** A switch-off or reveal rule of the foal trait ladder (first 21 days of life). */
const revealTerm = (id, { fn, file, setting, stateGate, formula, authority, test, summary }) => ({
  id,
  loop: 'foalTraitReveal',
  stateGate: stateGate ?? 'active',
  boundary: 'nightly trait reveal: one evaluated day of life at a time (runNightlyTraitReveal)',
  formula,
  cap: 'days of life 1..21 only (before age 3); never adds a roll the ladder would not make',
  stacking: 'applied once per evaluated day by applyTraitDay',
  authority,
  consumer: { file: file ?? revealEngine, fn, setting },
  appliedBy: [revealEngine],
  previewBy: [],
  tests: [`backend/__tests__/${test}`],
  summary,
});

const active = (...effects) => Object.freeze({ status: 'active', effects: Object.freeze(effects) });

const rows = {
  brave: active(
    showTerm('braveBoldShowBonus', {
      fn: 'bravePercent',
      file: 'braveAffinity.mjs',
      formula: '+3% where the temperament matrix marks Bold as good (+1), else 0',
      authority: ['Q-DESK-513'],
      test: 'braveSettlement.integration.test.mjs',
      summary: 'Ridden shows: +3% in disciplines where a Bold temperament is good.',
      // GET /competition/disciplines lists Brave as beneficial exactly where
      // braveFavorsDiscipline holds, the scorer's own test (rules/showTraitRules.mjs).
      advertisedBy: [`${comp}/rules/disciplineConfig.mjs`],
    }),
    familiarityTerm('braveStaffFamiliarity', {
      fn: 'braveStaffPoints',
      formula: '+1 a day with an Energetic groom or a Daring rider',
      authority: ['Q-DESK-513'],
      test: 'braveStaffFamiliarity.integration.test.mjs',
      summary: 'Familiarity: +1 a day with Energetic grooms and Daring riders.',
    }),
    revealTerm('braveDesensitizationReveal', {
      fn: 'braveDesensitizingDay',
      setting: 'braveDesensitization',
      stateGate: 'carried',
      formula: 'a desensitizing groom activity day counts 2 groomed days toward revealing Brave',
      authority: ['Q-DESK-513'],
      test: 'braveDesensitizationReveal.integration.test.mjs',
      summary: 'Before age 3, desensitizing care counts double toward revealing Brave.',
    }),
  ),
  confident: active(
    familiarityTerm('confidentStaffClash', {
      fn: 'confidentClashPoints',
      formula: 'a negative personality total moves 1 point toward 0, never past it',
      authority: ['Q-DESK-513'],
      test: 'confidentStaffFamiliarity.integration.test.mjs',
      summary: 'Familiarity: takes 1 point off any staff personality clash.',
    }),
    showTerm('confidentNervousComposure', {
      fn: 'confidentTemperamentPercent',
      file: 'confidentComposure.mjs',
      formula: "a Nervous horse's negative temperament term becomes 0; no term of its own",
      authority: ['Q-DESK-513'],
      test: 'confidentSettlement.integration.test.mjs',
      summary: 'Ridden shows: cancels the Nervous temperament penalty.',
      // Named in GET /competition/disciplines by rules/showTraitRules.mjs, from this rule's own
      // discipline test (Q-DESK-599).
      advertisedBy: [`${comp}/rules/disciplineConfig.mjs`],
    }),
    revealTerm('confidentInsecureSwitchOff', {
      fn: 'applyActiveTraitSwitchOff',
      file: 'backend/modules/traits/rules/activeTraitSwitchOff.mjs',
      setting: 'activeTraitSwitchOff',
      formula: 'a day of life that ends with Confident active switches an active Insecure off',
      authority: ['Q-DESK-513'],
      test: 'insecureSwitchOff.integration.test.mjs',
      summary: 'Before age 3, an active Confident switches Insecure off.',
    }),
  ),
  outgoing: Object.freeze({
    status: 'informational',
    reason:
      "No live effect. Equoria-wmriz's wording (+3.0 points in Conformation and Parade) conflicts with Q-DESK-450 and Q-DESK-463 (2026-12-07: Conformation and Parade classes never use a horse's traits), so it needs an owner ruling before anything is built; nothing may advertise an effect meanwhile.",
    pendingBead: 'Equoria-wmriz',
    effects: Object.freeze([]),
  }),
  affectionate: active(
    familiarityTerm('affectionateDailyFamiliarity', {
      fn: 'dailyFamiliarityGain',
      formula:
        '+2 a day with each assigned groom, rider or trainer (groom only on Groom horse days)',
      authority: ['Q-DESK-513', 'Q-DESK-445'],
      test: 'affectionateTrait.integration.test.mjs',
      summary: 'Familiarity: +2 a day with every assigned groom, rider and trainer.',
    }),
  ),
  resilient: active(
    showTerm('resilientPenaltyCancel', {
      fn: 'resilientCancellation',
      file: 'resilientCancellation.mjs',
      formula: 'cancels the largest negative trait term of the entry (ties to the lowest trait id)',
      authority: ['Q-DESK-513'],
      test: 'resilientSettlement.integration.test.mjs',
      summary: 'Ridden shows: cancels one negative trait penalty.',
      // Named in GET /competition/disciplines by rules/showTraitRules.mjs, from this rule's own
      // percent function (Equoria-i1t2k, Q-DESK-599).
      advertisedBy: [`${comp}/rules/disciplineConfig.mjs`],
    }),
    familiarityTerm('resilientStaffClash', {
      fn: 'dailyFamiliarityGain',
      formula:
        'a personality clash with a Strict groom or a Competitive rider or trainer becomes 0',
      authority: ['Q-DESK-513'],
      test: 'resilientStaffFamiliarity.integration.test.mjs',
      summary: 'Familiarity: no clash from Strict grooms or Competitive riders and trainers.',
    }),
  ),
  fearful: active(
    showTerm('fearfulRiderShowPenalty', {
      fn: 'fearfulPercent',
      file: 'fearfulRiderPenalty.mjs',
      formula: '-3% when the entry rider is Daring or Competitive',
      authority: ['Q-DESK-513'],
      test: 'fearfulSettlement.integration.test.mjs',
      summary: 'Ridden shows: -3% with a Daring or Competitive rider.',
      // Named in GET /competition/disciplines by rules/showTraitRules.mjs, from this rule's own
      // percent function (Equoria-i1t2k, Q-DESK-599).
      advertisedBy: [`${comp}/rules/disciplineConfig.mjs`],
    }),
    familiarityTerm('fearfulRiderClash', {
      fn: 'staffPersonalityCompatibility',
      formula: '-1 a day with a Daring or Competitive rider',
      authority: ['Q-DESK-445'],
      test: 'fearfulStaffFamiliarity.integration.test.mjs',
      summary: 'Familiarity: -1 a day with Daring and Competitive riders.',
    }),
    familiarityTerm('fearfulGroomClashCap', {
      fn: 'dailyFamiliarityGain',
      formula: 'a groom day that still ends as a clash gains at most +1',
      authority: ['Q-DESK-513'],
      test: 'fearfulStaffFamiliarity.integration.test.mjs',
      summary: 'Familiarity: a clashing groom day gains at most +1.',
    }),
    revealTerm('fearfulGroomCareSwitchOff', {
      fn: 'groomCareSwitchOffDay',
      setting: 'groomCareSwitchOff',
      formula: 'only Gentle or Patient groom days count toward switching it off',
      authority: ['Q-DESK-513'],
      test: 'fearfulGentleCareSwitchOff.integration.test.mjs',
      summary: 'Before age 3, Gentle or Patient grooms can switch it off.',
    }),
  ),
  insecure: active(
    familiarityTerm('insecureFirstWeekBase', {
      fn: 'dailyFamiliarityGain',
      formula: 'base +1 instead of +2 for the first 7 days with any new staff member',
      authority: ['Q-DESK-513', 'Q-DESK-445'],
      test: 'insecureStaffFamiliarity.integration.test.mjs',
      summary: 'Familiarity: base +1 instead of +2 for the first week with new staff.',
    }),
    showTerm('insecureRiderShowPenalty', {
      fn: 'insecurePercent',
      file: 'insecureRiderPenalty.mjs',
      formula: '-3% when the entry rider is Daring or Competitive',
      authority: ['Q-DESK-513'],
      test: 'insecureSettlement.integration.test.mjs',
      summary: 'Ridden shows: -3% with a Daring or Competitive rider.',
      // Named in GET /competition/disciplines by rules/showTraitRules.mjs, from this rule's own
      // percent function (Equoria-i1t2k, Q-DESK-599).
      advertisedBy: [`${comp}/rules/disciplineConfig.mjs`],
    }),
    familiarityTerm('insecureRiderClash', {
      fn: 'staffPersonalityCompatibility',
      formula: '-1 a day with a Daring or Competitive rider',
      authority: ['Q-DESK-445'],
      test: 'insecureStaffFamiliarity.integration.test.mjs',
      summary: 'Familiarity: -1 a day with Daring and Competitive riders.',
    }),
    revealTerm('insecureGroomCareSwitchOff', {
      fn: 'groomCareSwitchOffDay',
      setting: 'groomCareSwitchOff',
      formula:
        'only Gentle or Patient groom days and Encouraging or Patient trainer days count toward switching it off; a day with both counts once',
      authority: ['Q-DESK-513', 'BF-07-PART1', 'Q-DESK-594'],
      test: 'insecureSwitchOff.integration.test.mjs',
      summary:
        'Before age 3, Gentle or Patient grooms and Encouraging or Patient trainers can switch it off.',
    }),
  ),
  aloof: active(
    familiarityTerm('aloofNeutralPersonality', {
      fn: 'dailyFamiliarityGain',
      formula: 'every staff-personality term of the day becomes 0; base and other trait terms stay',
      authority: ['Q-DESK-513', 'Q-DESK-445', 'Q-DESK-507'],
      test: 'aloofStaffFamiliarity.integration.test.mjs',
      summary: 'Familiarity: staff personalities never raise or lower it.',
    }),
  ),
  fragile: active(
    showTerm('fragileStrenuousShowPenalty', {
      fn: 'fragilePercent',
      file: 'fragilePenalty.mjs',
      formula:
        '-1% in Reining, Cutting, Barrel Racing, Roping, Team Penning, Rodeo, Eventing, Show Jumping, Polo, Cross Country, Racing and Steeplechase',
      authority: ['Equoria-t2qhe (owner trait message 2026-12-02)'],
      test: 'resilientSettlement.integration.test.mjs',
      summary: 'Ridden shows: -1% in the twelve most strenuous disciplines.',
      // Named in GET /competition/disciplines by rules/showTraitRules.mjs, from this rule's own
      // discipline test (Q-DESK-599).
      advertisedBy: [`${comp}/rules/disciplineConfig.mjs`],
    }),
  ),
  skittish: active(
    familiarityTerm('skittishStaffFamiliarity', {
      fn: 'skittishStaffPoints',
      formula: '-1 a day with an Energetic groom or a Daring rider, +1 with a Patient groom',
      authority: ['Q-DESK-513'],
      test: 'skittishStaffFamiliarity.integration.test.mjs',
      summary: 'Familiarity: -1 with Energetic grooms and Daring riders, +1 with Patient grooms.',
    }),
    showTerm('skittishStartleShowPenalty', {
      fn: 'skittishPercent',
      file: 'skittishStartlePenalty.mjs',
      formula: 'a 20% chance of -5% in each ridden entry (one startle roll per entry)',
      authority: ['Q-DESK-513'],
      test: 'skittishSettlement.integration.test.mjs',
      summary: 'Ridden shows: a 20% chance of -5% in each entry.',
      // Named in GET /competition/disciplines by rules/showTraitRules.mjs, from this rule's own
      // percent function (Equoria-i1t2k, Q-DESK-599).
      advertisedBy: [`${comp}/rules/disciplineConfig.mjs`],
    }),
    revealTerm('skittishGroomCareSwitchOff', {
      fn: 'groomCareSwitchOffDay',
      setting: 'groomCareSwitchOff',
      formula: 'only Patient groom days count toward switching it off',
      authority: ['Q-DESK-513'],
      test: 'skittishPatientCareSwitchOff.integration.test.mjs',
      summary: 'Before age 3, Patient grooms can switch it off.',
    }),
  ),
  eagerLearner: active({
    id: 'eagerLearnerTrainingBonus',
    loop: 'weeklyTraining',
    stateGate: 'active',
    boundary: 'a completed weekly training session, inside its transaction (trainingSessionTx)',
    formula: '+6 to the trained discipline instead of +5',
    cap: 'once per completed session; refused, duplicate or cooldown-blocked sessions grant nothing',
    stacking: 'adds to the flat base once; Focused is a separate stat gain',
    authority: ['Q-3E'],
    consumer: {
      file: 'backend/modules/training/services/eagerLearnerTraining.mjs',
      fn: 'disciplineGainBreakdown',
    },
    appliedBy: [trainingTx],
    previewBy: ['backend/modules/training/controllers/trainingController.mjs'],
    tests: ['backend/modules/training/__tests__/eagerLearnerTraining.integration.test.mjs'],
    summary: 'Training: +6 to the discipline instead of +5.',
  }),
  peopleTrusting: active(
    familiarityTerm('peopleTrustingNewStaffStart', {
      fn: 'startingFamiliarityScore',
      formula: 'a brand-new groom, rider or trainer pair starts at 5 instead of 0',
      authority: ['Q-DESK-513'],
      test: 'peopleTrustingTrait.integration.test.mjs',
      summary: 'Familiarity: a new groom, rider or trainer starts at 5.',
      appliedBy: [famService],
    }),
  ),
  adaptable: active(
    familiarityTerm('adaptableRiderTransfer', {
      fn: 'startingFamiliarityScore',
      formula:
        'a new rider starts at 10 when any earlier rider pair reached 80 (the larger start applies)',
      authority: ['Q-DESK-445'],
      test: 'adaptableTrait.integration.test.mjs',
      summary: 'Familiarity: a new rider starts at 10 after a rider pair reached 80.',
      appliedBy: [famService],
    }),
    familiarityTerm('adaptableClashMitigation', {
      fn: 'dailyFamiliarityGain',
      formula: 'a day that ends as a personality clash gets 1 point back, never a bonus',
      authority: ['Q-DESK-445', 'Q-DESK-506'],
      test: 'adaptableTrait.integration.test.mjs',
      summary: 'Familiarity: an incompatible staff penalty is 1 point smaller.',
    }),
  ),
  heart: active({
    id: 'heartLuckFloor',
    loop: 'riddenShowScoring',
    stateGate: 'active',
    boundary: 'nightly show settlement: scoreShowEntries, one entry at a time',
    formula: 'effective luck = max(5, rolled luck); the roll stays 1..10',
    cap: 'never above the 10% ceiling; tie-break re-rolls keep the plain 1..10 (Q-DESK-461)',
    stacking: 'replaces the luck term once per entry; adds no term of its own',
    authority: ['Equoria-bahlm (owner trait message 2026-12-02)', 'Q-DESK-461'],
    consumer: { file: scoring, fn: 'effectiveLuckPercent' },
    appliedBy: [scoring],
    previewBy: [showTraitRules],
    // Named in GET /competition/disciplines by rules/showTraitRules.mjs, from the scorer's own
    // luck-floor function (Equoria-i1t2k, Q-DESK-599).
    advertisedBy: [`${comp}/rules/disciplineConfig.mjs`, `${comp}/rules/showTraitRules.mjs`],
    tests: [`${comp}/__tests__/heartSettlement.integration.test.mjs`],
    summary: 'Ridden shows: luck is never below +5%.',
  }),
  focused: active({
    id: 'focusedStatGain',
    loop: 'weeklyTraining',
    stateGate: 'active',
    boundary: 'a completed weekly training session, inside its transaction (trainingSessionTx)',
    formula: '+2 to one of the trained discipline’s three scoring stats, chosen uniformly',
    cap: 'once per completed session; stats are uncapped (owner ruling 2026-10-07)',
    stacking: 'separate from the discipline gain; Eager Learner does not change it',
    authority: ['Q-3E'],
    consumer: {
      file: 'backend/modules/training/services/focusedTraining.mjs',
      fn: 'focusedStatGain',
    },
    appliedBy: [trainingTx],
    previewBy: [],
    tests: ['backend/modules/training/__tests__/focusedTraining.integration.test.mjs'],
    summary: 'Training: +2 to one of the discipline’s scoring stats.',
  }),
  excitable: active(
    showTerm('excitableCalmDisciplinePenalty', {
      fn: 'excitablePercent',
      file: 'excitablePenalty.mjs',
      formula:
        '-3% in Western Pleasure, Cutting, Roping, Hunter, Endurance, Eventing, Dressage, Vaulting, Combined Driving, Gymkhana and Pleasure Driving',
      authority: ['Q-DESK-444'],
      test: 'excitableSettlement.integration.test.mjs',
      summary: 'Ridden shows: -3% in eleven calm or precise disciplines.',
      // Named in GET /competition/disciplines by rules/showTraitRules.mjs, from this rule's own
      // discipline test (Q-DESK-599).
      advertisedBy: [`${comp}/rules/disciplineConfig.mjs`],
    }),
    familiarityTerm('excitableEnergeticGroom', {
      fn: 'excitableGroomPoints',
      formula: '-1 a day with an Energetic groom',
      authority: ['Q-DESK-444', 'Q-DESK-506', 'Q-DESK-507'],
      test: 'excitableGroomFamiliarity.integration.test.mjs',
      summary: 'Familiarity: -1 a day with Energetic grooms.',
    }),
  ),
  curious: active(
    revealTerm('curiousRevealBoost', {
      fn: 'curiousLiftsToday',
      setting: 'curiousBoost',
      formula:
        'on an Environment Exploration or Showground Exposure day, one other eligible carried positive trait rolls 35% instead of 25%',
      authority: ['Q-DESK-444', 'Q-DESK-465'],
      test: 'curiousExplorationBoost.integration.test.mjs',
      summary: 'Before age 3, exploration days give another positive trait a better reveal chance.',
    }),
  ),
  playful: active(
    familiarityTerm('playfulEnrichmentFamiliarity', {
      fn: 'playfulGroomPoints',
      formula: '+1 a day with its groom on a foal enrichment day',
      authority: ['Q-DESK-444'],
      test: 'playfulGroomFamiliarity.integration.test.mjs',
      summary: 'Familiarity: +1 with its groom on foal enrichment days.',
    }),
  ),
  biddable: active(
    showTerm('biddableWillingShowBonus', {
      fn: 'biddablePercent',
      file: 'biddableAffinity.mjs',
      formula: '+3% where the temperament matrix marks Willing as good (+1), else 0',
      authority: ['Q-DESK-444'],
      test: 'biddableSettlement.integration.test.mjs',
      summary: 'Ridden shows: +3% in disciplines where a Willing temperament is good.',
      // Named in GET /competition/disciplines by rules/showTraitRules.mjs, from this rule's own
      // discipline test (Q-DESK-599).
      advertisedBy: [`${comp}/rules/disciplineConfig.mjs`],
    }),
  ),
  competitive: active(
    showTerm('competitiveRiderShowBonus', {
      fn: 'competitivePercent',
      file: 'competitiveRiderSynergy.mjs',
      formula: '+3% when the entry rider is Competitive',
      authority: ['Q-DESK-444'],
      test: 'competitiveSettlement.integration.test.mjs',
      summary: 'Ridden shows: +3% with a Competitive rider.',
      // Named in GET /competition/disciplines by rules/showTraitRules.mjs, from this rule's own
      // percent function (Equoria-i1t2k, Q-DESK-599).
      advertisedBy: [`${comp}/rules/disciplineConfig.mjs`],
    }),
  ),
};

/**
 * Consumers that read any active trait rather than one trait's own effect. They act only on
 * active traits too, and the parity check holds them to the same live-consumer rule.
 */
export const sharedTraitConsumers = Object.freeze([
  Object.freeze({
    id: 'riderGrowthTraitItems',
    loop: 'riddenShowScoring',
    stateGate: 'active',
    boundary: 'nightly show settlement: scoreShowEntries, one entry at a time',
    formula:
      "a rider's growth item naming a horse trait adds or takes its flat points when that trait is active",
    authority: ['q331'],
    consumer: { file: 'backend/constants/staffGrowth.mjs', fn: 'riderGrowthPoints' },
    appliedBy: [scoring],
    previewBy: [],
    tests: [`${comp}/__tests__/riderGrowthItemPoints.integration.test.mjs`],
  }),
]);

/** The matrix, in roster order. Frozen. */
export const traitEffectMatrix = Object.freeze(
  Object.fromEntries(traitRosterIds.map(trait => [trait, rows[trait]])),
);

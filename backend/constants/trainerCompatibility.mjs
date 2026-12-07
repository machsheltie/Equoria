/**
 * Trainer personality × horse temperament compatibility: the one matrix.
 *
 * Its only reader is the horse–trainer familiarity rule (Equoria-40uae, owner
 * ruling Q-DESK-445: personality ±1 a day), in
 * backend/modules/horses/services/staffFamiliarityRules.mjs, which uses only the
 * SIGN of a cell. It came from backend/modules/trainers/services/trainerModifiers.mjs,
 * whose percentage training modifier was retired (Equoria-2yb2b.1): ordinary
 * training stays a flat +5 and nothing here touches it. It lives in constants so
 * the horses module can read it without importing the trainers module.
 *
 * Decimals in [−0.04, +0.04]; only the sign is read. Unlisted (valid) pairs = 0.
 * Every cell is explicit — NO wildcard sentinel — so an unknown key can never leak
 * a value. Owner ruling 2026-10-21: Driven keeps Playful's cells; Willing (eager to
 * please, takes instruction well) fits encouraging and technical trainers.
 */
export const trainerCompatibility = Object.freeze({
  focused: Object.freeze({ Driven: 0.03, Spirited: 0.02, Reactive: 0.02, Lazy: -0.02 }),
  encouraging: Object.freeze({
    Nervous: 0.04,
    Willing: 0.04,
    Lazy: 0.03,
    Driven: 0.02,
    Aggressive: -0.02,
  }),
  technical: Object.freeze({
    Calm: 0.03,
    Willing: 0.03,
    Steady: 0.03,
    Independent: 0.02,
    Reactive: -0.03,
    Nervous: -0.02,
  }),
  competitive: Object.freeze({
    Bold: 0.04,
    Spirited: 0.03,
    Aggressive: 0.02,
    Nervous: -0.04, // the PRD-06 §3 worked example
    Reactive: -0.02,
  }),
  patient: Object.freeze({ Stubborn: 0.04, Nervous: 0.03, Reactive: 0.03, Aggressive: 0.02 }),
});

export default trainerCompatibility;

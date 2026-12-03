/**
 * Trainer personality × horse temperament compatibility: the one matrix.
 *
 * Moved here unchanged from backend/modules/trainers/services/trainerModifiers.mjs
 * (Equoria-40uae), which imports and re-exports it. Two readers use it:
 *   - computeTrainerModifiers (trainers module), its original consumer;
 *   - the horse–trainer familiarity rules (horses module,
 *     staffFamiliarityRules.mjs), which use only the SIGN of a cell. The trainers
 *     module imports the horses barrel, so the horses module cannot import the
 *     trainers barrel back without a module cycle; a shared constant is the
 *     no-duplication way for both to read the same cells.
 *
 * Decimals in [−0.04, +0.04]. Unlisted (valid) pairs = 0. Every cell is explicit —
 * NO wildcard sentinel — so an unknown key can never leak a value. Focused tests
 * pin every cell and the defensive unknown-key behavior. Owner ruling 2026-10-21:
 * Driven keeps Playful's cells; Willing (eager to please, takes instruction well)
 * fits encouraging and technical trainers.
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

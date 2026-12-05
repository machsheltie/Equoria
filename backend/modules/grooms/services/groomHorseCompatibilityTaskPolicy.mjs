/**
 * Groom/horse compatibility task policy (Equoria-q4uem.3).
 *
 * The single owner of which task types the compatibility feature accepts and how
 * each groom personality is weighted for each task. The route validator, the
 * GET /compatibility/config `taskTypes` list and the scorer's task modifier all
 * read this object, so they cannot drift apart.
 *
 * The legacy weights follow the known aliases for gentle and patient. Strict has
 * no legacy weight. coatCheck, tyingPractice and earlyTouch remain neutral for
 * all personalities.
 *
 * The 8 tasks are a subset of the canonical foal task lists in
 * config/groomConfig.mjs (enrichment + foal grooming, 12 tasks); gentleTouch,
 * feedingAssistance, environmentExploration and maneTailGrooming have no
 * compatibility weighting and are not accepted here.
 */

import { groomPersonalityValues } from '../../../constants/schema.mjs';
import { ValidationError } from '../../../errors/index.mjs';

const NEUTRAL = Object.freeze({ gentle: 1, energetic: 1, patient: 1, strict: 1 });

export const groomHorseCompatibilityTaskPolicy = Object.freeze({
  trustBuilding: Object.freeze({ gentle: 1.3, patient: 1.1, energetic: 0.8, strict: 1 }),
  desensitization: Object.freeze({ energetic: 1.1, gentle: 1.2, patient: 0.9, strict: 1 }),
  hoofHandling: Object.freeze({ patient: 1.2, gentle: 1.1, energetic: 0.8, strict: 1 }),
  showgroundExposure: Object.freeze({ energetic: 1.2, gentle: 0.9, patient: 1, strict: 1 }),
  spongeBath: Object.freeze({ gentle: 1.2, patient: 1.3, energetic: 0.9, strict: 1 }),
  coatCheck: NEUTRAL,
  tyingPractice: NEUTRAL,
  earlyTouch: NEUTRAL,
});

export const groomHorseCompatibilityTaskTypes = Object.freeze(
  Object.keys(groomHorseCompatibilityTaskPolicy),
);

export const groomHorseCompatibilityPersonalities = groomPersonalityValues;

/** Throws a ValidationError (400) unless `taskType` is one of groomHorseCompatibilityTaskTypes. */
export function assertCompatibilityTaskType(taskType) {
  if (!Object.hasOwn(groomHorseCompatibilityTaskPolicy, taskType)) {
    throw new ValidationError(
      `Unsupported compatibility task type: ${taskType}`,
      'taskType',
      taskType,
    );
  }
}

/** The task modifier for a groom personality; throws a ValidationError (400) for an unsupported task or personality. */
export function getTaskCompatibilityModifier(taskType, personality) {
  assertCompatibilityTaskType(taskType);
  const byPersonality = groomHorseCompatibilityTaskPolicy[taskType];
  if (!Object.hasOwn(byPersonality, personality)) {
    throw new ValidationError(
      `Unsupported groom personality: ${personality}`,
      'personality',
      personality,
    );
  }
  return byPersonality[personality];
}

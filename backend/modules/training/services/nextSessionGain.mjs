/**
 * What the next training session will add to a discipline (Equoria-i6lbj, Equoria-dcpyc.10),
 * from the same two functions the training transaction uses: the base, +1 for an active
 * Eager Learner, +1 when the trainer's stars complete a point. A hidden or dormant trait is
 * inert and never shows. The training status and the training sheet both ask here.
 *
 * Pure arithmetic: no database.
 */
import { disciplineGainBreakdown } from './eagerLearnerTraining.mjs';
import { addTrainerStarGain } from './trainerStarGain.mjs';

// Owner ruling 2026-10-23 (Equoria-576c0.1): a weekly session adds +5 to the trained
// discipline. Later rulings add to it, never scale it: an active Eager Learner's +1, and
// 1 more now and then from a trainer with 2 or more stars (Q-DESK-974 A).
export const trainingDisciplineGain = 5;

/**
 * @param {unknown} epigeneticModifiers - the horse's stored trait lists
 * @param {{ starLevel: string, carry: number }|null} starShare - trainerStarShareFor's
 *   answer; null with no trainer, who then adds nothing
 * @returns {number} the whole gain; its parts are hidden from players
 */
export function nextSessionGain(epigeneticModifiers, starShare) {
  const gain = disciplineGainBreakdown(epigeneticModifiers, trainingDisciplineGain);
  return starShare ? addTrainerStarGain(gain, starShare).disciplineGain.total : gain.total;
}

/**
 * The public view of a breed's genetic profile (Equoria-9kakx).
 *
 * Owner ruling 2026-10-29 (q274): "the player gets to see the listed color name
 * and markings and temperament but none of the odds or genetics behind it ...
 * They get no color shade markings or temperament odds."
 * Owner ruling 2026-10-29 (q292): the breed stat bars come out of the new-player
 * breed picker. They were the only player-side reader of the profile's last
 * remaining key (`ratingProfiles`, the breed's conformation and gait ranges).
 *
 * `breeds.breedGeneticProfile` holds the breed's odds and ranges: alleleWeights,
 * allowedAlleles, disallowedCombinations, shadeBias, markingBias,
 * advancedMarkingsBias, booleanModifiersPrevalence, temperamentWeights,
 * starterStats and ratingProfiles. A player needs none of it, so
 * `withoutBreedOdds` removes the `breedGeneticProfile` key from every object
 * anywhere in a response body (whole breed rows joined onto horses, foals,
 * results, training).
 *
 * Copy-on-write (utils/copyOnWriteRewrite.mjs): the input is never mutated.
 * Pure: no database access.
 */
import { rewriteMatching } from './copyOnWriteRewrite.mjs';

const holdsProfile = node => Object.hasOwn(node, 'breedGeneticProfile');

function withoutProfileKey(node) {
  const { breedGeneticProfile: _dropped, ...rest } = node;
  return rest;
}

/**
 * `body` with `breedGeneticProfile` removed from every object (at any depth).
 *
 * @template T
 * @param {T} body
 * @returns {T}
 */
export function withoutBreedOdds(body) {
  return rewriteMatching(body, holdsProfile, withoutProfileKey);
}

/*
 * Genetics slice 4 (owner rulings q438, q440): a breed profile's
 * `appearanceTendencyMeans` (the breed averages of the hidden appearance
 * tendencies) and `pigmentPriorScores` (the sourced pigment-axis priors,
 * Equoria-8xxnf.23) and `hairPriorScores` (the sourced hair priors, Equoria-8xxnf.16)
 * stay inside the server for every viewer, the game admin included,
 * like each horse's own tendency record (publicGenotypeView.mjs).
 */
const holdsTendencyMeans = node =>
  holdsProfile(node) &&
  node.breedGeneticProfile !== null &&
  typeof node.breedGeneticProfile === 'object' &&
  !Array.isArray(node.breedGeneticProfile) &&
  (Object.hasOwn(node.breedGeneticProfile, 'appearanceTendencyMeans') ||
    Object.hasOwn(node.breedGeneticProfile, 'pigmentPriorScores') ||
    Object.hasOwn(node.breedGeneticProfile, 'hairPriorScores'));

function withoutTendencyMeansKey(node) {
  const {
    appearanceTendencyMeans: _droppedMeans,
    pigmentPriorScores: _droppedScores,
    hairPriorScores: _droppedHairScores,
    ...profile
  } = node.breedGeneticProfile;
  return { ...node, breedGeneticProfile: profile };
}

/**
 * `body` with `appearanceTendencyMeans`, `pigmentPriorScores` and `hairPriorScores` removed from every `breedGeneticProfile`
 * (at any depth); the rest of each profile is kept. What the game admin is sent.
 *
 * @template T
 * @param {T} body
 * @returns {T}
 */
export function withoutBreedTendencyMeans(body) {
  return rewriteMatching(body, holdsTendencyMeans, withoutTendencyMeansKey);
}

/**
 * The public view of a horse's colour genotype (Equoria-2wdp8, Equoria-9kakx).
 *
 * Owner ruling 2026-10-26 (q72): colour genetics stay hidden until the owner
 * pays the vet for Genetic Testing. Owner ruling 2026-10-28 (q164): the data
 * the game sends a player hides anything that could be used to find loopholes.
 * Owner ruling 2026-10-29 (q274): a player pays the vet to get THEIR horse's
 * colour genetics profile, and that is the only way colour genetics are revealed.
 * Owner ruling 2026-10-29 (q294): the game admin (owner or admin role) sees all
 * colour genetics, tested or not. Moderators and players are unchanged.
 *
 * Many routes send whole horse rows (the ownership middleware loads every
 * column; nested sire/dam rows travel with them), and every one of them carries
 * `colorGenotype`.
 *   - `withoutUntestedGenotype` drops that key from every object in a response
 *     body that is not itself marked `colorGeneticsTested: true`, so a row whose
 *     test flag was not selected is held back too (fails closed).
 *   - `withoutHiddenGenotype` (what the response guard runs) sends the game
 *     admin (owner or admin role; never a moderator) every genotype, tested or
 *     not. For anyone else it drops an untested genotype, and a tested one
 *     unless the viewer owns that horse. Ownership is read from the row's `userId`,
 *     or, for a row without one, from the horse the request's ownership check
 *     verified (`horseId`/`id` equal to it). Anything else is held back.
 *
 * Equoria-k02ad: the stored `phenotype` is a working record for the game
 * (foaling and marking inheritance read it). `withoutHiddenGenotype` sends
 * anyone but the game admin a named list of its appearance fields
 * (`visiblePhenotypeKeys`): what names or draws the horse. A key added to the
 * record later stays on the server until it is added to that list. This does
 * not depend on the vet's test: the tested owner has the genotype itself.
 *
 * Genetics slice 2 (Equoria-8xxnf): `appearanceGenome`, the phased genome
 * stored beside `colorGenotype`, is internal. Genetics slice 4 (owner rulings
 * q419, q440): `appearanceTendencies`, the horse's hidden inherited appearance
 * tendencies, are internal too. `withoutInternalAppearanceRecords` drops both
 * from every object for every viewer, the game admin included, and
 * `withoutHiddenGenotype` applies it first.
 *
 * Copy-on-write (utils/copyOnWriteRewrite.mjs): the input is never mutated.
 * Pure: no database access.
 */
import { isPlainObject, rewriteMatching } from '../../../utils/copyOnWriteRewrite.mjs';

const holdsGenotype = node => Object.hasOwn(node, 'colorGenotype');

const holdsInternalAppearanceRecord = node =>
  Object.hasOwn(node, 'appearanceGenome') || Object.hasOwn(node, 'appearanceTendencies');

/** The phenotype fields that name or draw a horse, and all a player is sent of it. */
const visiblePhenotypeKeys = Object.freeze([
  'colorName',
  'shade',
  'faceMarking',
  'legMarkings',
  'advancedMarkings',
  'modifiers',
]);

const holdsHiddenPhenotype = node =>
  Object.hasOwn(node, 'phenotype') &&
  node.phenotype !== null &&
  (!isPlainObject(node.phenotype) ||
    Object.keys(node.phenotype).some(key => !visiblePhenotypeKeys.includes(key)));

/** The visible fields the record has; null for a value that is not a record. */
function visiblePhenotype(phenotype) {
  if (!isPlainObject(phenotype)) {
    return null;
  }
  return Object.fromEntries(
    visiblePhenotypeKeys
      .filter(key => Object.hasOwn(phenotype, key))
      .map(key => [key, phenotype[key]]),
  );
}

function withoutInternalAppearanceKeys(node) {
  const { appearanceGenome: _genome, appearanceTendencies: _tendencies, ...rest } = node;
  return rest;
}

/**
 * `body` with `appearanceGenome` and `appearanceTendencies` removed from every
 * object, at any depth.
 *
 * @template T
 * @param {T} body
 * @returns {T}
 */
export function withoutInternalAppearanceRecords(body) {
  return rewriteMatching(body, holdsInternalAppearanceRecord, withoutInternalAppearanceKeys);
}

function withoutGenotypeKey(node) {
  const { colorGenotype: _dropped, ...rest } = node;
  return rest;
}

/**
 * `body` with `colorGenotype` removed from every object (at any depth) not
 * marked `colorGeneticsTested: true`.
 *
 * @template T
 * @param {T} body
 * @returns {T}
 */
export function withoutUntestedGenotype(body) {
  return rewriteMatching(
    body,
    node => holdsGenotype(node) && node.colorGeneticsTested !== true,
    withoutGenotypeKey,
  );
}

/**
 * Whether a viewer who is not the game admin may see this row's (tested) genotype.
 *
 * @param {object} node
 * @param {{ userId?: string|null, isAdmin?: boolean, ownedHorseId?: number|null }} viewer
 */
function viewerOwns(node, viewer) {
  if (Object.hasOwn(node, 'userId')) {
    return (
      typeof viewer.userId === 'string' && viewer.userId !== '' && node.userId === viewer.userId
    );
  }
  const owned = viewer.ownedHorseId;
  return Number.isInteger(owned) && (node.horseId === owned || node.id === owned);
}

/**
 * `body` without `appearanceGenome` or `appearanceTendencies` anywhere, and with `colorGenotype` removed
 * from every object (at any depth) unless the viewer is the game admin, or the row is marked `colorGeneticsTested: true`
 * AND the viewer owns the horse. For anyone but the game admin every `phenotype` holds only its visible fields.
 *
 * @template T
 * @param {T} body
 * @param {{ userId?: string|null, isAdmin?: boolean, ownedHorseId?: number|null }} [viewer]
 * @returns {T}
 */
export function withoutHiddenGenotype(body, viewer = {}) {
  const sendable = withoutInternalAppearanceRecords(body);
  if (viewer.isAdmin === true) {
    return sendable;
  }
  const holdsHiddenGenotype = node =>
    holdsGenotype(node) && (node.colorGeneticsTested !== true || !viewerOwns(node, viewer));
  return rewriteMatching(
    sendable,
    node => holdsHiddenGenotype(node) || holdsHiddenPhenotype(node),
    node => {
      const row = holdsHiddenGenotype(node) ? withoutGenotypeKey(node) : node;
      return holdsHiddenPhenotype(row)
        ? { ...row, phenotype: visiblePhenotype(row.phenotype) }
        : row;
    },
  );
}

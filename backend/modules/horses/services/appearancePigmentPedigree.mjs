/**
 * appearancePigmentPedigree.mjs
 *
 * Wright's inbreeding coefficient from a fetched pedigree graph, split out of
 * the pigment model file (Equoria-8xxnf.23) to keep that file under the
 * source size limit. Dark with the pigment model (Q-GEN-CUTOVER): pure, no
 * database access, and nothing on a live colour path imports it.
 */

const maxPedigreeDepth = 64;

function coancestry(graph, a, b, memo, depth) {
  if (!a || !b || depth > maxPedigreeDepth) {
    return 0;
  }
  if (a === b) {
    const node = graph.get(a);
    const own =
      node?.sireId && node?.damId ? coancestry(graph, node.sireId, node.damId, memo, depth + 1) : 0;
    return 0.5 * (1 + own);
  }
  // A foal is always created after its parents, so the larger id is never an
  // ancestor of the smaller one: recurse through the larger id's parents.
  const older = Math.min(a, b);
  const younger = Math.max(a, b);
  const key = `${older}:${younger}`;
  if (memo.has(key)) {
    return memo.get(key);
  }
  const node = graph.get(younger);
  const value = node
    ? 0.5 *
      (coancestry(graph, older, node.sireId, memo, depth + 1) +
        coancestry(graph, older, node.damId, memo, depth + 1))
    : 0;
  memo.set(key, value);
  return value;
}

/**
 * Wright's inbreeding coefficient of a horse from a fetched pedigree graph
 * (`Map<id, { sireId, damId }>`). Ancestors outside the graph count as
 * unrelated founders, so a shallow graph can only under-estimate it.
 *
 * @param {Map<number, { sireId: number|null, damId: number|null }>} graph
 * @param {number} horseId
 * @returns {number}
 */
export function pedigreeInbreeding(graph, horseId) {
  if (!(graph instanceof Map)) {
    return 0;
  }
  const node = graph.get(horseId);
  if (!node?.sireId || !node?.damId) {
    return 0;
  }
  return coancestry(graph, node.sireId, node.damId, new Map(), 0);
}

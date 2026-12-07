/**
 * appearanceGenomeCopyCapacity.mjs
 *
 * Copy capacity and copy-assignment search for appearanceGenome.mjs validation
 * (genetics master spec §3, Equoria-8xxnf slice 1). Split out of
 * appearanceGenome.mjs unchanged so that module keeps its schema documentation
 * under the file-size cap. Pure functions, no Prisma. Not wired into the game.
 */

import { getVariant } from './appearanceVariantRegistry.mjs';

/** Over-full sets (2+) of mutually exclusive variants; a set stops growing once over 1-2 copies. */
function overfullCliques(variantIds, conflicts, dosage, limit) {
  const found = [];
  const extend = (clique, total, candidates) => {
    if (clique.length >= 2 && total > limit) {
      found.push({ clique, total });
      return;
    }
    candidates.forEach((v, i) => {
      if (clique.every(c => conflicts(c, v))) {
        extend([...clique, v], total + dosage.get(v), candidates.slice(i + 1));
      }
    });
  };
  extend([], 0, variantIds);
  return found;
}

/** Per-variant and joint capacity: each copy holds at most one of a mutually exclusive set. */
export function checkCapacity(chromosomeId, dosage, limit, conflicts, errors) {
  for (const [variantId, total] of dosage) {
    if (total > limit) {
      errors.push({
        code: 'dosageExceedsCopies',
        chromosome: chromosomeId,
        variantId,
        dosage: total,
        copies: limit,
      });
    }
  }
  for (const { clique, total } of overfullCliques([...dosage.keys()], conflicts, dosage, limit)) {
    errors.push({
      code: 'jointSiteCapacityExceeded',
      chromosome: chromosomeId,
      variantIds: clique,
      dosage: total,
      copies: limit,
    });
  }
}

function copyChoices(limit, dosage) {
  if (dosage === 1) {
    return Array.from({ length: limit }, (_, i) => [i]);
  }
  return dosage === 2 && limit === 2 ? [[0, 1]] : [];
}

/**
 * Whether the unphased calls can be placed on the copies around the phased
 * calls already there: no copy holds a variant twice or two variants that may
 * not share a copy, and (when requireCis) no copy, phased calls included, ends
 * up holding half of a required cis haplotype. Only calls that conflict with,
 * or require, another present variant can fail, so only they are searched.
 */
export function hasCopyAssignment(
  copySets,
  unphasedDosage,
  present,
  conflicts,
  requireCis,
  registry,
) {
  const constrained = id =>
    getVariant(id, registry).requiresCisWith.length > 0 ||
    [...present].some(other => other !== id && conflicts(id, other));
  const calls = [...unphasedDosage].filter(([id]) => constrained(id)).sort((a, b) => b[1] - a[1]);
  const placed = copySets.map(() => []);
  const fits = (copyIndex, id) => {
    const onCopy = [...copySets[copyIndex], ...placed[copyIndex]];
    return !onCopy.includes(id) && onCopy.every(other => !conflicts(other, id));
  };
  const cisComplete = () =>
    copySets.every((phased, i) => {
      const onCopy = [...phased, ...placed[i]];
      return onCopy.every(id =>
        getVariant(id, registry).requiresCisWith.every(partner => onCopy.includes(partner)),
      );
    });
  const search = index => {
    if (index === calls.length) {
      return !requireCis || cisComplete();
    }
    const [id, dosage] = calls[index];
    for (const choice of copyChoices(copySets.length, dosage)) {
      if (choice.every(c => fits(c, id))) {
        choice.forEach(c => placed[c].push(id));
        const found = search(index + 1);
        choice.forEach(c => placed[c].pop());
        if (found) {
          return true;
        }
      }
    }
    return false;
  };
  return search(0);
}

/**
 * Tells breeds apart by the genes of one new horse (Equoria-dklvd.1).
 *
 * Two breeds can carry the same genes with other chances, so many draws give both the same horse. A test that asks for such
 * a horse can not see that a request used another breed's profile. Here the draws are worked out that no other breed of the
 * list answers with the same genes. Give every breed of the game, not only the ones a test asks for: a breed left out can
 * answer like an asked one (the Arabian like the Kurdish horse).
 *
 * A gene is picked in the order in which the profile holds its pairs, so give the very profiles the horses are made from. For
 * horses made from the database those are the database rows: a seed file holds the same pairs in another order.
 */
import { coreLoci, generateGenotype } from '../services/genotypeGenerationService.mjs';
import { allelePairKey } from '../services/allelePairRules.mjs';

/** The genes the real generator gives for these draws, one for each core locus; 'n/Cr' and 'Cr/n' are the same pair. */
export function genesFrom(profile, draws) {
  let next = 0;
  const genotype = generateGenotype(profile, () => draws[next++] ?? 0);
  return coreLoci.map(locus => allelePairKey(genotype[locus]));
}

/** A draw in each stretch between two places where some profile changes from one pair to the next. */
function drawsBetweenEdges(profiles, locus) {
  const edges = profiles.flatMap(profile => {
    let sum = 0;
    return Object.values(profile.alleleWeights[locus]).map(weight => (sum += weight));
  });
  const sorted = [0, ...edges, 1].sort((a, b) => a - b);
  return sorted
    .slice(1)
    .map((edge, i) => [sorted[i], edge])
    .filter(([low, high]) => high - low > 1e-6)
    .map(([low, high]) => (low + high) / 2);
}

/**
 * For each asked breed the lists of draws that together tell it from all the others in { name: profile }: every other breed
 * gives other genes for at least one list. Throws when another breed has the same chances for every gene.
 */
export function drawsThatTellApart(profilesByName, asked = Object.keys(profilesByName)) {
  const names = Object.keys(profilesByName);
  const profiles = Object.values(profilesByName);
  // For each locus every draw worth trying, with the pair each breed answers it with.
  const answers = coreLoci.map((_, at) =>
    drawsBetweenEdges(profiles, coreLoci[at]).map(draw => ({
      draw,
      pairs: profiles.map(
        profile =>
          genesFrom(
            profile,
            coreLoci.map(() => draw),
          )[at],
      ),
    })),
  );
  return Object.fromEntries(
    asked.map(name => {
      const own = names.indexOf(name);
      const lists = [];
      let same = names.map((_, i) => i).filter(i => i !== own);
      while (same.length > 0) {
        const before = same.length;
        const draws = answers.map(tries => {
          const left = tries.map(({ pairs }) => same.filter(i => pairs[i] === pairs[own]));
          const best = left.reduce((b, rest, i) => (rest.length < left[b].length ? i : b), 0);
          same = left[best];
          return tries[best].draw;
        });
        if (same.length === before) {
          throw new Error(`${name} has the same chances as ${same.map(i => names[i]).join(', ')}`);
        }
        lists.push(draws);
      }
      return [name, lists];
    }),
  );
}

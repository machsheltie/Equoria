/**
 * Whether the game reads a stored allele pair for what it says: it knows both halves, and the horse looks as with the usual
 * spelling of the same pair. Real converters and the real look of a horse, no copy of their lists (Equoria-bbxnj).
 */
import { canonicalAllelePair } from '../services/allelePairRules.mjs';
import {
  fromLegacyColorGenotype,
  isKnownLegacyPair,
  legacyLocusKeys,
  toLegacyColorGenotype,
} from '../services/legacyColorGenotypeConversion.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';

// Horses on which every gene can be seen: red and black, with and without a cream, a snowdrop and a sunshine.
const onlookers = ['e/e', 'E/E'].flatMap(red =>
  [{}, { Cr_Cream: 'Cr/n' }, { Sdp_Snowdrop: 'sdp/n', Sun_Sunshine: 'sun/n' }].map(more => ({
    E_Extension: red,
    A_Agouti: 'A/A',
    ...more,
  })),
);

/** The same pair in the spelling that the game itself writes. */
export const usualSpelling = (locus, pair) => {
  const { genotype } = toLegacyColorGenotype(fromLegacyColorGenotype({ [locus]: pair }).genome);
  return canonicalAllelePair(locus, genotype[locus]);
};

export const isRead = (locus, pair) => {
  if (!legacyLocusKeys.includes(locus)) {
    return /^[^/\s]+\/[^/\s]+$/.test(pair);
  }
  if (!isKnownLegacyPair(locus, pair)) {
    return false;
  }
  const usual = usualSpelling(locus, pair);
  return onlookers.every(horse => {
    const looks = text => calculatePhenotype({ ...horse, [locus]: text }, null, () => 0.5);
    return JSON.stringify(looks(pair)) === JSON.stringify(looks(usual));
  });
};

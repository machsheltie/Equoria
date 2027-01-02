/**
 * The genes of a Welara foal with a parent that has no genes stored (Equoria-fyw3w): they are rolled like those of a new horse
 * of its own breed. One constant draw near the end of every list shows a lost breed profile, which a seeded roll would not: a
 * horse of no breed can look like a Welara by chance.
 */

/** The pair that one draw picks at every gene, walking the weights of this very profile in the order it holds them. */
export const pairsPickedAt = (profile, draw) =>
  Object.fromEntries(
    Object.entries(profile.alleleWeights).map(([locus, weights]) => {
      let total = 0;
      const picked = Object.entries(weights).find(([, weight]) => {
        total += weight;
        return weight > 0 && draw <= total;
      });
      return [locus, picked[0]];
    }),
  );

/** Genes of which a Welara has the plain pair alone, whatever the order, and a horse of no breed a carrier pair at 0.998. */
export const plainPairsOfWelara = {
  Ch_Champagne: 'n/n',
  TO_Tobiano: 'to/to',
  O_FrameOvero: 'n/n',
  SB1_Sabino1: 'n/n',
  SW_SplashWhite: 'n/n',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
  Prl_Pearl: 'n/n',
};

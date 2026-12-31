/**
 * The names a horse may have when no Cream or other dilution but Dun is in its genes (Equoria-dklvd.3).
 *
 * A test that only collects names, or only counts shares, does not see a horse that got the name of another one. So every
 * horse a loop names is checked against its own genes here. The rules are typed, not taken from the namer under test.
 */
const familyNames = {
  bay: ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'],
  wildBay: ['Wild Bay'],
  sealBrown: ['Standard', 'Dark', 'Light', 'Black', 'Mahogany', 'Chocolate'].map(
    shade => `${shade} Seal Brown`,
  ),
  black: ['Nonfading Black', 'Fading Black'],
  chestnut: ['Standard', 'Red', 'Light', 'Golden', 'Dark', 'Liver'].map(
    shade => `${shade} Chestnut`,
  ),
};
const greyNames = ['Dapple', 'Light Dapple', 'Steel', 'Rose', 'White', 'Fleabitten'].map(
  shade => `${shade} Grey`,
);
/** By base color: the name with Dun, with Roan, and with both. */
const modifiedNames = {
  bay: ['Bay Dun', 'Bay Roan', 'Bay Dun Roan'],
  wildBay: ['Bay Dun', 'Bay Roan', 'Bay Dun Roan'],
  sealBrown: ['Seal Dun', 'Seal Brown Roan', 'Seal Brown Roan'],
  black: ['Grulla', 'Blue Roan', 'Grulla Roan'],
  chestnut: ['Red Dun', 'Red Roan', 'Red Dun Roan'],
};

/** Genes that would give other names: a horse with one of them is not for this check. */
const plainPairs = {
  Cr_Cream: 'n/n',
  Prl_Pearl: 'n/n',
  Z_Silver: 'n/n',
  Ch_Champagne: 'n/n',
  LP_LeopardComplex: 'lp/lp',
  MFSD12_Mushroom: 'N/N',
  BR1_Brindle1: 'n/n',
  EDXW: 'n/n',
  Sdp_Snowdrop: 'n/n',
  Sun_Sunshine: 'n/n',
};

const has = (pair, allele) => pair.split('/').includes(allele);

/** The base color of these genes: 'bay', 'wildBay', 'sealBrown', 'black' or 'chestnut'. */
export function plainBaseOf({ E_Extension, A_Agouti }) {
  if (E_Extension === 'e/e') {
    return 'chestnut';
  }
  if (has(A_Agouti, 'A+')) {
    return 'wildBay';
  }
  if (has(A_Agouti, 'A')) {
    return 'bay';
  }
  return has(A_Agouti, 'At') ? 'sealBrown' : 'black';
}

/** Every name these genes may have. */
export function plainNamesFor(genotype) {
  for (const [locus, plain] of Object.entries(plainPairs)) {
    if ((genotype[locus] ?? plain) !== plain) {
      throw new Error(`not a plain coat: ${locus} ${genotype[locus]}`);
    }
  }
  const white = genotype.W_DominantWhite;
  if (white === 'W4/w') {
    return ['Dominant White'];
  }
  if (white !== 'w/w') {
    throw new Error(`not a plain coat: W_DominantWhite ${white}`);
  }
  if (has(genotype.G_Gray, 'G')) {
    return greyNames;
  }
  const base = plainBaseOf(genotype);
  const [withDun, withRoan, withBoth] = modifiedNames[base];
  const roan = has(genotype.Rn_Roan, 'Rn');
  if (has(genotype.D_Dun, 'D')) {
    return [roan ? withBoth : withDun];
  }
  return roan ? [withRoan] : familyNames[base];
}

/** Adds the horse to `wrong` (a Set) when its genes do not give this name. */
export function noteWrongPlainName(wrong, genotype, name) {
  if (!plainNamesFor(genotype).includes(name)) {
    const { E_Extension, A_Agouti, D_Dun, Rn_Roan, G_Gray, W_DominantWhite } = genotype;
    wrong.add(
      `${[E_Extension, A_Agouti, D_Dun, Rn_Roan, G_Gray, W_DominantWhite].join(' ')}: ${name}`,
    );
  }
}

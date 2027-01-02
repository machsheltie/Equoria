/**
 * What the last migration of the two W20 copies changes, per breed and gene, read by
 * foalColorsSoldMigrations.integration.test.mjs (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors).
 * Old contract: a new horse has at most one copy. New contract: a few of those that had one have two; no more horses carry it.
 * The values are typed here, not read from the breed files.
 */
/** `one` is the new weight of a single copy, `two` the weight of the new pair, which comes last. */
const alsoTwo = (allowed, weights, one, two) => ({
  before: { allowed, weights },
  after: {
    allowed: [...new Set([...allowed, ...Object.keys(two)])],
    weights: { ...weights, ...one, ...two },
  },
});
const rareW20 = {
  W_DominantWhite: alsoTwo(
    ['w/w', 'W20/w'],
    { 'w/w': 0.995, 'W20/w': 0.005 },
    { 'W20/w': 0.004 },
    { 'W20/W20': 0.001 },
  ),
};
const rareCream = {
  Cr_Cream: alsoTwo(
    ['n/n', 'n/Cr'],
    { 'n/n': 0.995, 'n/Cr': 0.005 },
    { 'n/Cr': 0.004 },
    { 'Cr/Cr': 0.001 },
  ),
};
/** The last 19 breeds with W20, and what else only their foals could have. */
export const doubleW20InTheOthers = {
  'American Indian Horse': {
    W_DominantWhite: alsoTwo(
      ['w/w', 'W20/w', 'W20/W20'],
      { 'w/w': 0.995, 'W20/w': 0.005 },
      { 'W20/w': 0.004 },
      { 'W20/W20': 0.001 },
    ),
    SW_SplashWhite: alsoTwo(
      ['n/n', 'SW1/n', 'SW1/SW1', 'SW2/n', 'SW2/SW2'],
      { 'n/n': 0.92, 'SW1/n': 0.05, 'SW2/n': 0.03 },
      { 'SW1/n': 0.049 },
      { 'SW1/SW1': 0.001 },
    ),
  },
  'American Paint Horse': {
    W_DominantWhite: alsoTwo(
      ['w/w', 'W10/w', 'W22/w', 'W20/w', 'W20/W20'],
      { 'w/w': 0.941, 'W10/w': 0.004, 'W22/w': 0.005, 'W20/w': 0.05 },
      { 'W20/w': 0.049 },
      { 'W20/W20': 0.001 },
    ),
    SW_SplashWhite: alsoTwo(
      ['n/n', 'SW1/n', 'SW1/SW1', 'SW2/n', 'SW2/SW2', 'SW3/n', 'SW5/n', 'SW6/n'],
      { 'n/n': 0.835, 'SW1/n': 0.1, 'SW2/n': 0.05, 'SW3/n': 0.005, 'SW5/n': 0.005, 'SW6/n': 0.005 },
      { 'SW1/n': 0.0974 },
      { 'SW1/SW1': 0.0026 },
    ),
  },
  'American Quarter Horse': {
    W_DominantWhite: alsoTwo(
      ['w/w', 'W10/w', 'W22/w', 'W20/w', 'W20/W20'],
      { 'w/w': 0.987, 'W10/w': 0.005, 'W22/w': 0.005, 'W20/w': 0.003 },
      { 'W20/w': 0.0024 },
      { 'W20/W20': 0.0006 },
    ),
    SW_SplashWhite: alsoTwo(
      ['n/n', 'SW1/n', 'SW1/SW1', 'SW2/n', 'SW3/n', 'SW6/n'],
      { 'n/n': 0.955, 'SW1/n': 0.03, 'SW2/n': 0.005, 'SW3/n': 0.005, 'SW6/n': 0.005 },
      { 'SW1/n': 0.029 },
      { 'SW1/SW1': 0.001 },
    ),
  },
  'American Saddlebred': {
    W_DominantWhite: alsoTwo(
      ['w/w', 'W20/w', 'W20/W20', 'W22/w'],
      { 'w/w': 0.99, 'W20/w': 0.01 },
      { 'W20/w': 0.009 },
      { 'W20/W20': 0.001 },
    ),
    SW_SplashWhite: alsoTwo(
      ['n/n', 'SW1/n', 'SW1/SW1'],
      { 'n/n': 0.97, 'SW1/n': 0.03 },
      { 'SW1/n': 0.029 },
      { 'SW1/SW1': 0.001 },
    ),
  },
  'American Warmblood': {
    W_DominantWhite: alsoTwo(
      ['w/w', 'W20/w', 'W20/W20', 'W22/w'],
      { 'w/w': 0.992, 'W20/w': 0.004, 'W22/w': 0.004 },
      { 'W20/w': 0.0032 },
      { 'W20/W20': 0.0008 },
    ),
    SW_SplashWhite: alsoTwo(
      ['n/n', 'SW1/n', 'SW1/SW1', 'SW2/n', 'SW2/SW2'],
      { 'n/n': 0.93, 'SW1/n': 0.05, 'SW2/n': 0.02 },
      { 'SW1/n': 0.049 },
      { 'SW1/SW1': 0.001 },
    ),
    LP_LeopardComplex: alsoTwo(
      ['lp/lp', 'LP/lp'],
      { 'lp/lp': 0.995, 'LP/lp': 0.005 },
      { 'LP/lp': 0.004 },
      { 'LP/LP': 0.001 },
    ),
  },
  Arabian: {
    W_DominantWhite: alsoTwo(
      ['w/w', 'W3/w', 'W20/w'],
      { 'w/w': 0.9733, 'W3/w': 0.002, 'W20/w': 0.0247 },
      { 'W20/w': 0.0237 },
      { 'W20/W20': 0.001 },
    ),
  },
  Clydesdale: {
    W_DominantWhite: alsoTwo(
      ['w/w', 'W20/w', 'W20/W20'],
      { 'w/w': 0.99, 'W20/w': 0.01, 'W20/W20': 0 },
      { 'W20/w': 0.009 },
      { 'W20/W20': 0.001 },
    ),
  },
  Finnhorse: {
    W_DominantWhite: alsoTwo(
      ['w/w', 'W20/w', 'W20/W20'],
      { 'w/w': 0.995, 'W20/w': 0.005, 'W20/W20': 0 },
      { 'W20/w': 0.004 },
      { 'W20/W20': 0.001 },
    ),
    SW_SplashWhite: alsoTwo(
      ['n/n', 'SW1/n', 'SW1/SW1'],
      { 'n/n': 0.97, 'SW1/n': 0.03 },
      { 'SW1/n': 0.029 },
      { 'SW1/SW1': 0.001 },
    ),
    Cr_Cream: alsoTwo(
      ['n/n', 'n/Cr'],
      { 'n/n': 0.97, 'n/Cr': 0.03 },
      { 'n/Cr': 0.029 },
      { 'Cr/Cr': 0.001 },
    ),
  },
  'Hanoverian horse': rareW20,
  Lipizzan: {
    ...rareW20,
    SW_SplashWhite: alsoTwo(
      ['n/n', 'SW2/n'],
      { 'n/n': 0.995, 'SW2/n': 0.005 },
      { 'SW2/n': 0.004 },
      { 'SW2/SW2': 0.001 },
    ),
    ...rareCream,
  },
  'Menorquín horse': rareW20,
  Mustang: {
    ...rareW20,
    SW_SplashWhite: alsoTwo(
      ['n/n', 'SW1/n', 'SW1/SW1'],
      { 'n/n': 0.98, 'SW1/n': 0.02 },
      { 'SW1/n': 0.019 },
      { 'SW1/SW1': 0.001 },
    ),
    LP_LeopardComplex: alsoTwo(
      ['lp/lp', 'LP/lp'],
      { 'lp/lp': 0.97, 'LP/lp': 0.03 },
      { 'LP/lp': 0.029 },
      { 'LP/LP': 0.001 },
    ),
    Prl_Pearl: alsoTwo(
      ['n/n', 'n/prl'],
      { 'n/n': 0.99, 'n/prl': 0.01 },
      { 'n/prl': 0.009 },
      { 'prl/prl': 0.001 },
    ),
  },
  'Pony Of The Americas': {
    ...rareW20,
    Cr_Cream: alsoTwo(
      ['n/n', 'n/Cr'],
      { 'n/n': 0.88, 'n/Cr': 0.12 },
      { 'n/Cr': 0.1162 },
      { 'Cr/Cr': 0.0038 },
    ),
  },
  Quarab: {
    W_DominantWhite: alsoTwo(
      ['w/w', 'W10/w', 'W22/w', 'W20/w', 'W20/W20', 'W3/w'],
      { 'w/w': 0.98, 'W3/w': 0.005, 'W10/w': 0.005, 'W22/w': 0.005, 'W20/w': 0.005, 'W20/W20': 0 },
      { 'W20/w': 0.004 },
      { 'W20/W20': 0.001 },
    ),
    SW_SplashWhite: alsoTwo(
      ['n/n', 'SW1/n', 'SW1/SW1', 'SW2/n', 'SW3/n', 'SW6/n'],
      { 'n/n': 0.98, 'SW1/n': 0.005, 'SW2/n': 0.005, 'SW3/n': 0.005, 'SW6/n': 0.005, 'SW1/SW1': 0 },
      { 'SW1/n': 0.004 },
      { 'SW1/SW1': 0.001 },
    ),
    Cr_Cream: alsoTwo(
      ['n/n', 'n/Cr', 'Cr/Cr'],
      { 'n/n': 0.89, 'n/Cr': 0.11, 'Cr/Cr': 0 },
      { 'n/Cr': 0.1068 },
      { 'Cr/Cr': 0.0032 },
    ),
    Prl_Pearl: alsoTwo(
      ['n/n', 'n/prl', 'prl/prl', 'cr/prl'],
      { 'n/n': 0.995, 'n/prl': 0.005, 'prl/prl': 0, 'cr/prl': 0 },
      { 'n/prl': 0.004 },
      { 'prl/prl': 0.001 },
    ),
  },
  'Rocky Mountain': rareW20,
  'Shetland pony': {
    ...rareW20,
    SW_SplashWhite: alsoTwo(
      ['n/n', 'SW1/n'],
      { 'n/n': 0.995, 'SW1/n': 0.005 },
      { 'SW1/n': 0.004 },
      { 'SW1/SW1': 0.001 },
    ),
  },
  Standardbred: { ...rareW20, ...rareCream },
  'Tennessee Walking Horse': rareW20,
  'Vyatka horse': { ...rareW20, ...rareCream },
};

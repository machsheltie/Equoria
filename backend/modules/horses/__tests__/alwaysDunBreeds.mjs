/**
 * What the migration of the three always-dun breeds changes, per breed and gene, read by
 * foalColorsSoldMigrations.integration.test.mjs (Equoria-dklvd.2 and Equoria-dklvd.4; owner rulings 2026-12-30,
 * chat-1230-no-foal-only-colors, Q-DESK-1308 B, Q-DESK-1320 and Q-DESK-1327). Old contract: new horses are always dun, but
 * their foals could be born without Dun. New contract: no foal of these breeds may have a pair without Dun, and the double
 * Creams of the Fjord horse and the Red Dun of the Sorraia are sold too. The values are typed here, not read from the files.
 *
 * `banned` is the list of pairs no foal may have; null means that the breed has no list for the gene.
 */
const noFoalWithoutDun = {
  before: { banned: null },
  after: { banned: ['nd1/nd1', 'nd1/nd2', 'nd2/nd2'] },
};
const extensionPairs = ['e/e', 'E/e', 'E/E'];
const agoutiPairs = [
  'a/a',
  'A/a',
  'A/A',
  'A/At',
  'At/At',
  'At/a',
  'A+/A+',
  'A+/a',
  'A+/A',
  'A+/At',
];

export const alwaysDunBreeds = {
  'Fjord horse': {
    Cr_Cream: {
      before: { allowed: ['n/n', 'n/Cr'], weights: { 'n/n': 0.92, 'n/Cr': 0.08 } },
      after: {
        allowed: ['n/n', 'n/Cr', 'Cr/Cr'],
        weights: { 'n/n': 0.92, 'n/Cr': 0.0783, 'Cr/Cr': 0.0017 },
      },
    },
    D_Dun: noFoalWithoutDun,
  },
  Konik: {
    A_Agouti: {
      before: {
        allowed: agoutiPairs,
        weights: {
          'a/a': 0.85,
          'A/a': 0.095,
          'A/A': 0.019,
          'A/At': 0.0096,
          'At/At': 0.0012,
          'At/a': 0.024,
          'A+/A': 0.0002,
          'A+/a': 0.001,
        },
      },
      after: {
        allowed: agoutiPairs,
        weights: {
          'a/a': 0.9,
          'A/a': 0.0079,
          'A/A': 0.057,
          'A/At': 0.0288,
          'At/At': 0.0036,
          'At/a': 0.002,
          'A+/A': 0.0006,
          'A+/a': 0.0001,
        },
      },
    },
    D_Dun: noFoalWithoutDun,
  },
  Sorraia: {
    E_Extension: {
      before: { allowed: extensionPairs, weights: { 'e/e': 0, 'E/e': 0.35, 'E/E': 0.65 } },
      after: { allowed: extensionPairs, weights: { 'e/e': 0.005, 'E/e': 0.345, 'E/E': 0.65 } },
    },
    D_Dun: noFoalWithoutDun,
  },
};

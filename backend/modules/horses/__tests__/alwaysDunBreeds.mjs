/**
 * What the migration of the two always-dun breeds changes, per breed and gene, read by
 * foalColorsSoldMigrations.integration.test.mjs (Equoria-dklvd.2 and Equoria-dklvd.4). Old contract: new horses are always
 * dun, but their foals could be born without Dun. New contract: no foal of these breeds may have a pair without Dun. For the
 * Konik that is owner ruling Q-DESK-1320, with its new shares; for the Fjord horse it is inferred from Q-DESK-760 and the
 * breed evidence (see its breed file), and its double Creams are sold too (owner ruling Q-DESK-1308 B). The values are typed
 * here, not read from the files.
 *
 * `banned` is the list of pairs no foal may have; null means that the breed has no list for the gene.
 */
const noFoalWithoutDun = {
  before: { banned: null },
  after: { banned: ['nd1/nd1', 'nd1/nd2', 'nd2/nd2'] },
};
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
};

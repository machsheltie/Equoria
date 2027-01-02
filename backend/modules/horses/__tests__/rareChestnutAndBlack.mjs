/**
 * What the migration of rare chestnut and black changes, per breed and gene, read by
 * foalColorsSoldMigrations.integration.test.mjs (Equoria-dklvd.2; owner rulings Q-DESK-1327 and 2026-12-30,
 * chat-1230-no-foal-only-colors). Old contract: new horses only carry the gene, so its color comes in foals only. New
 * contract: a few new horses have the color. The values are typed here, not read from the breed files.
 */
export const rareChestnutAndBlack = {
  Auvergne: {
    E_Extension: {
      before: { allowed: ['E/e', 'E/E'], weights: { 'E/e': 0.38, 'E/E': 0.62 } },
      after: {
        allowed: ['E/e', 'E/E', 'e/e'],
        weights: { 'E/e': 0.375, 'E/E': 0.62, 'e/e': 0.005 },
      },
    },
    A_Agouti: {
      before: {
        allowed: ['A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/A', 'A+/a', 'A+/At'],
        weights: {
          'A/a': 0.3722,
          'A/A': 0.3358,
          'A/At': 0.1696,
          'At/At': 0.0212,
          'At/a': 0.094,
          'A+/A': 0.0034,
          'A+/a': 0.0038,
        },
      },
      after: {
        allowed: ['A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/A', 'A+/a', 'A+/At', 'a/a'],
        weights: {
          'A/a': 0.3703,
          'A/A': 0.3341,
          'A/At': 0.1688,
          'At/At': 0.0211,
          'At/a': 0.0935,
          'A+/A': 0.0034,
          'A+/a': 0.0038,
          'a/a': 0.005,
        },
      },
    },
  },
  Bardigiano: {
    E_Extension: {
      before: { allowed: ['E/e', 'E/E'], weights: { 'E/e': 0.38, 'E/E': 0.62 } },
      after: {
        allowed: ['E/e', 'E/E', 'e/e'],
        weights: { 'E/e': 0.375, 'E/E': 0.62, 'e/e': 0.005 },
      },
    },
  },
  'Burguete horse': {
    A_Agouti: {
      before: {
        allowed: ['A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/a', 'A+/A', 'A+/At'],
        weights: {
          'A/a': 0.4454,
          'A/A': 0.2772,
          'A/At': 0.14,
          'At/At': 0.0175,
          'At/a': 0.1125,
          'A+/A': 0.0028,
          'A+/a': 0.0046,
        },
      },
      after: {
        allowed: ['A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/a', 'A+/A', 'A+/At', 'a/a'],
        weights: {
          'A/a': 0.4432,
          'A/A': 0.2758,
          'A/At': 0.1393,
          'At/At': 0.0174,
          'At/a': 0.1119,
          'A+/A': 0.0028,
          'A+/a': 0.0046,
          'a/a': 0.005,
        },
      },
    },
  },
  Castillonnais: {
    E_Extension: {
      before: { allowed: ['e/e', 'E/e', 'E/E'], weights: { 'E/e': 0.3814, 'E/E': 0.6186 } },
      after: {
        allowed: ['e/e', 'E/e', 'E/E'],
        weights: { 'E/e': 0.3764, 'E/E': 0.6186, 'e/e': 0.005 },
      },
    },
    A_Agouti: {
      before: {
        allowed: ['a/a', 'A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/a', 'A+/A', 'A+/At'],
        weights: {
          'A/a': 0.396,
          'A/A': 0.3168,
          'A/At': 0.16,
          'At/At': 0.02,
          'At/a': 0.1,
          'A+/A': 0.0032,
          'A+/a': 0.004,
        },
      },
      after: {
        allowed: ['a/a', 'A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/a', 'A+/A', 'A+/At'],
        weights: {
          'A/a': 0.394,
          'A/A': 0.3152,
          'A/At': 0.1592,
          'At/At': 0.0199,
          'At/a': 0.0995,
          'A+/A': 0.0032,
          'A+/a': 0.004,
          'a/a': 0.005,
        },
      },
    },
  },
  'Exmoor pony': {
    E_Extension: {
      before: { allowed: ['E/e', 'E/E'], weights: { 'E/e': 0.1, 'E/E': 0.9 } },
      after: {
        allowed: ['E/e', 'E/E', 'e/e'],
        weights: { 'E/e': 0.095, 'E/E': 0.9, 'e/e': 0.005 },
      },
    },
    A_Agouti: {
      before: {
        allowed: ['A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/A', 'A+/a', 'A+/At'],
        weights: {
          'A/a': 0.0792,
          'A/A': 0.5702,
          'A/At': 0.288,
          'At/At': 0.036,
          'At/a': 0.02,
          'A+/A': 0.0058,
          'A+/a': 0.0008,
        },
      },
      after: {
        allowed: ['A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/A', 'A+/a', 'A+/At', 'a/a'],
        weights: {
          'A/a': 0.0788,
          'A/A': 0.5673,
          'A/At': 0.2866,
          'At/At': 0.0358,
          'At/a': 0.0199,
          'A+/A': 0.0058,
          'A+/a': 0.0008,
          'a/a': 0.005,
        },
      },
    },
  },
  Sanfratellano: {
    E_Extension: {
      before: { allowed: ['e/e', 'E/e', 'E/E'], weights: { 'e/e': 0, 'E/e': 0.25, 'E/E': 0.75 } },
      after: {
        allowed: ['e/e', 'E/e', 'E/E'],
        weights: { 'e/e': 0.005, 'E/e': 0.245, 'E/E': 0.75 },
      },
    },
  },
  Vlaamperd: {
    E_Extension: {
      before: { allowed: ['e/e', 'E/e', 'E/E'], weights: { 'e/e': 0, 'E/e': 0.2, 'E/E': 0.8 } },
      after: {
        allowed: ['e/e', 'E/e', 'E/E'],
        weights: { 'e/e': 0.005, 'E/e': 0.195, 'E/E': 0.8 },
      },
    },
  },
  'Yorkshire Coach Horse': {
    A_Agouti: {
      before: {
        allowed: ['A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/A', 'A+/a', 'A+/At'],
        weights: {
          'A/a': 0.495,
          'At/a': 0.125,
          'A/A': 0.2376,
          'A/At': 0.12,
          'At/At': 0.015,
          'A+/A': 0.0024,
          'A+/a': 0.005,
        },
      },
      after: {
        allowed: ['A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/A', 'A+/a', 'A+/At', 'a/a'],
        weights: {
          'A/a': 0.4925,
          'At/a': 0.1244,
          'A/A': 0.2364,
          'A/At': 0.1194,
          'At/At': 0.0149,
          'A+/A': 0.0024,
          'A+/a': 0.005,
          'a/a': 0.005,
        },
      },
    },
  },
};
/** The stored bay/black mean follows the Agouti weights; the other seven means stay. */
export const rareChestnutAndBlackMeans = { 'Yorkshire Coach Horse': { before: 532, after: 533 } };

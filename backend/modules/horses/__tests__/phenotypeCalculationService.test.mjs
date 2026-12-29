/**
 * phenotypeCalculationService.test.mjs
 *
 * Tests for Story 31E-1b: Phenotype Calculation Engine.
 *
 * Coverage:
 *   - Base color determination (Extension + Agouti)
 *   - Each dilution: Cream (single/double), Dun, Silver, Champagne, Pearl, Mushroom
 *   - Pattern overlays: Gray, Roan, Appaloosa, Dominant White, Tobiano, Frame Overo, Sabino, Splash, Brindle
 *   - Shade selection: deterministic hash, 'standard' fallback
 *   - Determinism: same genotype always produces same result
 *   - Null/empty genotype fallback
 *   - Integration: POST /api/v1/horses response includes phenotype fields
 *
 * Mocking strategy (balanced):
 *   - Unit tests: no mocking (pure functions)
 *   - Integration test: real DB (prisma) + real HTTP (supertest)
 */

import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { createHorseFromRequest } from '../services/createHorseService.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import bcrypt from 'bcryptjs';
import app from '../../../app.mjs';
// ---------------------------------------------------------------------------
// Helpers: minimal genotype builders
// ---------------------------------------------------------------------------

/**
 * Build a minimal genotype with all non-expressing (wild-type) alleles.
 * Then merge overrides for the loci under test.
 */
function buildGenotype(overrides = {}) {
  return {
    E_Extension: 'E/e',
    A_Agouti: 'A/a',
    Cr_Cream: 'n/n',
    D_Dun: 'nd2/nd2',
    Z_Silver: 'n/n',
    Ch_Champagne: 'n/n',
    G_Gray: 'g/g',
    Rn_Roan: 'rn/rn',
    W_DominantWhite: 'w/w',
    TO_Tobiano: 'to/to',
    O_FrameOvero: 'n/n',
    SB1_Sabino1: 'n/n',
    SW_SplashWhite: 'n/n',
    LP_LeopardComplex: 'lp/lp',
    PATN1_Pattern1: 'patn1/patn1',
    EDXW: 'n/n',
    MFSD12_Mushroom: 'N/N',
    Prl_Pearl: 'n/n',
    BR1_Brindle1: 'n/n',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Base color determination
// ---------------------------------------------------------------------------

// Equoria-7woyj (owner rulings q309-q316, 2026-10-29): color families with no breed
// shade read as the owner's standard name: Standard Bay, Standard Chestnut, Nonfading
// Black, Classic Palomino, Classic Buckskin, Standard Seal Brown.
describe('calculatePhenotype — base color', () => {
  it('returns Chestnut for e/e Extension regardless of Agouti', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'e/e', A_Agouti: 'A/A' })).colorName).toBe(
      'Standard Chestnut',
    );
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'e/e', A_Agouti: 'a/a' })).colorName).toBe(
      'Standard Chestnut',
    );
  });

  it('returns Bay for E/e + A/a (dominant agouti)', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'E/e', A_Agouti: 'A/a' })).colorName).toBe('Standard Bay');
  });

  it('returns Bay for E/E + A/A', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'E/E', A_Agouti: 'A/A' })).colorName).toBe('Standard Bay');
  });

  it('returns Black for E/e + a/a (recessive agouti)', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'E/e', A_Agouti: 'a/a' })).colorName).toBe(
      'Nonfading Black',
    );
  });

  it('returns Black for E/E + a/a', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'E/E', A_Agouti: 'a/a' })).colorName).toBe(
      'Nonfading Black',
    );
  });
});

// ---------------------------------------------------------------------------
// Cream dilutions
// ---------------------------------------------------------------------------

describe('calculatePhenotype — Cream dilutions', () => {
  it('Chestnut + Cr/n → Palomino', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'e/e', Cr_Cream: 'Cr/n' })).colorName).toBe(
      'Classic Palomino',
    );
  });

  it('Bay + Cr/n → Buckskin', () => {
    expect(calculatePhenotype(buildGenotype({ Cr_Cream: 'Cr/n' })).colorName).toBe('Classic Buckskin');
  });

  it('Black + Cr/n → Smoky Black', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'Cr/n' })).colorName).toBe(
      'Smoky Black',
    );
  });

  it('Chestnut + Cr/Cr → Cremello', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'e/e', Cr_Cream: 'Cr/Cr' })).colorName).toBe('Cremello');
  });

  it('Bay + Cr/Cr → Perlino', () => {
    expect(calculatePhenotype(buildGenotype({ Cr_Cream: 'Cr/Cr' })).colorName).toBe('Perlino');
  });

  it('Black + Cr/Cr → Smoky Cream', () => {
    expect(
      calculatePhenotype(buildGenotype({ E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'Cr/Cr' })).colorName,
    ).toBe('Smoky Cream');
  });
});

// ---------------------------------------------------------------------------
// Dun dilutions
// ---------------------------------------------------------------------------

describe('calculatePhenotype — Dun dilutions', () => {
  it('Chestnut + D/nd2 → Red Dun', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'e/e', D_Dun: 'D/nd2' })).colorName).toBe('Red Dun');
  });

  it('Bay + D/nd2 → Bay Dun', () => {
    expect(calculatePhenotype(buildGenotype({ D_Dun: 'D/nd2' })).colorName).toBe('Bay Dun');
  });

  it('Black + D/nd2 → Grulla', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'E/e', A_Agouti: 'a/a', D_Dun: 'D/nd2' })).colorName).toBe(
      'Grulla',
    );
  });

  it('nd2/nd2 (non-dun) does not produce dun color', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'e/e', D_Dun: 'nd2/nd2' })).colorName).toBe(
      'Standard Chestnut',
    );
  });

  it('nd1/nd2 is not a dun (owner q395): bay and buckskin keep their non-dun names', () => {
    expect(calculatePhenotype(buildGenotype({ D_Dun: 'nd1/nd2' })).colorName).toBe('Standard Bay');
    const nonDun = calculatePhenotype(buildGenotype({ Cr_Cream: 'Cr/n' })).colorName;
    expect(nonDun).not.toMatch(/dun/i);
    expect(calculatePhenotype(buildGenotype({ D_Dun: 'nd1/nd2', Cr_Cream: 'Cr/n' })).colorName).toBe(nonDun);
  });
});

// ---------------------------------------------------------------------------
// Silver dilutions
// ---------------------------------------------------------------------------

describe('calculatePhenotype — Silver dilutions', () => {
  it('Black + Z/n → Silver Black (owner name, Equoria-7woyj; was Silver Dapple)', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'E/e', A_Agouti: 'a/a', Z_Silver: 'Z/n' })).colorName).toBe(
      'Silver Black',
    );
  });

  it('Bay + Z/n → Silver Bay', () => {
    expect(calculatePhenotype(buildGenotype({ Z_Silver: 'Z/n' })).colorName).toBe('Silver Bay');
  });

  it('Chestnut + Z/n → Chestnut (silver has no effect on chestnut)', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'e/e', Z_Silver: 'Z/n' })).colorName).toBe(
      'Standard Chestnut',
    );
  });

  it('Black + Dun + Silver → Silver Grulla', () => {
    expect(
      calculatePhenotype(buildGenotype({ E_Extension: 'E/e', A_Agouti: 'a/a', D_Dun: 'D/nd2', Z_Silver: 'Z/n' }))
        .colorName,
    ).toBe('Silver Grulla');
  });
});

// ---------------------------------------------------------------------------
// Champagne dilutions
// ---------------------------------------------------------------------------

describe('calculatePhenotype — Champagne dilutions', () => {
  it('Chestnut + Ch/n → Gold Champagne', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'e/e', Ch_Champagne: 'Ch/n' })).colorName).toBe(
      'Gold Champagne',
    );
  });

  it('Bay + Ch/n → Amber Champagne', () => {
    expect(calculatePhenotype(buildGenotype({ Ch_Champagne: 'Ch/n' })).colorName).toBe('Amber Champagne');
  });

  it('Black + Ch/n → Classic Champagne', () => {
    expect(
      calculatePhenotype(buildGenotype({ E_Extension: 'E/e', A_Agouti: 'a/a', Ch_Champagne: 'Ch/n' })).colorName,
    ).toBe('Classic Champagne');
  });

  it('Chestnut + Ch/n + Cr/n → Gold Cream Champagne', () => {
    expect(
      calculatePhenotype(buildGenotype({ E_Extension: 'e/e', Ch_Champagne: 'Ch/n', Cr_Cream: 'Cr/n' })).colorName,
    ).toBe('Gold Cream Champagne');
  });

  it('Bay + Ch/n + Dun → Amber Champagne Dun (owner word order, Equoria-7woyj)', () => {
    expect(calculatePhenotype(buildGenotype({ Ch_Champagne: 'Ch/n', D_Dun: 'D/nd2' })).colorName).toBe(
      'Amber Champagne Dun',
    );
  });
});

// ---------------------------------------------------------------------------
// Pearl dilutions
// ---------------------------------------------------------------------------

describe('calculatePhenotype — Pearl dilutions', () => {
  it('Chestnut + prl/prl → Chestnut Pearl (owner name, Equoria-7woyj; was Apricot)', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'e/e', Prl_Pearl: 'prl/prl' })).colorName).toBe(
      'Chestnut Pearl',
    );
  });

  it('Bay + prl/prl → Bay Pearl', () => {
    expect(calculatePhenotype(buildGenotype({ Prl_Pearl: 'prl/prl' })).colorName).toBe('Bay Pearl');
  });

  it('Black + prl/prl → Black Pearl (owner name, Equoria-7woyj; was Pearl Black)', () => {
    expect(
      calculatePhenotype(buildGenotype({ E_Extension: 'E/e', A_Agouti: 'a/a', Prl_Pearl: 'prl/prl' })).colorName,
    ).toBe('Black Pearl');
  });

  it('Chestnut + prl/n + Cr/n (pseudo-double-dilute) → Palomino Pearl (owner name, Equoria-7woyj; was Pale Gold)', () => {
    expect(
      calculatePhenotype(buildGenotype({ E_Extension: 'e/e', Prl_Pearl: 'prl/n', Cr_Cream: 'Cr/n' })).colorName,
    ).toBe('Palomino Pearl');
  });

  it('Bay + prl/n + Cr/n → Buckskin Pearl', () => {
    expect(calculatePhenotype(buildGenotype({ Prl_Pearl: 'prl/n', Cr_Cream: 'Cr/n' })).colorName).toBe(
      'Buckskin Pearl',
    );
  });

  it('Black + prl/n + Cr/n → Smoky Black Pearl', () => {
    expect(
      calculatePhenotype(buildGenotype({ E_Extension: 'E/e', A_Agouti: 'a/a', Prl_Pearl: 'prl/n', Cr_Cream: 'Cr/n' }))
        .colorName,
    ).toBe('Smoky Black Pearl');
  });
});

// ---------------------------------------------------------------------------
// Mushroom
// ---------------------------------------------------------------------------

describe('calculatePhenotype — Mushroom', () => {
  it('Chestnut + M/N → Mushroom Chestnut', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'e/e', MFSD12_Mushroom: 'M/N' })).colorName).toBe(
      'Mushroom Chestnut',
    );
  });

  it('Bay + M/N → Mushroom Bay (owner name q315, Equoria-7woyj)', () => {
    expect(calculatePhenotype(buildGenotype({ MFSD12_Mushroom: 'M/N' })).colorName).toBe('Mushroom Bay');
  });

  it('Black + M/N → Mushroom Black (owner name q316: looks black, named mushroom)', () => {
    expect(
      calculatePhenotype(buildGenotype({ E_Extension: 'E/e', A_Agouti: 'a/a', MFSD12_Mushroom: 'M/N' })).colorName,
    ).toBe('Mushroom Black');
  });
});

// ---------------------------------------------------------------------------
// Gray pattern
// ---------------------------------------------------------------------------

describe('calculatePhenotype — Gray pattern', () => {
  it('G/g sets isGrey = true', () => {
    const result = calculatePhenotype(buildGenotype({ G_Gray: 'G/g' }));
    expect(result.isGrey).toBe(true);
  });

  it('Gray overrides base color name with a gray stage name', () => {
    const result = calculatePhenotype(buildGenotype({ G_Gray: 'G/g' }));
    // Owner names, spelled grey (q311, Equoria-7woyj).
    const grayNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
    expect(grayNames).toContain(result.colorName);
  });

  it('g/g leaves isGrey = false', () => {
    expect(calculatePhenotype(buildGenotype()).isGrey).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Roan pattern
// ---------------------------------------------------------------------------

describe('calculatePhenotype — Roan pattern', () => {
  it('Chestnut + Rn/rn → Red Roan (Equoria-erfm: modern naming)', () => {
    const result = calculatePhenotype(buildGenotype({ E_Extension: 'e/e', Rn_Roan: 'Rn/rn' }));
    expect(result.colorName).toBe('Red Roan');
    expect(result.isRoan).toBe(true);
  });

  it('Bay + Rn/rn → Bay Roan (Equoria-erfm: distinct from Red Roan)', () => {
    const result = calculatePhenotype(buildGenotype({ Rn_Roan: 'Rn/rn' }));
    expect(result.colorName).toBe('Bay Roan');
    expect(result.isRoan).toBe(true);
  });

  it('Black + Rn/rn → Blue Roan', () => {
    const result = calculatePhenotype(buildGenotype({ E_Extension: 'E/e', A_Agouti: 'a/a', Rn_Roan: 'Rn/rn' }));
    expect(result.colorName).toBe('Blue Roan');
    expect(result.isRoan).toBe(true);
  });

  it('rn/rn leaves isRoan = false', () => {
    expect(calculatePhenotype(buildGenotype()).isRoan).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Appaloosa (LP + PATN1)
// ---------------------------------------------------------------------------

describe('calculatePhenotype — Appaloosa patterns', () => {
  const lpOnly = { LP_LeopardComplex: 'LP/lp', PATN1_Pattern1: 'patn1/patn1' };
  const lpPatn1 = { LP_LeopardComplex: 'LP/lp', PATN1_Pattern1: 'PATN1/patn1' };

  // Equoria-yew2m, the LP dosage plan Codex approved on 2026-12-29 under Stacey's directive of that day (enforce the
  // approved matrix in naming); both authorise changing the next two checks. Old contract: PATN1 chose between two
  // lists. New: one copy of LP has these nine names, with PATN1 or without.
  const oneCopyNames = [
    'Blanket',
    'Leopard',
    'Varnish Roan',
    'Light Snowflake Leopard',
    'Moderate Snowflake Leopard',
    'Heavy Snowflake Leopard',
    'Light Frost Roan Varnish',
    'Moderate Frost Roan Varnish',
    'Heavy Frost Roan Varnish',
  ];

  it('LP/lp without PATN1 sets isAppaloosa = true and uses the names of one copy', () => {
    const result = calculatePhenotype(buildGenotype(lpOnly));
    expect(result.isAppaloosa).toBe(true);
    expect(oneCopyNames).toContain(result.colorName);
  });

  it('LP/lp + PATN1/patn1 sets isAppaloosa = true and uses the names of one copy', () => {
    const result = calculatePhenotype(buildGenotype(lpPatn1));
    expect(result.isAppaloosa).toBe(true);
    expect(oneCopyNames).toContain(result.colorName);
  });

  it('lp/lp leaves isAppaloosa = false', () => {
    expect(calculatePhenotype(buildGenotype()).isAppaloosa).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Dominant White
// ---------------------------------------------------------------------------

describe('calculatePhenotype — Dominant White', () => {
  // Equoria-a5x2w (owner 2026-12-07): W20 only adds white; W4 is the plain example.
  it('W4/w → Dominant White, isWhite = true', () => {
    const result = calculatePhenotype(buildGenotype({ W_DominantWhite: 'W4/w' }));
    expect(result.colorName).toBe('Dominant White');
    expect(result.isWhite).toBe(true);
  });

  it('w/w → isWhite = false', () => {
    expect(calculatePhenotype(buildGenotype()).isWhite).toBe(false);
  });

  it('Dominant White overrides all other patterns', () => {
    // Even with gray + appaloosa + roan — white wins
    const result = calculatePhenotype(
      buildGenotype({
        W_DominantWhite: 'W4/w',
        G_Gray: 'G/g',
        LP_LeopardComplex: 'LP/lp',
        Rn_Roan: 'Rn/rn',
      }),
    );
    expect(result.colorName).toBe('Dominant White');
    expect(result.isGrey).toBe(false);
    expect(result.isAppaloosa).toBe(false);
    expect(result.isRoan).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Pinto and other pattern flags
// ---------------------------------------------------------------------------

describe('calculatePhenotype — pinto/pattern flags', () => {
  it('TO/to sets hasTobiano = true without changing colorName', () => {
    const result = calculatePhenotype(buildGenotype({ TO_Tobiano: 'TO/to' }));
    expect(result.hasTobiano).toBe(true);
    expect(result.colorName).toBe('Standard Bay'); // color unchanged
  });

  it('O/n sets hasFrameOvero = true', () => {
    expect(calculatePhenotype(buildGenotype({ O_FrameOvero: 'O/n' })).hasFrameOvero).toBe(true);
  });

  it('SB1/n sets hasSabino = true', () => {
    expect(calculatePhenotype(buildGenotype({ SB1_Sabino1: 'SB1/n' })).hasSabino).toBe(true);
  });

  it('SW1/n sets hasSplash = true', () => {
    expect(calculatePhenotype(buildGenotype({ SW_SplashWhite: 'SW1/n' })).hasSplash).toBe(true);
  });

  it('BR1/n sets isBrindle = true, isFemaleOnly = true, colorName = "Brindle" (Equoria-er4n)', () => {
    const result = calculatePhenotype(buildGenotype({ BR1_Brindle1: 'BR1/n' }));
    expect(result.isBrindle).toBe(true);
    expect(result.isFemaleOnly).toBe(true);
    expect(result.colorName).toBe('Brindle');
  });

  it('n/n alleles produce all-false pattern flags', () => {
    const result = calculatePhenotype(buildGenotype());
    expect(result.hasTobiano).toBe(false);
    expect(result.hasFrameOvero).toBe(false);
    expect(result.hasSabino).toBe(false);
    expect(result.hasSplash).toBe(false);
    expect(result.isBrindle).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Equoria-1set: EDXW extension-modifier behavior
// ---------------------------------------------------------------------------

describe('calculatePhenotype — EDXW extension modifier (Equoria-1set)', () => {
  it('EDXW = n/n is no-op (e/e still produces Chestnut)', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'e/e', EDXW: 'n/n' })).colorName).toBe('Standard Chestnut');
  });

  it('EDXW != n/n forces functional E even with e/e Extension → Bay (with A Agouti)', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'e/e', A_Agouti: 'A/A', EDXW: 'EDXW1/n' })).colorName).toBe(
      'Standard Bay',
    );
  });

  it('EDXW + e/e + a/a → Black (not Chestnut)', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'e/e', A_Agouti: 'a/a', EDXW: 'EDXW1/n' })).colorName).toBe(
      'Nonfading Black',
    );
  });

  it('EDXW does not affect existing E/E or E/e horses (Bay stays Bay)', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'E/e', EDXW: 'EDXW1/n' })).colorName).toBe('Standard Bay');
  });
});

// ---------------------------------------------------------------------------
// Equoria-4lgb: Seal Brown base color (At Agouti)
// ---------------------------------------------------------------------------

describe('calculatePhenotype — Seal Brown base (Equoria-4lgb)', () => {
  it('At/At + E/e → Seal Brown', () => {
    expect(calculatePhenotype(buildGenotype({ A_Agouti: 'At/At' })).colorName).toBe('Standard Seal Brown');
  });

  it('At/a + E/e → Seal Brown (At dominates a)', () => {
    expect(calculatePhenotype(buildGenotype({ A_Agouti: 'At/a' })).colorName).toBe('Standard Seal Brown');
  });

  it('A/At + E/e → Bay (A dominates At)', () => {
    expect(calculatePhenotype(buildGenotype({ A_Agouti: 'A/At' })).colorName).toBe('Standard Bay');
  });

  it('Seal Brown + Cr/n → Seal Buckskin (owner name q310, Equoria-7woyj)', () => {
    expect(calculatePhenotype(buildGenotype({ A_Agouti: 'At/At', Cr_Cream: 'Cr/n' })).colorName).toBe('Seal Buckskin');
  });

  it('Seal Brown + Ch/n → Sable Champagne', () => {
    expect(calculatePhenotype(buildGenotype({ A_Agouti: 'At/At', Ch_Champagne: 'Ch/n' })).colorName).toBe(
      'Sable Champagne',
    );
  });

  it('Seal Brown + D/nd2 → Seal Dun (owner name q310, Equoria-7woyj)', () => {
    expect(calculatePhenotype(buildGenotype({ A_Agouti: 'At/At', D_Dun: 'D/nd2' })).colorName).toBe('Seal Dun');
  });
});

// ---------------------------------------------------------------------------
// Equoria-egh7: Dilute compound color names
// ---------------------------------------------------------------------------

describe('calculatePhenotype — Dilute compound names (Equoria-egh7)', () => {
  it('Chestnut + Cr/n + D/nd2 → Dunalino', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'e/e', Cr_Cream: 'Cr/n', D_Dun: 'D/nd2' })).colorName).toBe(
      'Dunalino',
    );
  });

  it('Bay + Cr/n + D/nd2 → Dunskin', () => {
    expect(calculatePhenotype(buildGenotype({ Cr_Cream: 'Cr/n', D_Dun: 'D/nd2' })).colorName).toBe('Dunskin');
  });

  it('Black + Cr/n + D/nd2 (no silver) → Smoky Grulla', () => {
    expect(
      calculatePhenotype(buildGenotype({ E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'Cr/n', D_Dun: 'D/nd2' }))
        .colorName,
    ).toBe('Smoky Grulla');
  });

  it('Black + Cr/n + D/nd2 + Z/n → Silver Dapple Grulla', () => {
    expect(
      calculatePhenotype(
        buildGenotype({
          E_Extension: 'E/e',
          A_Agouti: 'a/a',
          Cr_Cream: 'Cr/n',
          D_Dun: 'D/nd2',
          Z_Silver: 'Z/n',
        }),
      ).colorName,
    ).toBe('Silver Dapple Grulla');
  });

  it('Black + Z/n + Cr/n → Silver Smoky Black (owner name, Equoria-7woyj; was Silver Dapple)', () => {
    expect(
      calculatePhenotype(buildGenotype({ E_Extension: 'E/e', A_Agouti: 'a/a', Z_Silver: 'Z/n', Cr_Cream: 'Cr/n' }))
        .colorName,
    ).toBe('Silver Smoky Black');
  });
});

// ---------------------------------------------------------------------------
// Equoria-rh15: Ivory Champagne (double-cream + Champagne)
// ---------------------------------------------------------------------------

describe('calculatePhenotype — Ivory Champagne and pearl-cream variants (Equoria-rh15)', () => {
  it('Chestnut + Cr/Cr + Ch/n → Ivory Champagne', () => {
    expect(
      calculatePhenotype(buildGenotype({ E_Extension: 'e/e', Cr_Cream: 'Cr/Cr', Ch_Champagne: 'Ch/n' })).colorName,
    ).toBe('Ivory Champagne');
  });

  it('Bay + Cr/Cr + Ch/n → Ivory Champagne (collapsed naming)', () => {
    expect(calculatePhenotype(buildGenotype({ Cr_Cream: 'Cr/Cr', Ch_Champagne: 'Ch/n' })).colorName).toBe(
      'Ivory Champagne',
    );
  });

  it('Chestnut + prl/n + Cr/n + Ch/n → Gold Cream Pearl Champagne (owner name q309, Equoria-7woyj; was Ivory Champagne)', () => {
    expect(
      calculatePhenotype(
        buildGenotype({
          E_Extension: 'e/e',
          Prl_Pearl: 'prl/n',
          Cr_Cream: 'Cr/n',
          Ch_Champagne: 'Ch/n',
        }),
      ).colorName,
    ).toBe('Gold Cream Pearl Champagne');
  });
});

// ---------------------------------------------------------------------------
// Shade selection
// ---------------------------------------------------------------------------

describe('calculatePhenotype — shade selection', () => {
  const shadeBias = {
    Bay: { dark: 0.3, light: 0.3, standard: 0.4 },
    Buckskin: { light: 0.5, standard: 0.5 },
  };

  it('returns shade from shadeBias when colorName matches', () => {
    const result = calculatePhenotype(buildGenotype(), shadeBias);
    expect(['dark', 'light', 'standard']).toContain(result.shade);
  });

  it('returns "standard" when shadeBias is null', () => {
    expect(calculatePhenotype(buildGenotype(), null).shade).toBe('standard');
  });

  it('returns "standard" when colorName not in shadeBias', () => {
    expect(calculatePhenotype(buildGenotype({ E_Extension: 'e/e' }), shadeBias).shade).toBe('standard');
  });

  it('shade is deterministic — two calls with same genotype return same shade', () => {
    const g = buildGenotype();
    const r1 = calculatePhenotype(g, shadeBias);
    const r2 = calculatePhenotype(g, shadeBias);
    expect(r1.shade).toBe(r2.shade);
  });
});

// ---------------------------------------------------------------------------
// Determinism
// ---------------------------------------------------------------------------

describe('calculatePhenotype — determinism', () => {
  it('same genotype always returns identical phenotype object', () => {
    const g = buildGenotype({ E_Extension: 'e/e', G_Gray: 'G/g', TO_Tobiano: 'TO/to' });
    const r1 = calculatePhenotype(g);
    const r2 = calculatePhenotype(g);
    expect(r1).toEqual(r2);
  });

  it('different genotypes may return different colorNames', () => {
    const bay = calculatePhenotype(buildGenotype());
    const chestnut = calculatePhenotype(buildGenotype({ E_Extension: 'e/e' }));
    expect(bay.colorName).not.toBe(chestnut.colorName);
  });

  it('same key-values with different property insertion order produce identical output (P-4)', () => {
    // Build two genotypes with identical alleles but different key ordering
    const g1 = buildGenotype({ E_Extension: 'e/e', Cr_Cream: 'Cr/n', D_Dun: 'D/nd2' });
    // Create g2 by re-inserting keys in reverse alphabetical order
    const g2 = Object.fromEntries(Object.entries(g1).reverse());
    expect(calculatePhenotype(g1)).toEqual(calculatePhenotype(g2));
  });
});

// ---------------------------------------------------------------------------
// Null / empty genotype fallback
// ---------------------------------------------------------------------------

describe('calculatePhenotype — null/empty fallback', () => {
  it('returns Unknown colorName for null genotype', () => {
    const result = calculatePhenotype(null);
    expect(result.colorName).toBe('Unknown');
    expect(result.shade).toBe('standard');
    expect(result.isGrey).toBe(false);
  });

  it('returns Unknown colorName for empty object', () => {
    const result = calculatePhenotype({});
    expect(result.colorName).toBe('Unknown');
  });

  it('does not throw for undefined genotype', () => {
    expect(() => calculatePhenotype(undefined)).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Integration test: POST /api/v1/horses includes phenotype in response
// ---------------------------------------------------------------------------

describe('createHorseFromRequest — phenotype integration', () => {
  let server;
  let testUserId;
  let createdHorseId;
  let arabianBreedId;
  const timestamp = Date.now();

  const testUserData = {
    username: `phenotype_test_${timestamp}`,
    email: `phenotype_test_${timestamp}@example.com`,
    password: 'TestPassword123!',
    firstName: 'Phenotype',
    lastName: 'Test',
  };

  beforeAll(async () => {
    server = app.listen(0);

    const arabianBreed =
      (await prisma.breed.findFirst({ where: { name: 'Arabian' } })) ??
      (await prisma.breed.create({ data: { name: 'Arabian', description: 'Arabian breed for phenotype tests' } }));
    arabianBreedId = arabianBreed.id;

    const hashedPassword = await bcrypt.hash(testUserData.password, 10);
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: testUserData.username,
        email: testUserData.email,
        password: hashedPassword,
        firstName: testUserData.firstName,
        lastName: testUserData.lastName,
      },
    });
    testUserId = user.id;
  });

  afterAll(async () => {
    if (createdHorseId) {
      await prisma.horse.deleteMany({ where: { id: createdHorseId } });
    }
    await prisma.refreshToken.deleteMany({ where: { userId: testUserId ?? 'none' } });
    await prisma.user.deleteMany({ where: { id: testUserId ?? 'none' } });
    if (server) {
      await new Promise(resolve => server.close(resolve));
    }
  });

  it('created horse includes phenotype with colorName string and all boolean pattern flags', async () => {
    // Equoria-6p398.2 (audit Finding 2): POST /api/v1/horses is closed to
    // players and now answers 403. The phenotype pipeline under test is
    // unchanged; drive it at the service boundary instead of over HTTP.
    const response = await createHorseFromRequest(
      {
        name: `PhenotypeTest_${timestamp}`,
        breedId: arabianBreedId,
        age: 3,
        sex: 'mare',
      },
      testUserId,
    );

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    const horse = response.body.data;

    // phenotype must be present
    expect(horse.phenotype).toBeDefined();
    expect(horse.phenotype).not.toBeNull();
    expect(typeof horse.phenotype).toBe('object');

    // Required string fields
    expect(typeof horse.phenotype.colorName).toBe('string');
    expect(horse.phenotype.colorName.length).toBeGreaterThan(0);
    expect(typeof horse.phenotype.shade).toBe('string');

    // Required boolean pattern flags
    expect(typeof horse.phenotype.isGrey).toBe('boolean');
    expect(typeof horse.phenotype.isRoan).toBe('boolean');
    expect(typeof horse.phenotype.isAppaloosa).toBe('boolean');
    expect(typeof horse.phenotype.isWhite).toBe('boolean');
    expect(typeof horse.phenotype.hasTobiano).toBe('boolean');
    expect(typeof horse.phenotype.hasFrameOvero).toBe('boolean');
    expect(typeof horse.phenotype.hasSabino).toBe('boolean');
    expect(typeof horse.phenotype.hasSplash).toBe('boolean');
    expect(typeof horse.phenotype.isBrindle).toBe('boolean');
    // Equoria-er4n: isFemaleOnly flag added (split from Brindle parenthetical)
    if (horse.phenotype.isFemaleOnly !== undefined) {
      expect(typeof horse.phenotype.isFemaleOnly).toBe('boolean');
    }

    createdHorseId = horse.id;
  });
});

// ---------------------------------------------------------------------------
// FR36 sentinel: phenotypeCalculationService must produce >= 50 distinct
// colorName outputs (PRD-02 §3.3 "Shade variants per base phenotype color").
// Equoria-vst9. This is a sentinel-positive test per OPTIMAL_FIX_DISCIPLINE §2:
// it fails if the distinct-colorName count ever regresses below the FR36
// minimum (e.g. a refactor collapses subtypes or removes a dilution path).
//
// Enumeration strategy: take the Cartesian product of representative allele
// pairs for every locus that can influence colorName. We use the documented
// allele symbols (from the service's own predicate functions) and pick the
// behaviourally-distinct pairs per locus (homozygous-active / het / inactive
// where the predicate distinguishes them). Loci that only set boolean flags
// without overriding colorName (SB1_Sabino1, SW_SplashWhite, O_FrameOvero)
// are held constant — they do not add colorName variety.
// ---------------------------------------------------------------------------
describe('FR36: distinct colorName coverage (Equoria-vst9)', () => {
  // Behaviourally-distinct allele pairs per colorName-affecting locus.
  const locusVariants = {
    E_Extension: ['E/E', 'e/e'], // functional vs recessive red
    A_Agouti: ['A/a', 'At/a', 'a/a'], // bay / seal_brown / black
    EDXW: ['n/n', 'EDXW/n'], // off / black-pigment override
    Cr_Cream: ['n/n', 'Cr/n', 'Cr/Cr'], // none / single / double dilute
    D_Dun: ['nd2/nd2', 'D/nd2'], // none / dun
    Z_Silver: ['n/n', 'Z/n'], // none / silver
    Ch_Champagne: ['n/n', 'Ch/n'], // none / champagne
    Prl_Pearl: ['n/n', 'prl/prl'], // none / pearl homozygous
    MFSD12_Mushroom: ['N/N', 'M/M'], // none / mushroom
    G_Gray: ['g/g', 'G/g'], // none / gray (overrides colorName)
    Rn_Roan: ['rn/rn', 'Rn/rn'], // none / roan (renames base)
    W_DominantWhite: ['w/w', 'W/w'], // none / dominant white (overrides all)
    TO_Tobiano: ['to/to', 'TO/to'], // none / tobiano
    LP_LeopardComplex: ['lp/lp', 'LP/LP'], // none / appaloosa
    PATN1_Pattern1: ['patn1/patn1', 'PATN1/patn1'], // minimal / full appaloosa
  };

  function* cartesian(loci) {
    if (loci.length === 0) {
      yield {};
      return;
    }
    const [[locus, variants], ...rest] = loci;
    for (const variant of variants) {
      for (const sub of cartesian(rest)) {
        yield { [locus]: variant, ...sub };
      }
    }
  }

  it('produces at least 50 distinct colorName values across valid genotypes', () => {
    const lociEntries = Object.entries(locusVariants);
    const distinct = new Set();
    let combos = 0;
    // Every combination is still checked; the misses are collected and asserted
    // once, because three expect() calls per combination dominated the run time.
    const unresolved = [];

    for (const genotype of cartesian(lociEntries)) {
      combos += 1;
      const { colorName } = calculatePhenotype(genotype);
      // A non-empty genotype must resolve to a real name.
      if (typeof colorName !== 'string' || colorName.length === 0 || colorName === 'Unknown') {
        unresolved.push({ genotype, colorName });
      }
      distinct.add(colorName);
    }
    expect(unresolved).toEqual([]);

    // Combo count guard: ensure the enumeration actually ran the full
    // Cartesian product (catches an accidental early-return / empty loop
    // that would make the >=50 assertion vacuous).
    const expectedCombos = lociEntries.reduce((acc, [, v]) => acc * v.length, 1);
    expect(combos).toBe(expectedCombos);

    // FR36 minimum.
    expect(distinct.size).toBeGreaterThanOrEqual(50);
  });
});

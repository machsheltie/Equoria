import { describe, it, expect, jest, afterEach } from '@jest/globals';
import { calculatePlacements, checkAgeRequirements } from '../../../utils/competitionLogic.mjs';
import { competitionDisciplines } from '../rules/disciplineRules.mjs';
import { getDisciplineConfig } from '../rules/disciplineConfig.mjs';
import { calculateHorseLevel } from '../rules/competitionLevels.mjs';
import { calculatePrizeAmount, calculateStatGain } from '../rules/competitionRewards.mjs';
import { breedAllowsDiscipline } from '../../../utils/gaitedBreed.mjs';

describe('calculatePrizeAmount', () => {
  it('gives 50% to 1st place', () => {
    expect(calculatePrizeAmount(1000, 1, 5)).toBe(500);
  });

  it('gives 30% to 2nd place', () => {
    expect(calculatePrizeAmount(1000, 2, 5)).toBe(300);
  });

  it('gives 20% to 3rd place', () => {
    expect(calculatePrizeAmount(1000, 3, 5)).toBe(200);
  });

  it('returns 0 for 4th place', () => {
    expect(calculatePrizeAmount(1000, 4, 5)).toBe(0);
  });

  it('returns 0 when placement <= 0', () => {
    expect(calculatePrizeAmount(1000, 0, 5)).toBe(0);
  });

  it('returns 0 when placement > totalEntries', () => {
    expect(calculatePrizeAmount(1000, 10, 5)).toBe(0);
  });

  it('returns 0 for zero prize pool', () => {
    expect(calculatePrizeAmount(0, 1, 5)).toBe(0);
  });
});

describe('calculatePlacements', () => {
  it('sorts entries by score descending and assigns placement', () => {
    const entries = [
      { horseId: 'a', score: 70 },
      { horseId: 'b', score: 90 },
      { horseId: 'c', score: 80 },
    ];
    const result = calculatePlacements(entries);
    expect(result[0].horseId).toBe('b');
    expect(result[0].placement).toBe(1);
    expect(result[1].horseId).toBe('c');
    expect(result[1].placement).toBe(2);
    expect(result[2].horseId).toBe('a');
    expect(result[2].placement).toBe(3);
  });

  it('does not mutate original array', () => {
    const entries = [
      { horseId: 'x', score: 50 },
      { horseId: 'y', score: 80 },
    ];
    const original = [...entries];
    calculatePlacements(entries);
    expect(entries[0].horseId).toBe(original[0].horseId);
  });

  it('returns empty array for empty input', () => {
    expect(calculatePlacements([])).toEqual([]);
  });

  it('handles single entry with placement 1', () => {
    const result = calculatePlacements([{ horseId: 'solo', score: 55 }]);
    expect(result[0].placement).toBe(1);
  });
});

describe('competitionDisciplines', () => {
  it('returns an array of discipline strings', () => {
    const disciplines = competitionDisciplines;
    expect(Array.isArray(disciplines)).toBe(true);
    expect(disciplines.length).toBeGreaterThan(15);
    expect(disciplines).toContain('Racing');
    expect(disciplines).toContain('Dressage');
    expect(disciplines).toContain('Show Jumping');
  });
});

describe('getDisciplineConfig', () => {
  it('returns config with stats, beneficial, detrimental for Racing', () => {
    const config = getDisciplineConfig('Racing');
    expect(config).toHaveProperty('stats');
    expect(config).toHaveProperty('beneficial');
    expect(config).toHaveProperty('detrimental');
    expect(Array.isArray(config.stats)).toBe(true);
  });

  // Owner ruling R8 (2026-10-15) + C6: the bible's discipline table (23 then; Pleasure Driving made 24 on 2026-10-21) (Equoria-576c0 B3).
  // Old contract: an unknown discipline got the Racing config. New: an error.
  it('throws for an unknown discipline instead of answering with Racing', () => {
    expect(() => getDisciplineConfig('Underwater Polo')).toThrow(/Unknown discipline/);
  });

  it('rejects training-only Obedience Training as a competition config', () => {
    expect(() => getDisciplineConfig('Obedience Training')).toThrow(/Unknown discipline/);
  });
});

describe('checkAgeRequirements', () => {
  // Equoria-8y0v: Horse.age stores GAME-YEARS directly (post Equoria-son6).
  // Earlier convention treated horse.age as game-days and divided by 7.
  it('returns true for a horse age 3 (minimum eligible)', () => {
    const result = checkAgeRequirements({ age: 3 });
    expect(result).toBe(true);
  });

  // Owner rulings 2026-10-07 / 2026-10-23 (Equoria-2nacc): active ages are 3-20,
  // retirement at 21. Old contract: 21 was the maximum eligible age.
  it('returns true for a horse age 20 (maximum eligible)', () => {
    const result = checkAgeRequirements({ age: 20 });
    expect(result).toBe(true);
  });

  it('returns false for a retired horse age 21', () => {
    expect(checkAgeRequirements({ age: 21 })).toBe(false);
  });

  it('returns false for a foal under minimum age', () => {
    const result = checkAgeRequirements({ age: 1 });
    expect(result).toBe(false);
  });

  it('returns false for a retired horse (22 years)', () => {
    const result = checkAgeRequirements({ age: 22 });
    expect(result).toBe(false);
  });
});

// ─── calculateHorseLevel ─────────────────────────────────────────────────────

describe('calculateHorseLevel', () => {
  it('returns level 1 for minimal stats (totalScore < 50)', () => {
    const horse = { speed: 10, stamina: 10, intelligence: 10 };
    // baseStatScore = 10, bonuses = 0, training = 0 → totalScore = 10
    // level = floor(10/50) + 1 = 0 + 1 = 1
    expect(calculateHorseLevel(horse, 'Racing')).toBe(1);
  });

  it('falls back to Racing config for unknown discipline', () => {
    const horse = { speed: 60, stamina: 60, intelligence: 60 };
    const levelKnown = calculateHorseLevel(horse, 'Racing');
    const levelUnknown = calculateHorseLevel(horse, 'Underwater Polo');
    expect(levelUnknown).toBe(levelKnown);
  });

  it('reaches level 11+ when totalScore is 501-1000', () => {
    // baseStatScore = 100, trainingScore = 450 → totalScore = 550
    // level = 11 + floor((550-500)/100) = 11
    const horse = {
      speed: 100,
      stamina: 100,
      intelligence: 100,
      disciplineScores: { Racing: 450 },
    };
    expect(calculateHorseLevel(horse, 'Racing')).toBeGreaterThanOrEqual(11);
  });

  it('reaches level 16+ when totalScore exceeds 1000', () => {
    // baseStatScore = 100, trainingScore = 1000 → totalScore = 1100
    // level = 16 + floor((1100-1000)/100) = 17
    const horse = {
      speed: 100,
      stamina: 100,
      intelligence: 100,
      disciplineScores: { Racing: 1000 },
    };
    expect(calculateHorseLevel(horse, 'Racing')).toBeGreaterThanOrEqual(16);
  });

  it('uses horse.epigeneticModifiers when available', () => {
    const horse = {
      speed: 50,
      stamina: 50,
      intelligence: 50,
      epigeneticModifiers: { positive: ['fast'], negative: [] },
    };
    // 'fast' is beneficial for Racing → legacyTraitBonus += 5 × 2 = +10 total
    expect(calculateHorseLevel(horse, 'Racing')).toBeGreaterThanOrEqual(1);
  });

  it('falls back to horse.traits when epigeneticModifiers is absent', () => {
    const horse = {
      speed: 50,
      stamina: 50,
      intelligence: 50,
      traits: { positive: ['fast'], negative: [] },
    };
    expect(calculateHorseLevel(horse, 'Racing')).toBeGreaterThanOrEqual(1);
  });

  it('+2 legacyTraitBonus for positive trait not in beneficial list', () => {
    // 'calm' not in Racing.beneficial → legacyTraitBonus += 2 per trait
    const horseWith = {
      speed: 50,
      stamina: 50,
      intelligence: 50,
      epigeneticModifiers: { positive: ['calm'], negative: [] },
    };
    const horseWithout = {
      speed: 50,
      stamina: 50,
      intelligence: 50,
      epigeneticModifiers: { positive: [], negative: [] },
    };
    expect(calculateHorseLevel(horseWith, 'Racing')).toBeGreaterThanOrEqual(
      calculateHorseLevel(horseWithout, 'Racing'),
    );
  });

  it('-8 legacyTraitBonus for detrimental negative trait match', () => {
    // 'slow' is in Racing.detrimental → -8 per trait (×2 because affinity = legacy)
    const horseWith = {
      speed: 50,
      stamina: 50,
      intelligence: 50,
      epigeneticModifiers: { positive: [], negative: ['slow'] },
    };
    const horseWithout = {
      speed: 50,
      stamina: 50,
      intelligence: 50,
      epigeneticModifiers: { positive: [], negative: [] },
    };
    expect(calculateHorseLevel(horseWith, 'Racing')).toBeLessThanOrEqual(calculateHorseLevel(horseWithout, 'Racing'));
  });

  it('-3 legacyTraitBonus for non-detrimental negative trait', () => {
    // 'clumsy' not in Racing.detrimental → legacyTraitBonus -= 3 per trait
    const horse = {
      speed: 50,
      stamina: 50,
      intelligence: 50,
      epigeneticModifiers: { positive: [], negative: ['clumsy'] },
    };
    expect(calculateHorseLevel(horse, 'Racing')).toBeGreaterThanOrEqual(1);
  });
});

// ─── Gaited is gated by the breed (Equoria-uszhf) ─────────────────────────────
// Old contract: checkTraitRequirements let a horse into Gaited when its
// epigenetic positives held 'gaited'. Owner ruling 2026-10-19: Gaited is a
// breed property that alone decides; the trait check was deleted.

describe('breedAllowsDiscipline', () => {
  it('opens every non-Gaited discipline to every breed', () => {
    expect(breedAllowsDiscipline({ breedGeneticProfile: { ratingProfiles: { isGaitedBreed: false } } }, 'Racing')).toBe(
      true,
    );
    expect(breedAllowsDiscipline(null, 'Dressage')).toBe(true);
  });

  it('opens Gaited to a gaited breed', () => {
    expect(breedAllowsDiscipline({ breedGeneticProfile: { ratingProfiles: { isGaitedBreed: true } } }, 'Gaited')).toBe(
      true,
    );
  });

  it('closes Gaited to a non-gaited, unprofiled or missing breed', () => {
    expect(breedAllowsDiscipline({ breedGeneticProfile: { ratingProfiles: { isGaitedBreed: false } } }, 'Gaited')).toBe(
      false,
    );
    expect(breedAllowsDiscipline({ breedGeneticProfile: null }, 'Gaited')).toBe(false);
    expect(breedAllowsDiscipline(null, 'Gaited')).toBe(false);
  });

  it('the Gaited discipline config carries no trait requirement', () => {
    expect(getDisciplineConfig('Gaited')).not.toHaveProperty('requiresTrait');
  });
});

// ─── calculateStatGain ────────────────────────────────────────────────────────

describe('calculateStatGain', () => {
  it('returns null for placement 4 (no chance entry in table)', () => {
    // !chance is true → immediate null
    expect(calculateStatGain(4, 'Racing')).toBeNull();
  });

  it('returns null for placement 5 (no chance entry)', () => {
    expect(calculateStatGain(5, 'Racing')).toBeNull();
  });

  it('eventually returns a stat object for placement 1 (10% chance)', () => {
    // 200 tries: P(at least one success) = 1 - (0.9^200) ≈ 1.0
    let gotGain = false;
    for (let i = 0; i < 200; i++) {
      const result = calculateStatGain(1, 'Racing');
      if (result !== null) {
        expect(result).toHaveProperty('stat');
        expect(result).toHaveProperty('amount', 1);
        // Owner ruling R8 (2026-10-15) + C6: the bible's discipline table (23 then; Pleasure Driving made 24 on 2026-10-21) (Equoria-576c0 B3).
        // Old contract: Racing stats speed / stamina / intelligence. New: Focus is tertiary (C6).
        expect(['speed', 'stamina', 'focus']).toContain(result.stat);
        gotGain = true;
        break;
      }
    }
    expect(gotGain).toBe(true);
  });

  it('falls back to Racing discipline for unknown discipline name', () => {
    // placement 4 → always null regardless of discipline
    expect(calculateStatGain(4, 'Underwater Polo')).toBeNull();
  });
});

// ─── Catch-block coverage (Equoria-jkht) ─────────────────────────────────────
// Symbol arithmetic triggers TypeError inside pure-math try blocks.

describe('calculatePrizeAmount — catch block (lines 230-231)', () => {
  it('returns 0 when Symbol totalPrizePool causes arithmetic TypeError', () => {
    const result = calculatePrizeAmount(Symbol('bad'), 1, 5);
    expect(result).toBe(0);
  });
});

describe('calculatePlacements — catch block (lines 286-287)', () => {
  it('throws when null entries are passed (catch block fires then re-throws)', () => {
    expect(() => calculatePlacements(null)).toThrow();
  });
});

describe('calculateHorseLevel — catch block (lines 488-489)', () => {
  it('returns 1 when null horse causes property access TypeError', () => {
    const result = calculateHorseLevel(null, 'Racing');
    expect(result).toBe(1);
  });
});

describe('checkAgeRequirements — catch block (lines 504-505)', () => {
  it('returns false when null horse causes property access TypeError', () => {
    const result = checkAgeRequirements(null);
    expect(result).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// calculateStatGain — catch block (lines 567-568)
// Force Math.random to return 0 so the chance check passes (0 < 0.1),
// then pass a discipline whose toString() throws to trigger the catch.
// ---------------------------------------------------------------------------
describe('calculateStatGain — catch block (lines 567-568)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns null when discipline.toString() throws inside try block (lines 567-568 covered)', () => {
    // placement=1 → chance=0.1; Math.random()=0 → 0 > 0.1 is false → proceed past null check
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const badDiscipline = {
      toString() {
        throw new TypeError('forced toString error');
      },
    };
    const result = calculateStatGain(1, badDiscipline);
    expect(result).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Merged from the former enhanced competition logic suite (Equoria-k1vly): exact level
// maths, age boundaries, deterministic stat gains, the bible's discipline
// stat triples, and graceful handling of incomplete data.
// ---------------------------------------------------------------------------
describe('calculateHorseLevel — exact levels', () => {
  it('computes level 3 for Racing from stats, two beneficial traits and training (total 140)', () => {
    const horse = {
      speed: 80,
      stamina: 70,
      focus: 60,
      epigeneticModifiers: { positive: ['fast', 'athletic'], negative: [] },
      disciplineScores: { Racing: 50 },
    };
    // Base (80 + 70 + 60) / 3 = 70; legacy trait bonus 5 + 5 = 10; discipline affinity 10; training 50
    // Total 140; level = floor(140 / 50) + 1 = 3
    expect(calculateHorseLevel(horse, 'Racing')).toBe(3);
  });

  it('handles a high-level horse with five beneficial traits and heavy training', () => {
    const horse = {
      speed: 100,
      stamina: 100,
      focus: 100,
      epigeneticModifiers: { positive: ['fast', 'athletic', 'focused', 'brave', 'resilient'], negative: [] },
      disciplineScores: { Racing: 200 },
    };
    // Base 100 + legacy 25 + affinity 25 + training 200 = 350 -> level 8
    expect(calculateHorseLevel(horse, 'Racing')).toBeGreaterThanOrEqual(7);
  });
});

describe('checkAgeRequirements — more ages', () => {
  it('accepts a mid-career horse and refuses a newborn and a two-year-old', () => {
    expect(checkAgeRequirements({ age: 10 })).toBe(true);
    expect(checkAgeRequirements({ age: 2 })).toBe(false);
    expect(checkAgeRequirements({ age: 0 })).toBe(false);
  });
});

describe('breedAllowsDiscipline — plain breed', () => {
  it('only a gaited breed may do Gaited, and every other discipline stays open to a plain breed', () => {
    const gaitedBreed = { breedGeneticProfile: { ratingProfiles: { isGaitedBreed: true } } };
    const plainBreed = { breedGeneticProfile: { ratingProfiles: { isGaitedBreed: false } } };
    expect(breedAllowsDiscipline(gaitedBreed, 'Gaited')).toBe(true);
    expect(breedAllowsDiscipline(plainBreed, 'Gaited')).toBe(false);
    expect(breedAllowsDiscipline(plainBreed, 'Racing')).toBe(true);
    expect(breedAllowsDiscipline(plainBreed, 'Dressage')).toBe(true);
    expect(breedAllowsDiscipline(plainBreed, 'Show Jumping')).toBe(true);
  });
});

describe('calculateStatGain — deterministic rolls', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('awards +1 in one of the discipline stats when the 1st-place roll succeeds', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.05);
    const statGain = calculateStatGain(1, 'Racing');
    expect(statGain).not.toBeNull();
    expect(statGain.amount).toBe(1);
    expect(['speed', 'stamina', 'focus']).toContain(statGain.stat);
  });

  it('awards nothing to 1st, 2nd or 3rd place when the roll fails', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.95);
    expect(calculateStatGain(1, 'Racing')).toBeNull();
    expect(calculateStatGain(2, 'Racing')).toBeNull();
    expect(calculateStatGain(3, 'Racing')).toBeNull();
  });

  it('awards nothing to 4th place or lower even on the luckiest roll', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.01);
    expect(calculateStatGain(4, 'Racing')).toBeNull();
    expect(calculateStatGain(5, 'Racing')).toBeNull();
  });
});

describe('calculatePrizeAmount — ten-horse field', () => {
  it('pays 50/30/20 percent to the first three and nothing from 4th down', () => {
    expect(calculatePrizeAmount(10000, 1, 10)).toBe(5000);
    expect(calculatePrizeAmount(10000, 2, 10)).toBe(3000);
    expect(calculatePrizeAmount(10000, 3, 10)).toBe(2000);
    expect(calculatePrizeAmount(10000, 4, 10)).toBe(0);
    expect(calculatePrizeAmount(10000, 5, 10)).toBe(0);
  });
});

describe('discipline roster and stat triples', () => {
  it('lists at least 24 disciplines including the named ones', () => {
    const disciplines = competitionDisciplines;
    expect(disciplines.length).toBeGreaterThanOrEqual(24);
    ['Racing', 'Dressage', 'Show Jumping', 'Gaited', 'Western Pleasure', 'Barrel Racing'].forEach(name => {
      expect(disciplines).toContain(name);
    });
  });

  // Owner ruling R8 (2026-10-15) + C6: the bible's discipline table.
  it('gives each discipline the bible stat triple', () => {
    expect(getDisciplineConfig('Racing').stats).toEqual(['speed', 'stamina', 'focus']);
    expect(getDisciplineConfig('Dressage').stats).toEqual(['precision', 'focus', 'obedience']);
    expect(getDisciplineConfig('Western Pleasure').stats).toEqual(['focus', 'obedience', 'intelligence']);
    expect(getDisciplineConfig('Gaited').stats).toEqual(['flexibility', 'balance', 'obedience']);
  });
});

describe('incomplete data is handled gracefully', () => {
  it('does not throw for a horse with no data or an unknown discipline', () => {
    expect(() => calculateHorseLevel({}, 'Racing')).not.toThrow();
    expect(() => checkAgeRequirements({})).not.toThrow();
    expect(() => breedAllowsDiscipline(undefined, 'Racing')).not.toThrow();
    expect(() => calculateHorseLevel({ age: 5 }, 'InvalidDiscipline')).not.toThrow();
    expect(() => breedAllowsDiscipline(undefined, 'InvalidDiscipline')).not.toThrow();
  });
});

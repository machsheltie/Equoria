/**
 * The stored appearance-genome record (genetics master spec §17, Equoria-8xxnf
 * slice 2, owner ruling q396): the phased genome kept beside `colorGenotype`,
 * which stays the game's live colour source. Pure tests; no database.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import {
  appearanceGenomeRecordVersion,
  appearanceGenomeWriteFields,
  buildAppearanceGenomeRecord,
  buildGenomeNativeRecord,
  legacyGenotypeFingerprint,
  readAppearanceGenomeRecord,
  sexChromosomesFor,
} from '../services/appearanceGenomeRecord.mjs';
import { validateAppearanceGenome } from '../services/appearanceGenome.mjs';
import { generateFounderAppearanceGenome } from '../services/appearanceFounderGeneration.mjs';
import { breedFoalAppearanceGenome } from '../services/appearanceGenomeBreeding.mjs';
import { linkageModes } from '../services/appearanceRecombinationMap.mjs';
import { variantRegistry } from '../services/appearanceVariantRegistry.mjs';
import { vetAppearanceView } from '../services/vetAppearanceView.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const breedsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../data/breeds');
const breedProfiles = readdirSync(breedsDir).map(file => {
  const body = readFileSync(join(breedsDir, file), 'utf8');
  return [file, JSON.parse(body.match(/\$json\$([\s\S]*)\$json\$/)[1])];
});

const bay = { E_Extension: 'E/e', A_Agouti: 'A/a', TO_Tobiano: 'TO/to' };

describe('sexChromosomesFor', () => {
  it.each([
    ['Mare', 'XX'],
    ['Filly', 'XX'],
    ['mare', 'XX'],
    ['Stallion', 'XY'],
    ['Colt', 'XY'],
    [null, 'UNKNOWN'],
    [undefined, 'UNKNOWN'],
    ['Gelding', 'UNKNOWN'],
    ['', 'UNKNOWN'],
  ])('%p -> %s', (sex, expected) => {
    expect(sexChromosomesFor(sex)).toBe(expected);
  });
});

describe('legacyGenotypeFingerprint', () => {
  it('ignores key order and changes with any value', () => {
    const reordered = { TO_Tobiano: 'TO/to', A_Agouti: 'A/a', E_Extension: 'E/e' };
    expect(legacyGenotypeFingerprint(reordered)).toBe(legacyGenotypeFingerprint(bay));
    expect(legacyGenotypeFingerprint({ ...bay, A_Agouti: 'a/a' })).not.toBe(legacyGenotypeFingerprint(bay));
    expect(legacyGenotypeFingerprint(bay)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('buildAppearanceGenomeRecord', () => {
  it('converts a legacy genotype into a valid genome with its source fingerprint', () => {
    const record = buildAppearanceGenomeRecord(bay, 'Mare');
    expect(record).toMatchObject({
      recordVersion: appearanceGenomeRecordVersion,
      status: 'converted',
      sourceFingerprint: legacyGenotypeFingerprint(bay),
      sexChromosomes: 'XX',
      problems: [],
    });
    expect(validateAppearanceGenome(record.genome)).toEqual({ valid: true, errors: [] });
    expect(record.genome.sexChromosomes).toBe('XX');
    expect(record.genome.migrationProvenance).toBe('legacyInferred');
  });

  it('keeps what the conversion could not map, and the cream/pearl reconciliation', () => {
    const record = buildAppearanceGenomeRecord({ Mystery: 'x/y', Prl_Pearl: 'cr/prl', A_Agouti: 'At/a' }, 'Stallion');
    expect(record.status).toBe('converted');
    expect(record.unresolved).toEqual(
      expect.arrayContaining([expect.objectContaining({ legacyLocus: 'Mystery', reason: 'unknownLegacyLocus' })]),
    );
    expect(record.reconciliations).toEqual([expect.objectContaining({ code: 'pearlSlotCreamAdded' })]);
    expect(record.genome.legacyRawValues).toEqual([
      { legacyLocus: 'Mystery', value: 'x/y', reason: 'unknownLegacyLocus' },
    ]);
  });

  it('is null when the horse has no colour genotype', () => {
    expect(buildAppearanceGenomeRecord(null, 'Mare')).toBeNull();
    expect(buildAppearanceGenomeRecord(undefined, 'Mare')).toBeNull();
    expect(appearanceGenomeWriteFields(null, 'Mare')).toEqual({});
  });

  it.each([[['E/e']], ['E/e'], [42]])(
    'quarantines a stored genotype that is not an object (%p) instead of throwing',
    colorGenotype => {
      const record = buildAppearanceGenomeRecord(colorGenotype, 'Mare');
      expect(record).toMatchObject({
        status: 'quarantined',
        genome: null,
        sourceFingerprint: legacyGenotypeFingerprint(colorGenotype),
      });
      expect(record.problems).toEqual([expect.objectContaining({ code: 'conversionFailed' })]);
    },
  );

  // Codex round 7 made the validator refuse tokens with whitespace; the
  // converter still split 'W20 /w' into a 'W20 ' token, so the genome it built
  // failed validation. A pair holding such a token is a malformed raw value.
  it('keeps a pair with a whitespace token as a raw value, so the genome stays valid', () => {
    const record = buildAppearanceGenomeRecord({ ...bay, W_DominantWhite: 'W20 /w' }, 'Mare');
    expect(record.status).toBe('converted');
    expect(record.genome.legacyRawValues).toEqual([
      { legacyLocus: 'W_DominantWhite', value: 'W20 /w', reason: 'malformedPair' },
    ]);
  });

  it('converts every genotype the game generates for every breed, with nothing lost', () => {
    const rng = seededRng(396);
    const quarantined = [];
    for (const [file, profile] of breedProfiles) {
      for (let i = 0; i < 3; i++) {
        const genotype = generateGenotype(profile, rng);
        const record = buildAppearanceGenomeRecord(genotype, i === 0 ? 'Mare' : 'Stallion');
        if (record.status !== 'converted') {
          quarantined.push({ file, genotype, problems: record.problems });
        }
      }
    }
    expect(quarantined).toEqual([]);
  });

  it('returns write fields that hold the same record', () => {
    expect(appearanceGenomeWriteFields(bay, 'Colt')).toEqual({
      appearanceGenome: buildAppearanceGenomeRecord(bay, 'Colt'),
    });
  });
});

describe('readAppearanceGenomeRecord', () => {
  const source = { colorGenotype: bay, sex: 'Mare' };
  const stored = () => JSON.parse(JSON.stringify(buildAppearanceGenomeRecord(bay, 'Mare')));

  it('is current when the record matches the horse it was built from', () => {
    const result = readAppearanceGenomeRecord(stored(), source);
    expect(result.state).toBe('current');
    expect(result.record.genome).toEqual(stored().genome);
  });

  it('is missing when nothing is stored', () => {
    expect(readAppearanceGenomeRecord(null, source).state).toBe('missing');
    expect(readAppearanceGenomeRecord(undefined, source).state).toBe('missing');
  });

  it('is stale when the colour genotype or the sex changed since it was built', () => {
    expect(readAppearanceGenomeRecord(stored(), { ...source, colorGenotype: { ...bay, A_Agouti: 'a/a' } }).state).toBe(
      'stale',
    );
    expect(readAppearanceGenomeRecord(stored(), { ...source, sex: 'Stallion' }).state).toBe('stale');
    expect(readAppearanceGenomeRecord(stored(), { ...source, colorGenotype: null }).state).toBe('stale');
  });

  it('reports a quarantined record as quarantined, never as a genome', () => {
    const record = buildAppearanceGenomeRecord('E/e', 'Mare');
    const result = readAppearanceGenomeRecord(record, { colorGenotype: 'E/e', sex: 'Mare' });
    expect(result.state).toBe('quarantined');
    expect(result.record.genome).toBeNull();
  });

  it.each([
    ['a string', () => 'genome'],
    ['an array', () => []],
    ['another record version', () => ({ ...stored(), recordVersion: 2 })],
    ['an unknown status', () => ({ ...stored(), status: 'done' })],
    ['no fingerprint', () => ({ ...stored(), sourceFingerprint: 7 })],
    ['a bad sex value', () => ({ ...stored(), sexChromosomes: 'XYY' })],
    ['a list that is not a list', () => ({ ...stored(), unresolved: 'none' })],
    ['an invalid genome', () => ({ ...stored(), genome: { ...stored().genome, schemaVersion: 1 } })],
    ['a converted record without a genome', () => ({ ...stored(), genome: null })],
    ['a quarantined record carrying a genome', () => ({ ...stored(), status: 'quarantined' })],
  ])('is unreadable for %s', (_label, make) => {
    const result = readAppearanceGenomeRecord(make(), source);
    expect(result.state).toBe('unreadable');
    expect(result.record).toBeNull();
    expect(result.problems.length).toBeGreaterThan(0);
  });
});

describe('a stored genome and the old pair must agree about brindle (Equoria-cnrz2)', () => {
  const brindle = 'MBTPS2_BR1';
  const clone = value => JSON.parse(JSON.stringify(value));
  const pairOf = BR1_Brindle1 => ({ ...bay, BR1_Brindle1 });
  const convertedRecord = (colorGenotype, sex) => clone(buildAppearanceGenomeRecord(colorGenotype, sex));

  /** A founder with a forced brindle pair, so no breed's own list decides these tests. */
  function founder(brindlePair, sex, seed) {
    const profile = clone(breedProfiles.find(([file]) => file === 'Arabian.txt')[1]);
    profile.alleleWeights.BR1_Brindle1 = { [brindlePair]: 1 };
    profile.allowedAlleles.BR1_Brindle1 = [brindlePair];
    const made = generateFounderAppearanceGenome({
      breedName: 'American Quarter Horse',
      breedGeneticProfile: profile,
      sex,
      rng: seededRng(seed),
    });
    expect(made.status).toBe('generated');
    return made.genome;
  }

  /** What the game would store for a genome that is its own source. */
  function nativeHorse(genome) {
    const built = buildGenomeNativeRecord(genome);
    expect(built.status).toBe('built');
    return { record: clone(built.record), colorGenotype: clone(built.colorGenotype) };
  }

  /** Copies of brindle on a genome's X chromosomes, placed or not. */
  function copiesIn(genome) {
    const x = genome.chromosomes.ECAX;
    const placed = (x?.copies ?? []).flatMap(copy => copy.phasedVariants).filter(c => c.variantId === brindle);
    const unplaced = (x?.unphasedCalls ?? []).filter(c => c.variantId === brindle);
    return placed.length + unplaced.reduce((sum, c) => sum + c.dosage, 0);
  }

  function expectDisagrees(record, colorGenotype, sex) {
    // Well-formed: nothing but the comparison with the old pair can see it.
    expect(validateAppearanceGenome(record.genome)).toEqual({ valid: true, errors: [] });
    expect(record.sourceFingerprint).toBe(legacyGenotypeFingerprint(colorGenotype));
    expect(readAppearanceGenomeRecord(record, { colorGenotype, sex })).toEqual({
      state: 'unreadable',
      record: null,
      problems: [{ code: 'brindleDisagrees' }],
    });
  }

  function expectCurrent(record, colorGenotype, sex) {
    expect(readAppearanceGenomeRecord(record, { colorGenotype, sex })).toEqual({
      state: 'current',
      record,
      problems: [],
    });
  }

  it('is the only gene of the registry on the X chromosome', () => {
    const onX = Object.keys(variantRegistry).filter(id => variantRegistry[id].chromosome === 'ECAX');
    expect(onX).toEqual([brindle]);
  });

  it.each([
    ['every chromosome gone', genome => (genome.chromosomes = {})],
    ['the X chromosome gone', genome => delete genome.chromosomes.ECAX],
    ['its call emptied', genome => (genome.chromosomes.ECAX.unphasedCalls = [])],
  ])('a mare with one copy and %s is unreadable, and her color test has no brindle row', (_name, lose) => {
    const colorGenotype = pairOf('br1/n');
    const record = convertedRecord(colorGenotype, 'Mare');
    const dnaRows = () =>
      vetAppearanceView({ colorGenotype, sex: 'Mare', appearanceGenome: record, colorGeneticsTested: true }).dna;
    expect(dnaRows()).toEqual([{ label: 'Brindle', value: 'One copy' }]);
    lose(record.genome);
    expectDisagrees(record, colorGenotype, 'Mare');
    expect(dnaRows()).toEqual([]);
  });

  it('a founder whose placed copy is gone is unreadable', () => {
    const { record, colorGenotype } = nativeHorse(founder('br1/n', 'Mare', 41));
    record.genome.chromosomes.ECAX.copies.forEach(copy => (copy.phasedVariants = []));
    expectDisagrees(record, colorGenotype, 'Mare');
  });

  it.each([
    ['br1/br1', 1],
    ['br1/n', 2],
  ])('a mare whose pair is %s and whose genome says %i is unreadable', (pair, dosage) => {
    const colorGenotype = pairOf(pair);
    const record = convertedRecord(colorGenotype, 'Mare');
    record.genome.chromosomes.ECAX.unphasedCalls[0].dosage = dosage;
    expectDisagrees(record, colorGenotype, 'Mare');
  });

  it('a genome with a copy the old pair does not have is unreadable', () => {
    const colorGenotype = pairOf('n/n');
    const record = convertedRecord(colorGenotype, 'Mare');
    record.genome.chromosomes.ECAX = convertedRecord(pairOf('br1/n'), 'Mare').genome.chromosomes.ECAX;
    expectDisagrees(record, colorGenotype, 'Mare');
  });

  it.each([['E/e'], [['E/e']], [42]])(
    'a genome beside an old genotype that cannot be converted (%j) is unreadable, and nothing is thrown',
    colorGenotype => {
      const record = {
        ...convertedRecord(bay, 'Mare'),
        sourceFingerprint: legacyGenotypeFingerprint(colorGenotype),
      };
      expect(readAppearanceGenomeRecord(record, { colorGenotype, sex: 'Mare' })).toEqual({
        state: 'unreadable',
        record: null,
        problems: [{ code: 'conversionFailed', message: expect.any(String) }],
      });
    },
  );

  // From here on: a healthy horse never becomes unreadable.
  it.each([
    ['no brindle locus', bay, 'Mare', 0],
    ['an empty genotype', {}, 'Mare', 0],
    ['no brindle', pairOf('n/n'), 'Mare', 0],
    ['no brindle, the other spelling', pairOf('N/N'), 'Stallion', 0],
    ['one copy', pairOf('br1/n'), 'Mare', 1],
    ['one copy, the other spelling and order', pairOf('n/BR1'), 'Filly', 1],
    ['a male and his one X', pairOf('br1/n'), 'Stallion', 1],
    ['a male written with two copies, who has room for one', pairOf('br1/br1'), 'Stallion', 1],
    ['two copies', pairOf('br1/br1'), 'Mare', 2],
    ['two copies in two spellings', pairOf('br1/BR1'), 'Mare', 2],
    ['two copies and no known sex', pairOf('br1/br1'), null, 2],
    ['one unreadable token', pairOf('br1/x'), 'Mare', 1],
    ['two unreadable tokens', pairOf('x/y'), 'Mare', 0],
    ['a pair that is no pair', pairOf('br1'), 'Mare', 0],
    ['a pair that is no text', pairOf(7), 'Colt', 0],
  ])('%s stays current', (_name, colorGenotype, sex, copies) => {
    const record = convertedRecord(colorGenotype, sex);
    expect(record.status).toBe('converted');
    expect(copiesIn(record.genome)).toBe(copies);
    expectCurrent(record, colorGenotype, sex);
  });

  it('a male written with two copies in the spelling the conversion cannot give back stays quarantined', () => {
    const colorGenotype = pairOf('BR1/BR1');
    const record = convertedRecord(colorGenotype, 'Stallion');
    expect(readAppearanceGenomeRecord(record, { colorGenotype, sex: 'Stallion' }).state).toBe('quarantined');
  });

  it.each([
    ['n/n', 'Mare', 0],
    ['br1/n', 'Mare', 1],
    ['br1/br1', 'Mare', 2],
    ['br1/n', 'Stallion', 1],
  ])('a generated founder (%s, %s) stays current', (pair, sex, copies) => {
    const { record, colorGenotype } = nativeHorse(founder(pair, sex, 42));
    expect(copiesIn(record.genome)).toBe(copies);
    expectCurrent(record, colorGenotype, sex);
  });

  it('every bred foal stays current, with no copy, one or two', () => {
    const sireGenome = founder('br1/n', 'Stallion', 43);
    const damGenome = founder('br1/n', 'Mare', 44);
    const rng = seededRng(45);
    const seen = new Set();
    for (let i = 0; i < 40; i++) {
      const foalSex = i % 2 ? 'Colt' : 'Filly';
      const foal = breedFoalAppearanceGenome({ sireGenome, damGenome, foalSex, rng, mode: linkageModes.phasedMap });
      expect(foal.status).toBe('bred');
      const { record, colorGenotype } = nativeHorse(foal.genome);
      seen.add(`${foalSex} ${copiesIn(record.genome)}`);
      expectCurrent(record, colorGenotype, foalSex);
    }
    expect([...seen].sort()).toEqual(['Colt 0', 'Colt 1', 'Filly 1', 'Filly 2']);
  });

  it('every genotype the game generates for every breed stays current', () => {
    const rng = seededRng(397);
    const notCurrent = [];
    for (const [file, profile] of breedProfiles) {
      for (const sex of ['Mare', 'Stallion']) {
        const colorGenotype = generateGenotype(profile, rng);
        const read = readAppearanceGenomeRecord(convertedRecord(colorGenotype, sex), { colorGenotype, sex });
        if (read.state !== 'current') {
          notCurrent.push({ file, sex, problems: read.problems });
        }
      }
    }
    expect(notCurrent).toEqual([]);
  });
});

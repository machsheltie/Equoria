/**
 * What a Breeding Specialist's report says about a mare and a stallion (Equoria-omqzc.9).
 *
 *   - Q-DESK-1042 A: each shared ancestor by name, and one plain line about the foal. No number.
 *   - Q-DESK-815, 819 A, 822 B: the horses it names are the ones foaling counts, no more, no fewer.
 *   - q274, S-Q9: no breed odds, no genes, no hidden trait. The view is compared with an exact list,
 *     so a new field fails here before a player sees it.
 *
 * Real database, real pedigrees. It stands outside the breeding module because it holds the report
 * against foaling's own count, which the horses module does not publish.
 */

import { describe, it, expect, afterAll, beforeAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { schemaRows } from './helpers/schemaRows.mjs';
import { birthDateForAge } from '../utils/horseAge.mjs';
import { buildPairingReport, pairingReportView } from '../modules/breeding/services/pairingReport.mjs';
import {
  countDuplicateAncestors,
  pedigreeAppearances,
  resolveFoalInbreeding,
} from '../modules/horses/services/foalInbreeding.mjs';
import { fetchPedigreeGraph } from '../modules/horses/services/pedigreeWalker.mjs';

const rows = schemaRows('TestFixture-omqzc9');
const now = new Date();
const weakerLine = 'A foal from this pair would be born a little weaker for it.';
const h = {};

/** A horse of 6 under `key`, whose parents are named by their keys. */
async function horse(key, sex, { sire, dam, ...extra } = {}) {
  h[key] = await rows.horse({
    sex,
    age: 6,
    dateOfBirth: birthDateForAge(6, now),
    sireId: h[sire]?.id ?? null,
    damId: h[dam]?.id ?? null,
    ...extra,
  });
  return h[key];
}

const build = (mare, stallion, client = prisma) =>
  buildPairingReport(client, {
    mareId: h[mare].id,
    stallionId: h[stallion].id,
    specialistName: 'Report Tester',
    now,
  });
const view = async (mare, stallion) => pairingReportView(await build(mare, stallion));

/** The shared ancestors as `{ key: ['sire dam', ...] }`: 'sire dam' is the sire's dam. */
function placesByKey(report) {
  const keyOf = Object.fromEntries(Object.entries(h).map(([key, { name }]) => [name, key]));
  return Object.fromEntries(
    report.sharedAncestors.map(({ name, places }) => [keyOf[name], places.map(path => path.join(' '))]),
  );
}

// Everything a player must never read, each a word or number found nowhere else in the pair.
const secrets = {
  colorGenotype: { E_Extension: 'secretGene/e', A_Agouti: 'A/a' },
  epigeneticModifiers: { positive: ['secretShown'], negative: [], hidden: ['secretHidden'] },
  temperament: 'Bold',
  speed: 987,
  horseXp: 98765,
};
const secretWords = /secret|odds|genotype|temperament|Bold|987/i;

const shownHorse = {
  phenotype: {
    colorName: 'Bay',
    shade: 'Dark Bay',
    faceMarking: 'star',
    legMarkings: {
      frontLeft: 'sock',
      frontRight: 'none',
      hindLeft: 'coronet',
      hindRight: 'none',
      secretLeg: 'secret',
    },
    hasTobiano: true,
    hasFrame: true,
    secretFlag: 'secret',
  },
  conformationScores: {
    head: 80,
    neck: 74,
    shoulders: 90,
    back: 66,
    hindquarters: 85,
    legs: 71,
    hooves: 77,
    topline: 88,
    overallConformation: 79,
    secretRegion: 987,
  },
  gaitScores: {
    walk: 61,
    trot: 62,
    canter: 63,
    gallop: 64,
    gaiting: [{ name: 'Running Walk', score: 65, secretOdds: 987 }],
    secretGait: 987,
  },
};
const shownFacts = {
  breed: 'Thoroughbred',
  age: 6,
  colorName: 'Bay',
  shade: 'Dark Bay',
  faceMarking: 'star',
  legMarkings: { frontLeft: 'sock', frontRight: 'none', hindLeft: 'coronet', hindRight: 'none' },
  whitePattern: 'Tobiano',
  conformation: {
    head: 80,
    neck: 74,
    shoulders: 90,
    back: 66,
    hindquarters: 85,
    legs: 71,
    hooves: 77,
    topline: 88,
    overallConformation: 79,
  },
  gaitScores: {
    walk: 61,
    trot: 62,
    canter: 63,
    gallop: 64,
    gaiting: [{ name: 'Running Walk', score: 65 }],
  },
};

beforeAll(async () => {
  await horse('G', 'Stallion');
  await horse('B', 'Mare');
  await horse('C', 'Mare');
  // Half-siblings by G, his full sister, and his daughter.
  await horse('S', 'Stallion', { sire: 'G', dam: 'B', ...shownHorse, ...secrets });
  await horse('half', 'Mare', { sire: 'G', dam: 'C', ...shownHorse, ...secrets });
  await horse('full', 'Mare', { sire: 'G', dam: 'B' });
  await horse('daughter', 'Mare', { sire: 'S', dam: 'C' });
  // The mare is his own dam.
  await horse('son', 'Stallion', { sire: 'G', dam: 'half' });
  // G stands twice in this mare's own line and nowhere in an unrelated stallion's.
  await horse('gSon', 'Stallion', { sire: 'G' });
  await horse('gDaughter', 'Mare', { sire: 'G' });
  await horse('oneSided', 'Mare', { sire: 'gSon', dam: 'gDaughter' });
  await horse('U', 'Stallion');
  await horse('plainMare', 'Mare');
  // Z is five generations up on the sire's side and four on the dam's; one step more and he is out.
  await horse('Z', 'Stallion');
  await horse('z4', 'Stallion', { sire: 'Z' });
  await horse('z3', 'Stallion', { sire: 'z4' });
  await horse('z2', 'Stallion', { sire: 'z3' });
  await horse('deepSire', 'Stallion', { sire: 'z2' });
  await horse('tooDeepSire', 'Stallion', { sire: 'deepSire' });
  await horse('y3', 'Stallion', { sire: 'Z' });
  await horse('y2', 'Stallion', { sire: 'y3' });
  await horse('deepMare', 'Mare', { sire: 'y2' });
}, 120_000);

afterAll(() => rows.cleanUp(), 60_000);

describe('the shared ancestors a report names', () => {
  it.each([
    ['a grandsire on both sides', 'half', 'S', { G: ['sire sire', 'dam sire'] }],
    ['both parents of full siblings', 'full', 'S', { G: ['sire sire', 'dam sire'], B: ['sire dam', 'dam dam'] }],
    ['a stallion and his own daughter', 'daughter', 'S', { S: ['sire', 'dam sire'] }],
    [
      'a mare and her own son, by her own sire',
      'half',
      'son',
      { half: ['dam', 'sire dam'], G: ['sire sire', 'dam sire'] },
    ],
    ["a horse twice in the mare's own line only", 'oneSided', 'U', { G: ['dam sire sire', 'dam dam sire'] }],
    ['a horse five generations up', 'deepMare', 'deepSire', { Z: ['dam sire sire sire', 'sire sire sire sire sire'] }],
    ['nobody past the fifth generation', 'deepMare', 'tooDeepSire', {}],
    ['nobody for an unrelated pair', 'plainMare', 'U', {}],
  ])('are %s, exactly as foaling counts them', async (_label, mare, stallion, expected) => {
    const report = await view(mare, stallion);
    expect(placesByKey(report)).toEqual(expected);

    const [sireId, damId] = [h[stallion].id, h[mare].id];
    const listed = report.sharedAncestors.reduce((sum, { places }) => sum + places.length - 1, 0);
    const graph = await fetchPedigreeGraph([sireId, damId], 5);
    expect(listed).toBe(countDuplicateAncestors(pedigreeAppearances(graph, sireId, damId, 5), 5));
    expect(listed).toBe((await resolveFoalInbreeding({ sireId, damId })).penaltyDuplicates);
    expect(report.foalNote).toBe(listed > 0 ? weakerLine : null);
  });
});

describe('what a report shows of the two horses', () => {
  it('is an exact list, with hidden facts on both of them', async () => {
    expect(await view('half', 'S')).toEqual({
      preparedBy: 'Report Tester',
      mare: { name: h.half.name, sex: 'Mare', ...shownFacts },
      stallion: { name: h.S.name, sex: 'Stallion', ...shownFacts },
      sharedAncestors: [
        {
          name: h.G.name,
          places: [
            ['sire', 'sire'],
            ['dam', 'sire'],
          ],
        },
      ],
      foalNote: weakerLine,
    });
  });

  it('keeps no hidden fact in the saved report either', async () => {
    const saved = await build('half', 'S');
    expect(saved.version).toBe(1);
    expect(JSON.stringify(saved)).not.toMatch(secretWords);
  });

  it('sends nothing a saved report holds beside the list, at any depth', async () => {
    const saved = await build('half', 'S');
    const more = value => {
      if (Array.isArray(value)) {
        return value.map(more);
      }
      return value !== null && typeof value === 'object'
        ? {
            ...Object.fromEntries(Object.entries(value).map(([key, part]) => [key, more(part)])),
            secret: 987,
          }
        : value;
    };
    expect(pairingReportView(more(saved))).toEqual(pairingReportView(saved));
  });

  it('says nothing in place of what a horse has no record of', async () => {
    await horse('bare', 'Mare', {
      phenotype: [],
      colorGenotype: {},
      conformationScores: { head: 70 },
      gaitScores: null,
    });
    const { mare } = await view('bare', 'U');
    expect(mare).toMatchObject({
      colorName: null,
      shade: null,
      faceMarking: null,
      legMarkings: null,
      whitePattern: null,
      gaitScores: null,
    });
    expect(mare.conformation).toMatchObject({ head: 70, neck: null });
  });
});

describe('a saved report', () => {
  it('reads the same after the database has kept it, and later changes to a horse', async () => {
    await horse('keptMare', 'Mare', { sire: 'G' });
    const written = await build('keptMare', 'S');
    const { id } = await prisma.specialistReport.create({
      data: {
        mareId: h.keptMare.id,
        stallionId: h.S.id,
        snapshot: written,
        requestKey: 'omqzc9',
        requestFingerprint: 'omqzc9',
      },
    });
    await prisma.horse.update({ where: { id: h.keptMare.id }, data: { sireId: null } });
    const kept = await prisma.specialistReport.findUnique({
      where: { id },
      select: { snapshot: true },
    });
    expect(kept.snapshot).toEqual(written);
    expect(pairingReportView(kept.snapshot).sharedAncestors).toHaveLength(1);
  });

  it('carries the specialist by the name they have now, when they are still here', async () => {
    const saved = await build('plainMare', 'U');
    expect(pairingReportView(saved, { specialistName: 'New Name' }).preparedBy).toBe('New Name');
    expect(pairingReportView(saved, { specialistName: null }).preparedBy).toBe('Report Tester');
  });

  it('of a version this code does not know is refused, not half read', () => {
    expect(() => pairingReportView({ version: 2 })).toThrow('version 2');
    expect(() => pairingReportView(null)).toThrow('version');
  });
});

describe('writing a report', () => {
  it('changes neither horse and breeds nothing', async () => {
    const ids = [h.half.id, h.S.id];
    const state = async () => ({
      horses: await prisma.horse.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } }),
      foals: await prisma.horse.count({ where: { damId: h.half.id, sireId: h.S.id } }),
      breedings: await prisma.breedingRecord.count({ where: { damId: h.half.id } }),
    });
    const before = await state();
    await build('half', 'S');
    expect(await state()).toEqual(before);
    expect(before).toMatchObject({ foals: 0, breedings: 0 });
  });

  it('reads both horses as the transaction that asks sees them', async () => {
    const undo = new Error('undo');
    let name;
    await prisma
      .$transaction(async tx => {
        await tx.horse.update({
          where: { id: h.plainMare.id },
          data: { name: 'TestFixture-omqzc9-inside' },
        });
        ({ name } = pairingReportView(await build('plainMare', 'U', tx)).mare);
        throw undo;
      })
      .catch(error => {
        if (error !== undo) {
          throw error;
        }
      });
    expect(name).toBe('TestFixture-omqzc9-inside');
  });

  it('stops when a horse is gone', async () => {
    const gone = { mareId: -1, stallionId: h.U.id, specialistName: 'Report Tester', now };
    await expect(buildPairingReport(prisma, gone)).rejects.toThrow('horse');
  });
});

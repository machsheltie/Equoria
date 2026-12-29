/**
 * audit-appearance-genome-equivalence (genetics slice 3, Equoria-8xxnf).
 *
 * The read-only audit compares each horse's live colour reading with the
 * molecular reading of its stored appearance genome, counts record states,
 * matches, named expected gaps and unexpected mismatches with horse ids, and
 * writes nothing. Real database; every run is scoped to the horses this file
 * creates.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { auditAppearanceGenomeEquivalence } from './audit-appearance-genome-equivalence.mjs';
import {
  buildAppearanceGenomeRecord,
  legacyGenotypeFingerprint,
} from '../modules/horses/services/appearanceGenomeRecord.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { genericDefaults } from '../modules/horses/services/genotypeGenerationService.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';

const stamp = `s3audit_${Date.now()}`;
// Fixed, so each horse's outcomes are known: every core locus wild type on a bay.
const bay = { ...genericDefaults, E_Extension: 'E/e', A_Agouti: 'A/a' };
const edenWhiteChestnut = { ...bay, E_Extension: 'e/e', EDXW: 'EDXW1/n' };
const pearlSlotCream = { ...bay, Cr_Cream: 'n/n', Prl_Pearl: 'cr/prl' };
// Equoria-yew2m, the LP dosage plan Codex approved on 2026-12-29 under Stacey's directive of that day; both authorise
// this change. Old contract: lp/LP was the spelling the game misreads. New: the game reads it, and g/G is the example.
const misspelledGray = { ...bay, G_Gray: 'g/G' };
const ids = {};

async function horseWith(label, sex, colorGenotype, appearanceGenome) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${stamp}_${label}`,
      sex,
      age: 4,
      dateOfBirth: gameCalendarDate(new Date(), 0),
    }),
  });
  await prisma.$executeRaw`
    UPDATE horses
    SET "colorGenotype" = ${colorGenotype === null ? null : JSON.stringify(colorGenotype)}::jsonb,
        "appearanceGenome" = ${appearanceGenome === null ? null : JSON.stringify(appearanceGenome)}::jsonb
    WHERE id = ${horse.id}
  `;
  ids[label] = horse.id;
}

/** Every column of the owned rows, to prove the audit changed nothing. */
const snapshot = () => prisma.$queryRaw`SELECT * FROM horses WHERE id = ANY(${Object.values(ids)}::int[]) ORDER BY id`;

/** The real client, reduced to reads: any write the audit tried would throw. */
const readOnlyClient = { $queryRaw: (...args) => prisma.$queryRaw(...args) };

const run = () =>
  auditAppearanceGenomeEquivalence({
    client: readOnlyClient,
    horseIds: Object.values(ids),
    batchSize: 3,
    log: () => {},
  });

beforeAll(async () => {
  await horseWith('matching', 'Mare', bay, buildAppearanceGenomeRecord(bay, 'Mare'));
  await horseWith('edxw', 'Stallion', edenWhiteChestnut, buildAppearanceGenomeRecord(edenWhiteChestnut, 'Stallion'));
  await horseWith('pearlCream', 'Mare', pearlSlotCream, buildAppearanceGenomeRecord(pearlSlotCream, 'Mare'));
  await horseWith('mismatch', 'Mare', misspelledGray, buildAppearanceGenomeRecord(misspelledGray, 'Mare'));
  await horseWith('missing', 'Mare', bay, null);
  await horseWith('stale', 'Mare', bay, buildAppearanceGenomeRecord({ ...bay, A_Agouti: 'a/a' }, 'Mare'));
  await horseWith('unreadable', 'Colt', bay, { recordVersion: 99 });
  await horseWith('quarantined', 'Mare', 'E/e', buildAppearanceGenomeRecord('E/e', 'Mare'));
  await horseWith('noGenotype', 'Mare', null, null);
}, 60000);

afterAll(async () => {
  const all = Object.values(ids);
  const { count } = await prisma.horse.deleteMany({ where: { id: { in: all } } });
  expect(count).toBe(all.length);
});

describe('audit-appearance-genome-equivalence', () => {
  it('counts record states, matches, named gaps and unexpected mismatches with horse ids', async () => {
    const summary = await run();
    expect(summary).toMatchObject({
      scanned: 9,
      noGenotype: 1,
      records: { current: 4, missing: 1, stale: 1, unreadable: 1, quarantined: 1 },
      otherRejections: 0,
      horsesFullyMatching: 1,
      horsesWithExpectedGaps: 2,
      horsesWithUnexpectedMismatches: 1,
      expectedGaps: {
        edxwActsAsExtension: { horses: 1, horseIds: [ids.edxw] },
        pearlSlotCreamUnreadByLiveEngine: { horses: 1, horseIds: [ids.pearlCream] },
      },
      unexpectedMismatches: { grayPresent: { horses: 1, horseIds: [ids.mismatch] } },
      rejectedIds: {
        missing: [ids.missing],
        stale: [ids.stale],
        unreadable: [ids.unreadable],
        quarantined: [ids.quarantined],
        other: [],
      },
    });
    // Twenty-four channels per current horse: twenty-two compared plus two the live engine lacks.
    const outcomes = Object.values(summary.channelOutcomes).reduce((a, b) => a + b, 0);
    expect(outcomes).toBe(4 * 24);
    // edxw: base pigment; pearlCream: cream copies and pearl expression.
    expect(summary.channelOutcomes.expectedLegacyGap).toBe(3);
    expect(summary.channelOutcomes.unexpectedMismatch).toBe(1);
  });

  it('writes nothing: every column of every horse is unchanged', async () => {
    const before = await snapshot();
    await run();
    await run();
    expect(await snapshot()).toEqual(before);
  });

  it('prints only counts and horse ids, never a genotype or a fingerprint', async () => {
    const lines = [];
    await auditAppearanceGenomeEquivalence({
      client: readOnlyClient,
      horseIds: Object.values(ids),
      log: l => lines.push(l),
    });
    const printed = lines.join('\n');
    expect(printed).not.toContain('E_Extension');
    expect(printed).not.toContain(legacyGenotypeFingerprint(bay));
    expect(printed).not.toContain('postgres');
  });
});

/**
 * Welsh Cob Section D: how common Dun is (Equoria-iv7um, 2027-01-01). Game estimates, never shown to players.
 *
 * Old contract: 4 in 100 new horses carried Dun, with no source in the breed file; no test held it. Ruling Q-DESK-969 A (a gene
 * only known from a lab study: about 1 in 200 founders, never more), read here as the ceiling for a gene the breed already has.
 * New contract: 1 in 200 carry it. The allowed pairs stay, so horses that have Dun keep it and pass it on.
 *
 * Shares by enumeration through the real namer, in percent of all new horses. 0.44 have Dun and are not gray; 0.4373 have a
 * name that says so (a roan dun with one Cream, and a seal brown dun with two, are named for those).
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { misses, readBreed, runStream } from './coatStreamSuite.mjs';

const rolls = 400000;
const isDunName = name => /Dun|Grulla/.test(name);

describe('Welsh Cob Section D coat colors (Equoria-iv7um)', () => {
  let profile;
  let stream;

  beforeAll(() => {
    ({ profile } = readBreed('Welsh Cob Section D'));
    stream = runStream(profile, { rolls, seeds: [20270108, 20270109] });
  }, 120000);

  it('has Dun in 1 new horse in 200, and every pair it had', () => {
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd1', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/nd1': 0.005, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.745 });
  });

  it('rolls the Dun genes and the Dun names at their shares', () => {
    const dunNames = [...stream.names].filter(([name]) => isDunName(name));
    expect(dunNames.map(([name]) => name)).toEqual(expect.arrayContaining(['Bay Dun', 'Red Dun', 'Grulla']));
    const counts = new Map([...stream.genotypes, ['a Dun name', dunNames.reduce((sum, [, count]) => sum + count, 0)]]);
    const shares = [
      ['D_Dun D/nd1', 0.5],
      ['D_Dun nd1/nd1', 10],
      ['D_Dun nd1/nd2', 15],
      ['D_Dun nd2/nd2', 74.5],
      ['a Dun name', 0.4373],
    ];
    expect(misses(counts, shares, rolls, 0.3)).toEqual([]);
    expect(stream.offList).toBe(0);
    expect([...stream.wrongCreamNames]).toEqual([]);
  });
});

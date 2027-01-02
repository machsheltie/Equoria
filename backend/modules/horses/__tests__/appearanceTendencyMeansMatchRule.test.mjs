/**
 * Guard (Equoria-r9xfn): every breed seed's hidden appearance-tendency means match the rule in
 * backend/scripts/generate-appearance-tendency-means.mjs. The script writes the means once and never
 * overwrites them, so a color edit that changes a breed's Agouti weights or shading odds and forgets
 * the means leaves new horses drawing from the old breed mean. That fails here.
 *
 * The exceptions are the script's own lists: breedMeanOverrides (sourced values and unknown means) and
 * breedsWithoutBay. An unknown mean is checked by status only; its frozen value is pinned in
 * breedProfileData.test.mjs.
 *
 * Reads the real seed files; no database, nothing mocked.
 */
import { describe, it, expect } from '@jest/globals';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  breedMeanOverrides,
  breedsDir,
  breedsWithoutBay,
  readSeedFile,
  ruleComputedMeans,
  staleAppearanceTendencyMeans,
} from '../../../scripts/generate-appearance-tendency-means.mjs';
import { breedRosterCount } from '../../../__tests__/helpers/breedRosterCount.mjs';

const seeds = new Map(
  readdirSync(breedsDir)
    .filter(file => file.endsWith('.txt'))
    .map(file => readSeedFile(join(breedsDir, file)))
    .map(({ name, profile }) => [name, profile]),
);
const copyOf = name => JSON.parse(JSON.stringify(seeds.get(name)));

describe('breed seed appearance-tendency means match the rule (Equoria-r9xfn)', () => {
  it('no breed seed holds a stale mean', () => {
    expect(seeds.size).toBe(breedRosterCount);
    expect([...seeds].flatMap(([name, profile]) => staleAppearanceTendencyMeans(name, profile))).toEqual([]);
  });

  it('catches an Agouti edit that forgets the mean', () => {
    const profile = copyOf('Camargue horse');
    profile.appearanceTendencyMeans.bayBlackDistribution.value = 500;
    expect(staleAppearanceTendencyMeans('Camargue horse', profile)).toEqual([
      // 559 before wild bay came out of plain bay (Equoria-j6cg4, owner ruling 2026-12-22; authorises this change to an existing test).
      'Camargue horse bayBlackDistribution: seed 500 derived, rule 557 derived',
    ]);
  });

  it.each([
    ['sooty', 0],
    ['pangare', 0],
    ['flaxen', 0],
  ])('catches a changed %s chance that forgets the mean', (trait, expected) => {
    const profile = copyOf('Thoroughbred');
    profile.booleanModifiersPrevalence[trait] = 0;
    profile.appearanceTendencyMeans[trait] = { value: 400, status: 'derived' };
    expect(staleAppearanceTendencyMeans('Thoroughbred', profile)).toEqual([
      `Thoroughbred ${trait}: seed 400 derived, rule ${expected} derived`,
    ]);
  });

  it('catches a missing means block and an override or unknown status the script does not list', () => {
    const missing = copyOf('Thoroughbred');
    delete missing.appearanceTendencyMeans;
    expect(staleAppearanceTendencyMeans('Thoroughbred', missing)).toHaveLength(4);
    for (const status of ['override', 'unknown']) {
      const profile = copyOf('Thoroughbred');
      profile.appearanceTendencyMeans.sooty.status = status;
      expect(staleAppearanceTendencyMeans('Thoroughbred', profile)).toHaveLength(1);
    }
  });

  it('holds a listed override to its value, and an unknown mean to its status only', () => {
    const exmoor = copyOf('Exmoor pony');
    expect(exmoor.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 650, status: 'override' });
    exmoor.appearanceTendencyMeans.bayBlackDistribution.value = 517;
    expect(staleAppearanceTendencyMeans('Exmoor pony', exmoor)).toHaveLength(1);

    const auvergne = copyOf('Auvergne');
    auvergne.appearanceTendencyMeans.sooty.value += 8;
    expect(staleAppearanceTendencyMeans('Auvergne', auvergne)).toEqual([]);
    auvergne.appearanceTendencyMeans.sooty.status = 'derived';
    expect(staleAppearanceTendencyMeans('Auvergne', auvergne)).toHaveLength(1);
  });

  it('a no-bay breed keeps 500 only while it cannot be bay', () => {
    // Old contract: the Nivernais had a few bays and a mean from the rule. Q-DESK-1319 (Equoria-dklvd.4): black only.
    expect(breedsWithoutBay).toContain('Nivernais');
    for (const name of breedsWithoutBay) {
      expect([name, ruleComputedMeans(seeds.get(name)).bayBlackDistribution]).toEqual([name, null]);
      const profile = copyOf(name);
      profile.alleleWeights.A_Agouti = { 'a/a': 0.5, 'At/a': 0.5 };
      expect(staleAppearanceTendencyMeans(name, profile)).toHaveLength(1);
    }
  });

  it('every listed exception is a real breed', () => {
    const listed = [...Object.keys(breedMeanOverrides), ...breedsWithoutBay];
    expect(listed.filter(name => !seeds.has(name))).toEqual([]);
  });
});

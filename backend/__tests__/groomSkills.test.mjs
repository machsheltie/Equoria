/**
 * The pure rules of a groom's strong and weak skills (Equoria-ywieu.2, owner ruling
 * Q-DESK-871 A): a groom draws one item per skill where a rider draws disciplines, and a
 * groom's old discipline items become skills in place. Seeded randomness; no database.
 */

import { describe, it, expect } from '@jest/globals';
import { groomItemsWithSkills, groomSkillNames } from '../constants/groomSkills.mjs';
import { drawGrowthItems, growthItemTotal } from '../constants/staffGrowth.mjs';

const skillNames = ['Care and Turnout', 'Bonding', 'Youngstock Handling', 'Show Handling'];

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const pools = {
  traits: ['brave', 'curious', 'fearful', 'aloof', 'focused', 'heart'],
  disciplines: ['Dressage', 'Racing', 'Hunter', 'Polo', 'Reining'],
  temperaments: ['Calm', 'Bold', 'Lazy'],
  breedIds: [1, 2, 3],
};

const item = (kind, value, sign = 'positive', revealed = false) => ({ kind, value, sign, revealed });

describe('groom skills (Equoria-ywieu.2)', () => {
  it('names the four skills of Q-DESK-543, in order', () => {
    expect(groomSkillNames).toEqual(skillNames);
  });

  it('a groom draws the four skills once each, strong or weak, and no discipline', () => {
    const signsSeen = new Map(skillNames.map(name => [name, new Set()]));
    for (let seed = 1; seed <= 60; seed++) {
      const items = drawGrowthItems(pools, seeded(seed), 'groom');
      expect(items).toHaveLength(growthItemTotal);
      const count = kind => items.filter(i => i.kind === kind).length;
      expect([count('trait'), count('skill'), count('temperament'), count('breed')]).toEqual([4, 4, 2, 2]);
      expect(items.every(i => i.revealed === false)).toBe(true);
      const skills = items.filter(i => i.kind === 'skill');
      expect(skills.map(i => i.value).sort()).toEqual([...skillNames].sort());
      skills.forEach(i => signsSeen.get(i.value).add(i.sign));
    }
    for (const name of skillNames) {
      expect([name, [...signsSeen.get(name)].sort()]).toEqual([name, ['negative', 'positive']]);
    }
  });

  it('a rider still draws disciplines and never a skill', () => {
    for (const items of [drawGrowthItems(pools, seeded(3)), drawGrowthItems(pools, seeded(3), 'rider')]) {
      expect(items.filter(i => i.kind === 'discipline')).toHaveLength(4);
      expect(items.filter(i => i.kind === 'skill')).toEqual([]);
    }
  });

  it('old disciplines become the skills in stored order, keeping place, sign and reveal', () => {
    const old = [
      item('discipline', 'Racing', 'negative', true),
      item('trait', 'brave', 'negative', true),
      item('discipline', 'Dressage', 'positive', false),
      item('breed', 2),
      item('discipline', 'Polo', 'negative', false),
      item('discipline', 'Hunter', 'positive', true),
    ];
    const before = old.map(i => ({ ...i }));
    expect(groomItemsWithSkills(old)).toEqual([
      item('skill', 'Care and Turnout', 'negative', true),
      item('trait', 'brave', 'negative', true),
      item('skill', 'Bonding', 'positive', false),
      item('breed', 2),
      item('skill', 'Youngstock Handling', 'negative', false),
      item('skill', 'Show Handling', 'positive', true),
    ]);
    expect(old).toEqual(before);
  });

  it('hands back the very same list when there is nothing to convert', () => {
    const converted = groomItemsWithSkills(drawGrowthItems(pools, seeded(5)));
    const fresh = drawGrowthItems(pools, seeded(5), 'groom');
    for (const same of [converted, fresh, [], undefined, null]) {
      expect(groomItemsWithSkills(same)).toBe(same);
    }
  });
});

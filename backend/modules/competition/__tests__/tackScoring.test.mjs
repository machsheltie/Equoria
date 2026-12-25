/**
 * tackScoring.test.mjs (Equoria-k1p62.2)
 *
 * Owner decision A + D (2026-10-23, epic Equoria-k1p62): only the saddle and
 * bridle slots score. Discipline tack gives +5 each, ONLY in its own
 * discipline (0 in any other); All Purpose tack gives +2 each in any
 * discipline. Flat points, so the most tack can add is +10. Decorations score
 * nothing in a discipline show.
 *
 * The table below pins how every saddle and bridle that exists today is
 * classified: the tack shop catalogue's `disciplines` list (empty = All
 * Purpose) and the crafted items' recipes.
 * Pure: no database.
 */

import { describe, it, expect } from '@jest/globals';
import { tackCatalogItems } from '../../economy/index.mjs';
import { craftedItemRecipes } from '../../crafting/index.mjs';
import { themedMaterials } from '../../../constants/themedMaterials.mjs';
import { isKnownDiscipline } from '../rules/disciplineRules.mjs';
import {
  allPurposeTackPoints,
  conformationTackPoints,
  disciplineTackPoints,
  tackItemDisciplines,
  tackPoints,
} from '../rules/tackScoring.mjs';

const allPurpose = 'All Purpose';

/** The 24 competition disciplines (bible Vol 13 table + Pleasure Driving). */
const disciplines = [
  'Western Pleasure',
  'Reining',
  'Cutting',
  'Barrel Racing',
  'Roping',
  'Team Penning',
  'Rodeo',
  'Hunter',
  'Saddleseat',
  'Endurance',
  'Eventing',
  'Dressage',
  'Show Jumping',
  'Vaulting',
  'Polo',
  'Cross Country',
  'Combined Driving',
  'Fine Harness',
  'Gaited',
  'Gymkhana',
  'Steeplechase',
  'Racing',
  'Harness Racing',
  'Pleasure Driving',
];

/**
 * Owner rulings q02/q03/q05 (2026-10-23): every saddle, harness and bridle is
 * for ONE discipline; each of the 24 disciplines has one of each (a harness for
 * the driving disciplines, in the saddle slot); the four hallucinated crafted
 * items are gone. Items sold before the ruling as multi-discipline tack stay as
 * hidden aliases of one discipline, so a horse wearing one keeps a valid item.
 */
const drivingDisciplines = ['Combined Driving', 'Fine Harness', 'Harness Racing', 'Pleasure Driving'];
const slugOf = name => name.toLowerCase().replaceAll(' ', '-');
const saddleIdFor = discipline => {
  if (drivingDisciplines.includes(discipline)) {
    return discipline === 'Fine Harness' ? 'fine-harness' : `${slugOf(discipline)}-harness`;
  }
  return `${slugOf(discipline)}-saddle`;
};

const expectedClassification = { saddle: {}, bridle: {} };
for (const discipline of disciplines) {
  expectedClassification.saddle[saddleIdFor(discipline)] = [discipline];
  expectedClassification.bridle[`${slugOf(discipline)}-bridle`] = [discipline];
}
Object.assign(expectedClassification.saddle, {
  'all-purpose-saddle': allPurpose,
  // Owner ruling 2026-12-08 (Q-DESK-529 C): the All Purpose Harness is made for
  // the four driving disciplines (+2 there; see the driving tests below).
  'all-purpose-harness': drivingDisciplines,
  // Sold as multi-discipline saddles; now the first discipline they listed.
  'jumping-saddle': ['Show Jumping'],
  'western-saddle': ['Western Pleasure'],
  'racing-exercise-saddle': ['Racing'],
});
Object.assign(expectedClassification.bridle, {
  'all-purpose-bridle': allPurpose,
  'snaffle-bridle': ['Dressage'],
  hackamore: ['Western Pleasure'],
  'double-bridle': ['Dressage'],
  'figure-eight-bridle': ['Show Jumping'],
  // The one crafted bridle that scores.
  'crafted-precision-bridle': ['Dressage'],
});

const asExpected = own => (own.length === 0 ? allPurpose : own);

describe('tack item classification (decision A)', () => {
  it('classifies every saddle and bridle in the shop catalogue and the crafting recipes', () => {
    const shopItems = [...tackCatalogItems('saddle'), ...tackCatalogItems('bridle')];
    const craftedItems = [...craftedItemRecipes('saddle'), ...craftedItemRecipes('bridle')];
    const actual = { saddle: {}, bridle: {} };
    for (const item of shopItems) {
      actual[item.category][item.id] = asExpected(tackItemDisciplines(item.category, item.id));
    }
    for (const recipe of craftedItems) {
      actual[recipe.resultCategory][recipe.result] = asExpected(
        tackItemDisciplines(recipe.resultCategory, recipe.result),
      );
    }
    expect(actual).toEqual(expectedClassification);
  });

  it('every listed discipline is a competition discipline', () => {
    for (const slot of Object.keys(expectedClassification)) {
      for (const own of Object.values(expectedClassification[slot])) {
        if (own !== allPurpose) {
          for (const discipline of own) {
            expect(disciplines).toContain(discipline);
          }
        }
      }
    }
  });

  it('an item in the wrong slot, or an unknown id, is not tack', () => {
    expect(tackItemDisciplines('bridle', 'dressage-saddle')).toBeNull();
    expect(tackItemDisciplines('saddle', 'leather-halter')).toBeNull();
    expect(tackItemDisciplines('saddle', 'no-such-saddle')).toBeNull();
  });
});

describe('tackPoints (decision A, flat points)', () => {
  it('pins the owner numbers', () => {
    expect(disciplineTackPoints).toBe(5);
    expect(allPurposeTackPoints).toBe(2);
  });

  it('the test list is the 24 competition disciplines', () => {
    expect(new Set(disciplines).size).toBe(24);
    expect(disciplines.every(isKnownDiscipline)).toBe(true);
  });

  it('discipline tack scores +5 each in its own disciplines and 0 in every other', () => {
    for (const discipline of disciplines) {
      const ownSaddle = discipline === 'Dressage' ? 5 : 0;
      const ownBridle = discipline === 'Show Jumping' ? 5 : 0;
      expect(tackPoints({ saddle: 'dressage-saddle', bridle: 'show-jumping-bridle' }, discipline)).toBe(
        ownSaddle + ownBridle,
      );
    }
  });

  // Old contract (2026-10-23): the All Purpose pair scored +4 in every discipline.
  // Owner ruling 2026-12-08 (Q-DESK-529 C): in the four driving disciplines the
  // All Purpose Saddle adds nothing (a harness takes the saddle's place); the All
  // Purpose Bridle keeps its +2 everywhere.
  it('All Purpose tack scores +2 each in every discipline, except the saddle in driving', () => {
    for (const discipline of disciplines) {
      const saddle = drivingDisciplines.includes(discipline) ? 0 : 2;
      expect(tackPoints({ saddle: 'all-purpose-saddle', bridle: 'all-purpose-bridle' }, discipline)).toBe(saddle + 2);
    }
  });

  it('caps at +10: one saddle and one bridle', () => {
    expect(tackPoints({ saddle: 'dressage-saddle', bridle: 'dressage-bridle' }, 'Dressage')).toBe(10);
  });

  it('mixes discipline and All Purpose tack', () => {
    expect(tackPoints({ saddle: 'dressage-saddle', bridle: 'all-purpose-bridle' }, 'Dressage')).toBe(7);
    expect(tackPoints({ saddle: 'dressage-saddle', bridle: 'all-purpose-bridle' }, 'Racing')).toBe(2);
  });

  it('a harness takes the saddle slot and scores +5 in its own driving discipline only', () => {
    expect(tackPoints({ saddle: 'pleasure-driving-harness' }, 'Pleasure Driving')).toBe(5);
    expect(tackPoints({ saddle: 'pleasure-driving-harness' }, 'Combined Driving')).toBe(0);
    expect(
      tackPoints({ saddle: 'pleasure-driving-harness', bridle: 'pleasure-driving-bridle' }, 'Pleasure Driving'),
    ).toBe(10);
  });

  it('an item deleted by owner ruling q05 scores nothing', () => {
    for (const id of [
      'crafted-simple-bridle',
      'crafted-dyed-bridle',
      'crafted-event-saddle',
      'crafted-legacy-tack-set',
    ]) {
      expect(tackPoints({ saddle: id, bridle: id }, 'Dressage')).toBe(0);
      expect(tackItemDisciplines('saddle', id)).toBeNull();
      expect(tackItemDisciplines('bridle', id)).toBeNull();
    }
  });

  it('ignores the stored bonus mirrors, decorations and every other slot', () => {
    expect(tackPoints({ saddleBonus: 7, bridleBonus: 5 }, 'Racing')).toBe(0);
    expect(
      tackPoints(
        {
          halter: 'show-halter',
          reins: 'laced-reins',
          breastplate: 'hunting-breastplate',
          decorations: ['parade-blanket', 'show-ribbon'],
        },
        'Hunter',
      ),
    ).toBe(0);
    // The mirror never overrides the item in the slot.
    expect(tackPoints({ saddle: 'racing-saddle', saddleBonus: 7 }, 'Racing')).toBe(5);
  });

  it('scores nothing for missing, malformed or unknown tack, or a non-competition discipline', () => {
    for (const tack of [null, undefined, 'dressage-saddle', ['dressage-saddle'], 42, {}]) {
      expect(tackPoints(tack, 'Dressage')).toBe(0);
    }
    expect(tackPoints({ saddle: 'no-such-saddle', bridle: 7 }, 'Dressage')).toBe(0);
    expect(tackPoints({ saddle: 'all-purpose-saddle' }, 'Obedience Training')).toBe(0);
  });
});

/**
 * Owner ruling 2026-12-08 (Q-DESK-529 C): in the four driving disciplines the
 * saddle place counts only a harness. The All Purpose Saddle adds nothing
 * there; the All Purpose Bridle keeps its +2; the new All Purpose Harness adds
 * +2 in all four driving disciplines (and, being a harness, nothing elsewhere).
 */
describe('driving disciplines: a harness in the saddle place (Q-DESK-529 C)', () => {
  const ridden = disciplines.filter(discipline => !drivingDisciplines.includes(discipline));

  it('the All Purpose Saddle adds nothing in the four driving disciplines and +2 everywhere else', () => {
    for (const discipline of drivingDisciplines) {
      expect(tackPoints({ saddle: 'all-purpose-saddle' }, discipline)).toBe(0);
    }
    for (const discipline of ridden) {
      expect(tackPoints({ saddle: 'all-purpose-saddle' }, discipline)).toBe(allPurposeTackPoints);
    }
  });

  it('the All Purpose Bridle keeps +2 in every discipline, driving included', () => {
    for (const discipline of disciplines) {
      expect(tackPoints({ bridle: 'all-purpose-bridle' }, discipline)).toBe(allPurposeTackPoints);
    }
  });

  it('the All Purpose Harness adds +2 in all four driving disciplines and nothing in the others', () => {
    for (const discipline of drivingDisciplines) {
      expect(tackPoints({ saddle: 'all-purpose-harness' }, discipline)).toBe(allPurposeTackPoints);
      expect(tackPoints({ saddle: 'all-purpose-harness', bridle: 'all-purpose-bridle' }, discipline)).toBe(4);
    }
    for (const discipline of ridden) {
      expect(tackPoints({ saddle: 'all-purpose-harness' }, discipline)).toBe(0);
    }
  });

  it("each driving discipline's own harness still adds +5 there, +10 with its own bridle", () => {
    for (const discipline of drivingDisciplines) {
      const harness = saddleIdFor(discipline);
      expect(tackPoints({ saddle: harness }, discipline)).toBe(disciplineTackPoints);
      expect(tackPoints({ saddle: harness, bridle: `${slugOf(discipline)}-bridle` }, discipline)).toBe(10);
      expect(tackPoints({ saddle: harness, bridle: 'all-purpose-bridle' }, discipline)).toBe(7);
    }
  });

  it('a discipline saddle still adds nothing in a driving discipline', () => {
    expect(tackPoints({ saddle: 'dressage-saddle', bridle: 'all-purpose-bridle' }, 'Combined Driving')).toBe(2);
  });
});

/**
 * Owner rulings 2026-12-08: the Show Halter and the Show Lead Rope count in
 * Conformation Shows as strong as regular tack, +5 each (Q-DESK-531 B; the 5
 * each from BF-04-FINAL, 2026-12-04); a Basic Halter (the Leather Halter, the
 * Foal Halter and the Leathersmith's Handcrafted Halter) gives +2 there
 * (Q-DESK-530). A horse wears one halter and one lead rope, so at most +10.
 */
describe('conformationTackPoints (Q-DESK-530, Q-DESK-531)', () => {
  it('nothing worn scores 0', () => {
    for (const tack of [null, undefined, {}, 'show-halter', ['show-halter'], 42]) {
      expect(conformationTackPoints(tack)).toBe(0);
    }
  });

  it('the Show Halter and the Show Lead Rope give +5 each, +10 together', () => {
    expect(conformationTackPoints({ halter: 'show-halter' })).toBe(5);
    expect(conformationTackPoints({ leadRope: 'show-lead-rope' })).toBe(5);
    expect(conformationTackPoints({ halter: 'show-halter', leadRope: 'show-lead-rope' })).toBe(10);
  });

  it('every Basic Halter gives +2, +7 with the Show Lead Rope', () => {
    for (const halter of ['leather-halter', 'foal-halter', 'crafted-basic-halter']) {
      expect(conformationTackPoints({ halter })).toBe(2);
      expect(conformationTackPoints({ halter, leadRope: 'show-lead-rope' })).toBe(7);
    }
  });

  it('ridden tack, decorations, unknown ids and items in the wrong slot count nothing', () => {
    expect(
      conformationTackPoints({
        saddle: 'dressage-saddle',
        bridle: 'all-purpose-bridle',
        decorations: ['parade-blanket', 'show-ribbon'],
      }),
    ).toBe(0);
    expect(conformationTackPoints({ halter: 'dressage-saddle', leadRope: 'show-halter' })).toBe(0);
    expect(conformationTackPoints({ halter: 'no-such-halter', leadRope: 7 })).toBe(0);
  });

  it('halters and lead ropes still add nothing in a ridden or driving show', () => {
    for (const discipline of disciplines) {
      expect(tackPoints({ halter: 'show-halter', leadRope: 'show-lead-rope' }, discipline)).toBe(0);
      expect(tackPoints({ halter: 'leather-halter' }, discipline)).toBe(0);
    }
  });
});

describe('themed crafted tack scores exactly as the ordinary item (Equoria-hmm14.3, Q-DESK-981 A)', () => {
  it.each(themedMaterials.map(material => material.code))('%s', code => {
    const halter = `crafted-basic-halter-${code}`;
    expect(conformationTackPoints({ halter })).toBe(2);
    expect(conformationTackPoints({ halter, leadRope: 'show-lead-rope' })).toBe(7);

    const bridle = `crafted-precision-bridle-${code}`;
    expect(tackItemDisciplines('bridle', bridle)).toEqual(['Dressage']);
    for (const discipline of disciplines) {
      expect(tackPoints({ bridle }, discipline)).toBe(discipline === 'Dressage' ? 5 : 0);
      expect(tackPoints({ halter, blanket: `crafted-cloth-blanket-${code}` }, discipline)).toBe(0);
    }
  });

  it('counts nothing in the wrong place', () => {
    expect(tackItemDisciplines('saddle', 'crafted-precision-bridle-snowflakeLace')).toBeNull();
    expect(tackPoints({ saddle: 'crafted-precision-bridle-snowflakeLace' }, 'Dressage')).toBe(0);
    expect(conformationTackPoints({ leadRope: 'crafted-basic-halter-snowflakeLace' })).toBe(0);
  });
});

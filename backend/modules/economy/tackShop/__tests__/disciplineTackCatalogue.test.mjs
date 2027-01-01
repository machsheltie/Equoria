/**
 * disciplineTackCatalogue.test.mjs (Equoria-k1p62, Equoria-cv3if)
 *
 * Owner rulings 2026-10-23:
 *   q02  each saddle or bridle is for ONE discipline; only the All Purpose pair
 *        covers every discipline.
 *   q03  one +5 saddle and one +5 bridle for EVERY discipline; the driving
 *        disciplines wear a harness where the others use a saddle.
 *   q05  Handcrafted Bridle, Dyed Leather Bridle, Artisan Event Saddle and
 *        Legacy Tack Set are deleted.
 *   q32  tack that does not score is "Coming soon" and carries no effect text.
 *
 * Real catalogue and recipe data, no mocks. Discipline names come from the one
 * discipline list (constants/schema.mjs).
 */

import { describe, it, expect } from '@jest/globals';
import { DISCIPLINES } from '../../../../constants/schema.mjs';
import { allTackItems, tackCatalogItems } from '../services/tackInventory.mjs';
import { themedMaterials } from '../../../../constants/themedMaterials.mjs';
import { craftedItemRecipe, craftedItemRecipes } from '../../../crafting/index.mjs';
import { themeItemReleaseProblem } from '../services/themeItemReleaseGate.mjs';
import { tackCountsIn } from '../services/tackWearRules.mjs';

const disciplineNames = Object.values(DISCIPLINES);
const allRecipes = ['saddle', 'bridle', 'halter', 'blanket', 'cosmetic'].flatMap(craftedItemRecipes);
const drivingDisciplines = ['Combined Driving', 'Fine Harness', 'Harness Racing', 'Pleasure Driving'];
const visible = items => items.filter(item => !item.isLegacyAlias);
// Owner ruling 2026-12-08 (Q-DESK-529 C): the All Purpose Harness lists the
// four driving disciplines but is All Purpose (+2), not a +5 discipline item.
const discipline5 = items => visible(items).filter(item => item.disciplines.length > 0 && !item.allPurpose);

describe('one +5 saddle or harness and one +5 bridle per discipline (q02, q03)', () => {
  it('has exactly one discipline saddle or harness per discipline, each for that discipline alone', () => {
    const saddles = discipline5(tackCatalogItems('saddle'));
    expect(saddles.every(item => item.disciplines.length === 1)).toBe(true);
    expect(saddles.map(item => item.disciplines[0]).sort()).toEqual([...disciplineNames].sort());
  });

  it('has exactly one discipline bridle per discipline, each for that discipline alone', () => {
    const bridles = discipline5(tackCatalogItems('bridle'));
    expect(bridles.every(item => item.disciplines.length === 1)).toBe(true);
    expect(bridles.map(item => item.disciplines[0]).sort()).toEqual([...disciplineNames].sort());
  });

  it('names a harness for the driving disciplines and a saddle for the rest', () => {
    for (const item of discipline5(tackCatalogItems('saddle'))) {
      const [name] = item.disciplines;
      const noun = drivingDisciplines.includes(name) ? 'Harness' : 'Saddle';
      expect(item.name).toBe(name.endsWith(noun) ? name : `${name} ${noun}`);
    }
    for (const item of discipline5(tackCatalogItems('bridle'))) {
      expect(item.name).toBe(`${item.disciplines[0]} Bridle`);
    }
  });

  it('keeps the All Purpose saddle and bridle as the only items for every discipline', () => {
    const allPurpose = ['saddle', 'bridle'].flatMap(slot =>
      visible(tackCatalogItems(slot)).filter(item => item.disciplines.length === 0),
    );
    expect(allPurpose.map(item => item.id).sort()).toEqual(['all-purpose-bridle', 'all-purpose-saddle']);
  });

  // Old contract: every All Purpose item read '+2 all disciplines'. Owner ruling
  // 2026-12-08 (Q-DESK-529 C): the All Purpose Saddle adds nothing in driving,
  // and the All Purpose Harness adds +2 in the four driving disciplines only.
  it('labels every scoring item with what it scores', () => {
    const allPurposeLabels = {
      'all-purpose-saddle': '+2 all disciplines except driving',
      'all-purpose-bridle': '+2 all disciplines',
      'all-purpose-harness': '+2 in Combined Driving, Fine Harness, Harness Racing and Pleasure Driving shows',
    };
    for (const item of [...tackCatalogItems('saddle'), ...tackCatalogItems('bridle')]) {
      expect(item.bonus).toBe(allPurposeLabels[item.id] ?? `+5 in ${item.disciplines[0]} shows`);
    }
  });

  it('gives every item an unique id', () => {
    const ids = allTackItems().map(item => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('the four hallucinated crafted items are gone (q05)', () => {
  const retiredResults = [
    'crafted-simple-bridle',
    'crafted-dyed-bridle',
    'crafted-event-saddle',
    'crafted-legacy-tack-set',
  ];
  const retiredNames = ['Handcrafted Bridle', 'Dyed Leather Bridle', 'Artisan Event Saddle', 'Legacy Tack Set'];

  it('has no recipe for them', () => {
    expect(allRecipes.filter(r => retiredResults.includes(r.result))).toEqual([]);
    expect(allRecipes.filter(r => retiredNames.includes(r.resultName) || retiredNames.includes(r.name))).toEqual([]);
  });

  it('has no shop item with those names', () => {
    expect(allTackItems().filter(item => retiredNames.includes(item.name))).toEqual([]);
  });
});

describe('tack that does not score is Coming soon with no effect text (q32)', () => {
  // Decorations were exempt until Equoria-dqnz1 (owner q32/q23): they score
  // only in parades, which did not score then, so they were marked comingSoon.
  // Old contract: only saddles and bridles scored. Owner rulings 2026-12-08
  // (Q-DESK-530, Q-DESK-531): halters and lead ropes score in Conformation Shows.
  const scoring = ['saddle', 'bridle', 'halter', 'leadRope'];
  // Old contract (Equoria-dqnz1): decorations were non-scoring and Coming soon.
  // New (Equoria-6y89o, Q-DESK-486/519): the five store decorations score 2.5
  // each in a Parade, so they are on sale; they still carry no effect text.
  const storeDecorationIds = ['show-ribbon', 'braided-mane-wrap', 'parade-blanket', 'glitter-spray', 'floral-browband'];

  // (Equoria-nmjcv) Old contract (2026-10-23): every non-scoring shop item is Coming soon. New
  // (Q-DESK-899 A): leg wraps, reins and breastplates are looks only instead.
  const looksOnlyCategories = ['legWraps', 'reins', 'breastplate'];

  // Old contract: this took in the pads, girths and surcingle. Owner ruling
  // Q-DESK-1277 A: they are looks only too, so the monthly-theme decoration is left.
  it('marks every other non-scoring shop item comingSoon and strips effect fields', () => {
    const items = allTackItems().filter(
      item =>
        !scoring.includes(item.category) &&
        !looksOnlyCategories.includes(item.category) &&
        !['saddlePad', 'girth'].includes(item.category) &&
        !storeDecorationIds.includes(item.id),
    );
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item.comingSoon).toBe(true);
      expect(item.bonus).toBeUndefined();
      expect(item.numericBonus).toBeUndefined();
      expect(item.presenceBonus).toBeUndefined();
    }
  });

  it('sells leg wraps, reins and breastplates as looks only (Q-DESK-899 A)', () => {
    const items = allTackItems().filter(item => looksOnlyCategories.includes(item.category));
    expect(items.map(item => item.id).sort()).toEqual([
      'five-point-breastplate',
      'hunting-breastplate',
      'laced-reins',
      'polo-wraps',
      'rubber-reins',
      'splint-boots',
      'sport-medicine-boots',
    ]);
    for (const item of items) {
      expect(item.comingSoon).toBeUndefined();
      expect(item.bonus).toBeUndefined();
      expect(item.numericBonus).toBeUndefined();
      expect(item.presenceBonus).toBeUndefined();
      expect(item.isCosmetic).toBe(true);
      expect(item.disciplines).toEqual([]);
      expect(tackCountsIn(item)).toEqual([]);
      expect(themeItemReleaseProblem(item.id)).toBe(
        `${item.name} is looks only and adds no points, so it cannot be a theme piece or a weekly reward.`,
      );
    }
  });

  // Equoria-8w11b: a looks-only item has no effect in shows, so its description
  // says what it looks like and promises no support, grip or stability.
  it('describes each looks-only item by its looks alone (Equoria-8w11b)', () => {
    const items = allTackItems().filter(item => looksOnlyCategories.includes(item.category));
    expect(Object.fromEntries(items.map(item => [item.id, item.description]))).toEqual({
      'polo-wraps': 'Soft fleece wraps in a classic stable style.',
      'splint-boots': 'Hard-shell boots with a smooth molded finish.',
      'sport-medicine-boots': 'Tall padded boots with a bold, sporty shape.',
      'rubber-reins': 'Leather reins with textured rubber panels.',
      'laced-reins': 'Hand-laced leather reins with a neat woven pattern.',
      'hunting-breastplate': 'Three-point breastplate in the traditional hunting style.',
      'five-point-breastplate': 'Full chest breastplate with five leather straps.',
    });
  });

  // Old contract (q32, 2026-10-23): the pads, the girths and the surcingle did not
  // score and were Coming soon, and two of them listed disciplines. Owner ruling
  // Q-DESK-1277 A (2026-12-29): they are looks only, like the leg wraps.
  const looksOnlyPadsAndGirths = {
    'basic-saddle-pad': 'A plain cotton pad in a classic stable style.',
    'memory-foam-pad': 'A thick contoured pad with a smooth finish.',
    'leather-girth': 'A traditional leather girth with a classic finish.',
    'anatomic-girth': 'A contoured girth with a curved cutaway shape.',
    surcingle: 'A simple training surcingle for young horses.',
  };

  it('sells the pads, girths and surcingle as looks only, described by their looks (Q-DESK-1277 A)', () => {
    const items = allTackItems().filter(item => ['saddlePad', 'girth'].includes(item.category));
    expect(Object.fromEntries(items.map(item => [item.id, item.description]))).toEqual(looksOnlyPadsAndGirths);
    for (const item of items) {
      expect(item.comingSoon).toBeUndefined();
      expect(item.bonus).toBeUndefined();
      expect(item.numericBonus).toBeUndefined();
      expect(item.presenceBonus).toBeUndefined();
      expect(item.isCosmetic).toBe(true);
      expect(item.disciplines).toEqual([]);
      expect(tackCountsIn(item)).toEqual([]);
      expect(themeItemReleaseProblem(item.id)).toBe(
        `${item.name} is looks only and adds no points, so it cannot be a theme piece or a weekly reward.`,
      );
    }
  });

  it('puts the five store decorations on sale with no effect text (Parades score them, Equoria-6y89o)', () => {
    const decorations = allTackItems().filter(item => storeDecorationIds.includes(item.id));
    expect(decorations.map(item => item.id).sort()).toEqual([...storeDecorationIds].sort());
    for (const item of decorations) {
      expect(item.comingSoon).toBeUndefined();
      expect(item.bonus).toBeUndefined();
      expect(item.numericBonus).toBeUndefined();
      expect(item.presenceBonus).toBeUndefined();
    }
  });

  // Old contract (q32): non-scoring crafted recipes (the blanket and the saddle pad)
  // were Coming soon. Owner ruling Q-DESK-1290 A (2026-12-30): they are looks only
  // in every material, themed ones too.
  it('makes the blanket and saddle pad looks only in every material (Q-DESK-1290 A)', () => {
    const themed = themedMaterials.flatMap(({ code }) =>
      ['crafted-cloth-blanket', 'crafted-overlay-saddle-pad'].map(base => craftedItemRecipe(`${base}-${code}`)),
    );
    expect(themed).not.toContain(null);
    const recipes = [...allRecipes.filter(r => !scoring.includes(r.resultCategory)), ...themed];
    for (const recipe of recipes) {
      expect(recipe.comingSoon).toBeUndefined();
      expect(recipe.bonus).toBeUndefined();
      expect(recipe.isCosmetic).toBe(true);
      expect(tackCountsIn(recipe)).toEqual([]);
    }
  });

  it('does not mark saddles or bridles comingSoon', () => {
    for (const item of [...tackCatalogItems('saddle'), ...tackCatalogItems('bridle')]) {
      expect(item.comingSoon).toBeUndefined();
    }
  });
});

describe('tack catalog images resolve to real PNGs on disk (Equoria-wa0xz, Equoria-7p4em)', () => {
  it('points every imaged tack catalog item (including Saddleseat, All Purpose, Western, Hunter, Show Halter) at a real PNG file', async () => {
    const { existsSync } = await import('node:fs');
    const { fileURLToPath } = await import('node:url');
    const publicDir = new URL('../../../../../frontend/public/', import.meta.url);
    const imaged = allTackItems().filter(item => typeof item.image === 'string');
    expect(imaged.length).toBeGreaterThanOrEqual(19);
    for (const item of imaged) {
      expect(item.image.startsWith('/images/tack/')).toBe(true);
      expect(existsSync(fileURLToPath(new URL(item.image.slice(1), publicDir)))).toBe(true);
    }
    const saddleseat = tackCatalogItems('saddle').find(i => i.disciplines.join() === 'Saddleseat');
    expect(saddleseat.image).toBe('/images/tack/saddleseatsaddle.png');
    const allPurposeBridle = tackCatalogItems('bridle').find(i => i.id === 'all-purpose-bridle');
    expect(allPurposeBridle.image).toBe('/images/tack/all-purpose-bridle.png');
    expect(existsSync(fileURLToPath(new URL('images/tack/show-lead-rope.png', publicDir)))).toBe(true);
  });

  it('maps the approved Hunter, Cross Country, Racing saddles and Reining, Barrel Racing, Team Penning bridles, and the hidden Racing alias, to real PNGs', async () => {
    const { existsSync } = await import('node:fs');
    const { fileURLToPath } = await import('node:url');
    const publicDir = new URL('../../../../../frontend/public/', import.meta.url);
    const approved = [
      'hunter-saddle',
      'cross-country-saddle',
      'racing-saddle',
      'reining-bridle',
      'barrel-racing-bridle',
      'team-penning-bridle',
    ];
    for (const id of approved) {
      const item = allTackItems().find(i => i.id === id);
      expect(item.image).toBe(`/images/tack/${id}.png`);
      expect(existsSync(fileURLToPath(new URL(item.image.slice(1), publicDir)))).toBe(true);
    }
    const legacy = allTackItems().find(i => i.id === 'racing-exercise-saddle');
    expect(legacy.isLegacyAlias).toBe(true);
    expect(legacy.image).toBe('/images/tack/racing-saddle.png');
  });

  it('maps the approved batch 2 and 3 saddles (and the vaulting surcingle) to real PNGs, and the hidden jumping-saddle alias to Show Jumping', async () => {
    const { existsSync } = await import('node:fs');
    const { fileURLToPath } = await import('node:url');
    const publicDir = new URL('../../../../../frontend/public/', import.meta.url);
    const approved = [
      'eventing-saddle',
      'show-jumping-saddle',
      'endurance-saddle',
      'gaited-saddle',
      'gymkhana-saddle',
      'polo-saddle',
      'steeplechase-saddle',
      'vaulting-saddle',
    ];
    for (const id of approved) {
      const item = allTackItems().find(i => i.id === id);
      expect(item.image).toBe(`/images/tack/${id}.png`);
      expect(existsSync(fileURLToPath(new URL(item.image.slice(1), publicDir)))).toBe(true);
    }
    const legacy = allTackItems().find(i => i.id === 'jumping-saddle');
    expect(legacy.isLegacyAlias).toBe(true);
    expect(legacy.image).toBe('/images/tack/show-jumping-saddle.png');
  });
});

/**
 * Owner rulings 2026-12-08 for Equoria-2ioxx: Q-DESK-529 C (an All Purpose
 * Harness, 500 coins, +2 in the four driving disciplines), Q-DESK-530 (Basic
 * Halters +2 in Conformation Shows), Q-DESK-531 B (the Show Halter and Show Lead
 * Rope as strong as regular tack, "+5 presentation in Conformation Shows").
 */
describe('specialized tack (Equoria-2ioxx)', () => {
  const byId = Object.fromEntries(allTackItems().map(item => [item.id, item]));

  it('sells an All Purpose Harness in the saddle place for the four driving disciplines at 500', () => {
    expect(byId['all-purpose-harness']).toMatchObject({
      category: 'saddle',
      name: 'All Purpose Harness',
      cost: 500,
      allPurpose: true,
      harness: true,
      disciplines: drivingDisciplines,
    });
    expect(byId['all-purpose-harness'].comingSoon).toBeUndefined();
  });

  it('marks the four discipline harnesses and no saddle as a harness', () => {
    const harnesses = tackCatalogItems('saddle').filter(item => item.harness === true && !item.isLegacyAlias);
    expect(harnesses.map(item => item.id).sort()).toEqual([
      'all-purpose-harness',
      'combined-driving-harness',
      'fine-harness',
      'harness-racing-harness',
      'pleasure-driving-harness',
    ]);
  });

  it('sells a Show Lead Rope at 500 with its drawn art, in its own lead rope place', () => {
    expect(byId['show-lead-rope']).toMatchObject({
      category: 'leadRope',
      name: 'Show Lead Rope',
      cost: 500,
      disciplines: ['Conformation'],
      image: '/images/tack/show-lead-rope.png',
      bonus: '+5 presentation in Conformation Shows',
    });
    expect(byId['show-lead-rope'].comingSoon).toBeUndefined();
  });

  it('the Show Halter is for Conformation Shows and no longer Coming soon', () => {
    expect(byId['show-halter']).toMatchObject({
      category: 'halter',
      disciplines: ['Conformation'],
      bonus: '+5 presentation in Conformation Shows',
    });
    expect(byId['show-halter'].comingSoon).toBeUndefined();
  });

  it('every Basic Halter counts +2 in Conformation Shows and is no longer Coming soon', () => {
    const basic = [
      byId['leather-halter'],
      byId['foal-halter'],
      craftedItemRecipes('halter').find(recipe => recipe.result === 'crafted-basic-halter'),
    ];
    for (const item of basic) {
      expect(item.disciplines).toEqual([]);
      expect(item.bonus).toBe('+2 presentation in Conformation Shows');
      expect(item.comingSoon).toBeUndefined();
    }
  });
});

/**
 * A saved crest that still holds a retired option keeps drawing (Equoria-e31ko.2; design
 * draft CD-11; Codex round-1214a finding 2 and 3).
 *
 * Pure rules, no database. The public projection of a crest that uses a retired part
 * carries the art paths, pattern masks and contrast data the active catalog no longer
 * advertises, taken from the asset manifest and the server's own contrast rule, so the
 * browser never has to guess. A crest with no retired part carries none of it.
 */

import { describe, it, expect } from '@jest/globals';
import { crestAssetManifest } from '../rules/crestAssetManifest.mjs';
import { toPublicCrest } from '../rules/crestPublicView.mjs';
import { validateCrestDocument } from '../rules/crestValidation.mjs';
import { crestTestCatalog, testCrest } from './fixtures/crestTestCatalog.mjs';

const catalog = crestTestCatalog;
const rows = crestAssetManifest(catalog);

/** The manifest's paths for one layer, found by its catalog ids. */
function pathsOf(layer) {
  const row = rows.find(
    entry =>
      entry.released === true &&
      Object.entries(layer).every(([key, value]) => entry.layer[key] === value) &&
      Object.keys(entry.layer).length === Object.keys(layer).length,
  );
  expect(row).toBeDefined();
  return row.paths;
}

describe('retiredRender: art for the retired parts a crest holds', () => {
  it('is absent when nothing is retired', () => {
    const view = toPublicCrest(testCrest(), catalog);
    expect(view).not.toHaveProperty('retired');
    expect(view).not.toHaveProperty('retiredRender');
  });

  it('carries the layer paths of a retired shape, emblem and banner cut', () => {
    const view = toPublicCrest({ ...testCrest(), shape: 'tshap4', emblem: 'temb04', bannerCut: 'tcut04' }, catalog);
    expect(view.retiredRender.shape.layers).toEqual({
      field: pathsOf({ name: 'field', shape: 'tshap4' }),
      border: pathsOf({ name: 'border', shape: 'tshap4' }),
      shade: pathsOf({ name: 'shade', shape: 'tshap4' }),
    });
    expect(view.retiredRender.emblem.layers).toEqual({
      emblem: pathsOf({ name: 'emblem', emblem: 'temb04' }),
      emblemDetail: pathsOf({ name: 'emblemDetail', emblem: 'temb04' }),
    });
    expect(view.retiredRender.bannerCut.layers).toEqual({
      cloth: pathsOf({ name: 'cloth', cut: 'tcut04' }),
      trim: pathsOf({ name: 'trim', cut: 'tcut04' }),
      shade: pathsOf({ name: 'shade', cut: 'tcut04' }),
      hardware: pathsOf({ name: 'hardware', cut: 'tcut04' }),
    });
  });

  it('keeps the retired parts out of the render data when only another part is retired', () => {
    const view = toPublicCrest({ ...testCrest(), emblem: 'temb04' }, catalog);
    expect(Object.keys(view.retiredRender)).toEqual(['emblem']);
  });

  it('carries the masks a retired shape needs against the patterns she could switch to', () => {
    const view = toPublicCrest({ ...testCrest(), shape: 'tshap4', fieldPattern: 'tsplt1' }, catalog);
    expect(view.retiredRender.fieldPattern).toBeUndefined();
    expect(view.retiredRender.patternMasks).toEqual({
      tshap4: { tsplt1: pathsOf({ name: 'patternMask', shape: 'tshap4', pattern: 'tsplt1' }) },
    });
  });

  it('carries the masks a retired split pattern needs against every shape she could switch to', () => {
    const view = toPublicCrest({ ...testCrest(), fieldPattern: 'tsplt3' }, catalog);
    expect(view.retiredRender.fieldPattern).toEqual({ plain: false });
    expect(view.retiredRender.patternMasks).toEqual({
      tshap1: { tsplt3: pathsOf({ name: 'patternMask', shape: 'tshap1', pattern: 'tsplt3' }) },
      tshap2: { tsplt3: pathsOf({ name: 'patternMask', shape: 'tshap2', pattern: 'tsplt3' }) },
    });
  });

  it('advertises nothing unreleased and no mask of an unheld retired pair', () => {
    const view = toPublicCrest({ ...testCrest(), shape: 'tshap4', fieldPattern: 'tsplt3', emblem: 'temb04' }, catalog);
    const text = JSON.stringify(view);
    for (const row of rows.filter(entry => entry.released !== true)) {
      for (const path of Object.values(row.paths)) {
        expect(text).not.toContain(path);
      }
    }
    // The retired shape against the offered split pattern as well as the one she holds.
    expect(view.retiredRender.patternMasks.tshap4).toEqual({
      tsplt3: pathsOf({ name: 'patternMask', shape: 'tshap4', pattern: 'tsplt3' }),
      tsplt1: pathsOf({ name: 'patternMask', shape: 'tshap4', pattern: 'tsplt1' }),
    });
  });
});

describe('retiredRender: readability with the retired colors she holds', () => {
  const offeredBackgrounds = ['tnavy1', 'tivor1', 'tgold1', 'tchar1'];
  const offeredTexts = ['tnavy1', 'tivor1', 'tgold1', 'tchar1'];

  it('says which text colors do not show on a retired crest color, like the server would refuse', () => {
    const stored = { ...testCrest(), crestColor: 'trtcl1', borderColor: 'tnavy1', textColor: 'tnavy1' };
    const view = toPublicCrest(stored, catalog);
    const blocked = view.retiredRender.unreadableOn.trtcl1;
    // White background: ivory and gold wash out; navy and charcoal show.
    expect(blocked.sort()).toEqual(['tgold1', 'tivor1']);
    for (const text of offeredTexts) {
      const verdict = validateCrestDocument({ ...stored, textColor: text }, { catalog, previousDocument: stored });
      expect(verdict.ok).toBe(!blocked.includes(text));
    }
  });

  it('says where a retired text color does not show, on every offered background, like the server would refuse', () => {
    const stored = { ...testCrest(), crestColor: 'tnavy1', borderColor: 'tnavy1', textColor: 'trtcl1' };
    const view = toPublicCrest(stored, catalog);
    for (const background of offeredBackgrounds) {
      const blocked = view.retiredRender.unreadableOn[background] ?? [];
      const verdict = validateCrestDocument(
        { ...stored, crestColor: background, borderColor: background },
        { catalog, previousDocument: stored },
      );
      expect(verdict.ok).toBe(!blocked.includes('trtcl1'));
    }
    // White text shows on navy and charcoal, not on ivory or gold.
    expect(view.retiredRender.unreadableOn.tivor1).toEqual(['trtcl1']);
    expect(view.retiredRender.unreadableOn.tgold1).toEqual(['trtcl1']);
    expect(view.retiredRender.unreadableOn).not.toHaveProperty('tnavy1');
    expect(view.retiredRender.unreadableOn).not.toHaveProperty('tchar1');
  });

  it('does not leak a retired color into the readability of a crest that holds none', () => {
    expect(toPublicCrest(testCrest(), catalog)).not.toHaveProperty('retiredRender');
  });
});

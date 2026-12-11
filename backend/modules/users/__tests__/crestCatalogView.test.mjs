/**
 * Equoria-e31ko.2: what GET /crest/catalog tells the browser (design draft CR-01, CD-09,
 * CD-14), for the real (closed) catalog and for the test fixture.
 */

import { describe, it, expect } from '@jest/globals';
import { toClientCrestCatalog } from '../rules/crestCatalogView.mjs';
import { crestCatalog } from '../rules/crestCatalog.mjs';
import { crestAssetManifest, crestTierFormats } from '../rules/crestAssetManifest.mjs';
import { readableTextColors } from '../rules/crestContrast.mjs';
import { crestTestCatalog } from './fixtures/crestTestCatalog.mjs';

describe('toClientCrestCatalog', () => {
  it('offers only the revision and ready: false while the catalog is not ready', () => {
    expect(toClientCrestCatalog(crestCatalog)).toEqual({
      assetRevision: crestCatalog.assetRevision,
      ready: false,
    });
  });

  it('lists only released, not-retired options once ready, and no retired or unreleased id', () => {
    const view = toClientCrestCatalog(crestTestCatalog);
    expect(view.ready).toBe(true);
    expect(view.shapes.map(entry => entry.id)).toEqual(['tshap1', 'tshap2']);
    expect(view.emblems.map(entry => entry.id)).toEqual(['temb01', 'temb02']);
    expect(view.colors.map(entry => entry.id)).toEqual(['tnavy1', 'tivor1', 'tgold1', 'tchar1']);
    const text = JSON.stringify(view);
    for (const hidden of ['tshap3', 'tshap4', 'tsplt2', 'tsplt3', 'temb04', 'tunrc1', 'trtcl1']) {
      expect(text).not.toContain(hidden);
    }
  });

  it('unreadableOn agrees with the validator rule, including the pair the art pilot disproved', () => {
    const view = toClientCrestCatalog(crestTestCatalog);
    for (const background of view.colors) {
      const readable = readableTextColors(crestTestCatalog, {
        crestColor: background.id,
        borderColor: background.id,
        fieldPattern: 'tplan1',
      });
      expect(view.unreadableOn[background.id]).toEqual(
        view.colors.map(color => color.id).filter(id => !readable.includes(id)),
      );
    }
    expect(view.unreadableOn.tchar1).toContain('tgold1');
    expect(view.unreadableOn.tnavy1).toContain('tnavy1');
  });
});

describe('toClientCrestCatalog art paths (Equoria-e31ko.2 slice 5, CR-01)', () => {
  const view = toClientCrestCatalog(crestTestCatalog);
  const rows = crestAssetManifest(crestTestCatalog);
  const pathsOf = layer => rows.find(row => JSON.stringify(row.layer) === JSON.stringify(layer)).paths;

  it('reports the tier formats and gives each offered layer the manifest path for every declared tier', () => {
    expect(view.tierFormats).toEqual(crestTierFormats);
    const shape = view.shapes.find(entry => entry.id === 'tshap1');
    expect(shape.layers.field).toEqual(pathsOf({ name: 'field', shape: 'tshap1' }));
    expect(Object.keys(shape.layers).sort()).toEqual(['border', 'field', 'shade']);
    expect(shape.patternMasks.tsplt1).toEqual(pathsOf({ name: 'patternMask', shape: 'tshap1', pattern: 'tsplt1' }));
    const emblem = view.emblems.find(entry => entry.id === 'temb01');
    expect(emblem.layers.emblem).toEqual(pathsOf({ name: 'emblem', emblem: 'temb01' }));
    expect(emblem.layers.emblemDetail).toEqual(pathsOf({ name: 'emblemDetail', emblem: 'temb01' }));
    expect(Object.keys(emblem.layers.emblemDetail)).toEqual(['full', 'mid']);
    const cut = view.bannerCuts.find(entry => entry.id === 'tcut01');
    expect(Object.keys(cut.layers).sort()).toEqual(['cloth', 'hardware', 'shade', 'trim']);
    expect(view.placeholderShield).toEqual(pathsOf({ name: 'placeholderShield' }));
  });

  it('exposes no path for an unreleased, retired or held-back layer', () => {
    const text = JSON.stringify(view);
    for (const row of rows.filter(entry => entry.released !== true)) {
      for (const path of Object.values(row.paths)) {
        expect(text).not.toContain(path);
      }
    }
    // A retired pattern keeps released files but is not offered, so its masks are not advertised.
    const retiredMask = pathsOf({ name: 'patternMask', shape: 'tshap1', pattern: 'tsplt3' });
    for (const path of Object.values(retiredMask)) {
      expect(text).not.toContain(path);
    }
  });

  it('builds the dark catalog without any path while the catalog is not ready', () => {
    expect(JSON.stringify(toClientCrestCatalog(crestCatalog))).not.toContain('/images/crest');
  });

  it('holds a layer back when its option is not released', () => {
    const partial = {
      ...crestTestCatalog,
      emblems: crestTestCatalog.emblems.map(entry => (entry.id === 'temb02' ? { ...entry, released: false } : entry)),
    };
    const partialView = toClientCrestCatalog(partial);
    expect(partialView.emblems.map(entry => entry.id)).toEqual(['temb01']);
    expect(JSON.stringify(partialView)).not.toContain(pathsOf({ name: 'emblem', emblem: 'temb02' }).full);
  });
});

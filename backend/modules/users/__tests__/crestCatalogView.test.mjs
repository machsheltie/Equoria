/**
 * Equoria-e31ko.2: what GET /crest/catalog tells the browser (design draft CR-01, CD-09,
 * CD-14), for the real (closed) catalog and for the test fixture.
 */

import { describe, it, expect } from '@jest/globals';
import { toClientCrestCatalog } from '../rules/crestCatalogView.mjs';
import { crestCatalog } from '../rules/crestCatalog.mjs';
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

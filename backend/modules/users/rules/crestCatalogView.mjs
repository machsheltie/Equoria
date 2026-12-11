/**
 * What `GET /crest/catalog` tells the browser (Equoria-e31ko.2; design draft CR-01,
 * CD-09, CD-14).
 *
 * While the catalog is not ready nothing is offered: only the revision and
 * `ready: false`. Once ready, only released, not-retired options, with authored labels
 * and the palette's display hex, plus the text colors that do not show on each palette
 * color so the workshop can disable them (the browser unions the crest color's list
 * with the border color's when the pattern splits the field). Built from named keys,
 * so a field added to the catalog stays private until named here.
 *
 * Asset paths per tier join this response when the crest art manifest lands (CD-08);
 * until then the art is the remaining part of CB1..CB7.
 */

import { crestCatalog } from './crestCatalog.mjs';
import { crestMinimumContrast, textShowsOn } from './crestContrast.mjs';

const offered = list => list.filter(entry => entry.released === true && entry.retired !== true);
const plain = entry => ({ id: entry.id, label: entry.label });

export function toClientCrestCatalog(catalog = crestCatalog) {
  if (catalog.ready !== true) {
    return { assetRevision: catalog.assetRevision, ready: false };
  }
  const colors = offered(catalog.colors);
  const unreadableOn = {};
  for (const background of colors) {
    unreadableOn[background.id] = colors
      .filter(text => !textShowsOn(catalog, text.id, background.id))
      .map(text => text.id);
  }
  return {
    assetRevision: catalog.assetRevision,
    ready: true,
    documentVersion: catalog.documentVersion,
    minimumContrast: crestMinimumContrast,
    shapes: offered(catalog.shapes).map(plain),
    fieldPatterns: offered(catalog.fieldPatterns).map(entry => ({
      ...plain(entry),
      plain: entry.plain === true,
    })),
    emblems: offered(catalog.emblems).map(plain),
    bannerCuts: offered(catalog.bannerCuts).map(plain),
    colors: colors.map(entry => ({ ...plain(entry), swatch: entry.swatch })),
    unreadableOn,
  };
}

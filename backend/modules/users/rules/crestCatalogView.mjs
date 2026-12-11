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
 * Each offered option also carries the exact art path per declared tier for every layer
 * the crest art manifest lists as released (CR-01, CD-08). A layer the manifest holds
 * back (unreleased) contributes no path, so nothing dark is advertised; paths come only
 * from the manifest, never built here.
 */

import { crestCatalog } from './crestCatalog.mjs';
import { crestAssetManifest, crestTierFormats } from './crestAssetManifest.mjs';
import { crestMinimumContrast, textShowsOn } from './crestContrast.mjs';

const offered = list => list.filter(entry => entry.released === true && entry.retired !== true);
const plain = entry => ({ id: entry.id, label: entry.label });

/** Released manifest rows grouped by option id: { [id]: { [layerName]: paths } }. */
export function releasedLayers(rows, optionKey, kind) {
  const grouped = {};
  for (const row of rows) {
    if (row.released !== true || row.kind !== kind || row.layer[optionKey] === undefined) {
      continue;
    }
    // A pattern mask belongs to a (shape, pattern) pair and is grouped under the shape.
    if (row.layer.name === 'patternMask') {
      continue;
    }
    (grouped[row.layer[optionKey]] ??= {})[row.layer.name] = { ...row.paths };
  }
  return grouped;
}

function releasedPatternMasks(rows, offeredPatternIds) {
  const grouped = {};
  for (const row of rows) {
    if (
      row.released === true &&
      row.layer.name === 'patternMask' &&
      offeredPatternIds.has(row.layer.pattern)
    ) {
      (grouped[row.layer.shape] ??= {})[row.layer.pattern] = { ...row.paths };
    }
  }
  return grouped;
}

export function toClientCrestCatalog(catalog = crestCatalog, formats = crestTierFormats) {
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
  const rows = crestAssetManifest(catalog, formats);
  const shapeLayers = releasedLayers(rows, 'shape', 'crest');
  const patternMasks = releasedPatternMasks(
    rows,
    new Set(offered(catalog.fieldPatterns).map(entry => entry.id)),
  );
  const emblemLayers = releasedLayers(rows, 'emblem', 'crest');
  const cutLayers = releasedLayers(rows, 'cut', 'banner');
  const placeholder = rows.find(row => row.layer.name === 'placeholderShield' && row.released);
  const withArt = (entry, layers, extra = {}) => ({
    ...plain(entry),
    layers: layers ?? {},
    ...extra,
  });
  return {
    assetRevision: catalog.assetRevision,
    ready: true,
    tierFormats: { ...formats },
    placeholderShield: placeholder ? { ...placeholder.paths } : null,
    documentVersion: catalog.documentVersion,
    minimumContrast: crestMinimumContrast,
    shapes: offered(catalog.shapes).map(entry =>
      withArt(entry, shapeLayers[entry.id], { patternMasks: patternMasks[entry.id] ?? {} }),
    ),
    fieldPatterns: offered(catalog.fieldPatterns).map(entry => ({
      ...plain(entry),
      plain: entry.plain === true,
    })),
    emblems: offered(catalog.emblems).map(entry => withArt(entry, emblemLayers[entry.id])),
    bannerCuts: offered(catalog.bannerCuts).map(entry => withArt(entry, cutLayers[entry.id])),
    colors: colors.map(entry => ({ ...plain(entry), swatch: entry.swatch })),
    unreadableOn,
  };
}

/**
 * Public rendering projection of a crest document (Equoria-e31ko.2; design draft
 * CD-06b, CD-11).
 *
 * What another player may see: the version and the seven choices (each an opaque
 * catalog id, never an authored name). The result is built from the allowed keys only
 * (never copy-then-delete), so a key added to the stored document later stays private
 * until this projection names it. A stored document that is not exactly version 1 (for
 * example after a rollback) shows as no crest and is never overwritten except by her own
 * save (CD-11).
 *
 * A retired option leaves the picker (the catalog never lists it) but a crest that still
 * holds it must keep drawing, so two optional keys carry what the browser needs for the
 * retired parts this crest uses, and are left out when nothing is retired:
 *   - `retired`: the authored label (and the display swatch of a color), per field.
 *   - `retiredRender`: the drawing and readability data the active catalog no longer
 *     carries: the art paths of a retired shape, emblem or banner cut, whether a
 *     retired split pattern draws a mask, the pattern masks that involve a retired
 *     shape or pattern, and `unreadableOn` for the colors involved (the same meaning as
 *     the catalog's list, computed by the server's own contrast rule). Paths come only
 *     from the asset manifest and only for released layers.
 */

import { crestCatalog } from './crestCatalog.mjs';
import { crestAssetManifest, crestTierFormats } from './crestAssetManifest.mjs';
import { textShowsOn } from './crestContrast.mjs';
import { releasedLayers } from './crestCatalogView.mjs';

const choiceKeys = [
  'shape',
  'fieldPattern',
  'emblem',
  'crestColor',
  'borderColor',
  'textColor',
  'bannerCut',
];

const listFor = Object.freeze({
  shape: 'shapes',
  fieldPattern: 'fieldPatterns',
  emblem: 'emblems',
  crestColor: 'colors',
  borderColor: 'colors',
  textColor: 'colors',
  bannerCut: 'bannerCuts',
});

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

const isOffered = entry => entry.released === true && entry.retired !== true;

/**
 * The drawing and readability data for the retired parts of one crest.
 * @param {object} view the public view built so far (the seven choices)
 * @param {object} retired the retired parts found, by field
 * @param {object} catalog
 */
function retiredRenderData(view, retired, catalog) {
  const rows = crestAssetManifest(catalog, crestTierFormats);
  const render = {};

  if (retired.shape) {
    render.shape = { layers: releasedLayers(rows, 'shape', 'crest')[view.shape] ?? {} };
  }
  if (retired.emblem) {
    render.emblem = { layers: releasedLayers(rows, 'emblem', 'crest')[view.emblem] ?? {} };
  }
  if (retired.bannerCut) {
    render.bannerCut = { layers: releasedLayers(rows, 'cut', 'banner')[view.bannerCut] ?? {} };
  }
  if (retired.fieldPattern) {
    const pattern = catalog.fieldPatterns.find(entry => entry.id === view.fieldPattern);
    render.fieldPattern = { plain: pattern?.plain === true };
  }

  // Pattern masks the active catalog does not advertise: every pair that involves the
  // retired shape or the retired pattern she holds, against what she could switch to.
  if (retired.shape || retired.fieldPattern) {
    const shapeIds = new Set([...catalog.shapes.filter(isOffered).map(e => e.id), view.shape]);
    const patternIds = new Set([
      ...catalog.fieldPatterns.filter(isOffered).map(e => e.id),
      view.fieldPattern,
    ]);
    const masks = {};
    for (const row of rows) {
      const { name, shape, pattern } = row.layer;
      if (
        row.released === true &&
        name === 'patternMask' &&
        shapeIds.has(shape) &&
        patternIds.has(pattern) &&
        ((retired.shape && shape === view.shape) ||
          (retired.fieldPattern && pattern === view.fieldPattern))
      ) {
        (masks[shape] ??= {})[pattern] = { ...row.paths };
      }
    }
    if (Object.keys(masks).length > 0) {
      render.patternMasks = masks;
    }
  }

  // Readability for the retired colors she holds, by the server's own rule. A retired
  // crest or border color is a background: the text colors that do not show on it. A
  // retired text color is text: every background it does not show on. Pairs of offered
  // colors are already in the catalog's `unreadableOn`; this holds only the rest, under
  // the same shape (background id -> text ids), for the browser to merge in.
  const heldBackgrounds = [
    ...new Set(['crestColor', 'borderColor'].filter(key => retired[key]).map(key => view[key])),
  ];
  const heldTexts = retired.textColor ? [view.textColor] : [];
  if (heldBackgrounds.length > 0 || heldTexts.length > 0) {
    const offeredColors = catalog.colors.filter(isOffered).map(entry => entry.id);
    const unreadableOn = {};
    for (const background of [...offeredColors, ...heldBackgrounds]) {
      const texts = heldBackgrounds.includes(background)
        ? [...offeredColors, ...heldTexts]
        : heldTexts;
      const blocked = texts.filter(text => !textShowsOn(catalog, text, background));
      if (blocked.length > 0) {
        unreadableOn[background] = blocked;
      }
    }
    render.unreadableOn = unreadableOn;
  }
  return render;
}

/**
 * @param {object|null|undefined} document a stored crest document, or null for none
 * @param {object} [catalog] the crest catalog, for the render data of retired parts
 * @returns {object|null}
 */
export function toPublicCrest(document, catalog = crestCatalog) {
  if (!isPlainObject(document) || document.version !== catalog.documentVersion) {
    return null;
  }
  const view = { version: document.version };
  const retired = {};
  for (const key of choiceKeys) {
    const value = document[key] ?? null;
    view[key] = value;
    if (value === null) {
      continue;
    }
    const found = catalog[listFor[key]].find(entry => entry.id === value);
    if (found && found.retired === true) {
      retired[key] = found.swatch
        ? { label: found.label, swatch: found.swatch }
        : { label: found.label };
    }
  }
  if (Object.keys(retired).length > 0) {
    view.retired = retired;
    view.retiredRender = retiredRenderData(view, retired, catalog);
  }
  return view;
}

/**
 * Pure helpers for the crest workshop (Equoria-e31ko.2; design draft CF-08, CF-10, CA-09,
 * CU-12). The browser never invents an option: everything offered comes from the catalog
 * response, and the server stays the judge of every save.
 */

import type {
  CrestCatalogReady,
  CrestDocument,
  CrestOption,
  CrestTier,
  StoredCrest,
} from '@/lib/api/crest';

export const unknownLabel = 'something new';

export type CrestLayerRole = 'field' | 'pattern' | 'emblem' | 'emblemDetail' | 'border' | 'shade';
export type BannerLayerRole = 'hardware' | 'cloth' | 'trim' | 'shade';

export interface DrawnLayer<Role extends string> {
  role: Role;
  path: string;
  /** A swatch to tint the layer with, or undefined for an untinted layer. */
  tint?: string;
}

const labelOf = (list: CrestOption[], id: string | null | undefined): string =>
  list.find((entry) => entry.id === id)?.label ?? unknownLabel;

const swatchOf = (catalog: CrestCatalogReady, id: string): string | undefined =>
  catalog.colors.find((color) => color.id === id)?.swatch;

/** Crest layers, back to front (CA-09). A layer with no path in this tier is left out. */
export function crestLayers(
  catalog: CrestCatalogReady,
  document: CrestDocument,
  tier: CrestTier
): DrawnLayer<CrestLayerRole>[] {
  const shape = catalog.shapes.find((entry) => entry.id === document.shape);
  if (!shape) return [];
  const crestTint = swatchOf(catalog, document.crestColor);
  const borderTint = swatchOf(catalog, document.borderColor);
  const textTint = swatchOf(catalog, document.textColor);
  const pattern = catalog.fieldPatterns.find((entry) => entry.id === document.fieldPattern);
  const emblem = document.emblem
    ? catalog.emblems.find((entry) => entry.id === document.emblem)
    : undefined;

  const wanted: [CrestLayerRole, string | undefined, string | undefined][] = [
    ['field', shape.layers.field?.[tier], crestTint],
    [
      'pattern',
      pattern && !pattern.plain ? shape.patternMasks[pattern.id]?.[tier] : undefined,
      borderTint,
    ],
    ['emblem', emblem?.layers.emblem?.[tier], textTint],
    ['emblemDetail', emblem?.layers.emblemDetail?.[tier], undefined],
    ['border', shape.layers.border?.[tier], borderTint],
    ['shade', shape.layers.shade?.[tier], undefined],
  ];
  return wanted.flatMap(([role, path, tint]) => (path ? [{ role, path, tint }] : []));
}

/** Banner cloth layers, back to front (CA-09); the crest and the name are drawn above them. */
export function bannerLayers(
  catalog: CrestCatalogReady,
  document: CrestDocument,
  tier: 'full' | 'mid'
): DrawnLayer<BannerLayerRole>[] {
  const cut = catalog.bannerCuts.find((entry) => entry.id === document.bannerCut);
  if (!cut) return [];
  const wanted: [BannerLayerRole, string | undefined][] = [
    ['hardware', undefined],
    ['cloth', swatchOf(catalog, document.crestColor)],
    ['trim', swatchOf(catalog, document.borderColor)],
    ['shade', undefined],
  ];
  return wanted.flatMap(([role, tint]) => {
    const path = cut.layers[role]?.[tier];
    return path ? [{ role, path, tint }] : [];
  });
}

/** Text colors that show on this crest: not on the crest color, nor the border when split (CF-08). */
export function readableTextIds(
  catalog: CrestCatalogReady,
  document: Pick<CrestDocument, 'crestColor' | 'borderColor' | 'fieldPattern'>
): string[] {
  const pattern = catalog.fieldPatterns.find((entry) => entry.id === document.fieldPattern);
  const blocked = new Set(catalog.unreadableOn[document.crestColor] ?? []);
  if (pattern && !pattern.plain) {
    for (const id of catalog.unreadableOn[document.borderColor] ?? []) blocked.add(id);
  }
  return catalog.colors.map((color) => color.id).filter((id) => !blocked.has(id));
}

/** A ready-made crest to open on (CF-10): random, and always readable. Null if nothing can be built. */
export function randomCrest(
  catalog: CrestCatalogReady,
  random: () => number = Math.random
): CrestDocument | null {
  const pick = <T>(list: T[]): T =>
    list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  if (
    [catalog.shapes, catalog.fieldPatterns, catalog.bannerCuts, catalog.colors].some(
      (list) => list.length === 0
    )
  ) {
    return null;
  }
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const base = {
      crestColor: pick(catalog.colors).id,
      borderColor: pick(catalog.colors).id,
      fieldPattern: pick(catalog.fieldPatterns).id,
    };
    const readable = readableTextIds(catalog, base);
    if (readable.length === 0) continue;
    return {
      version: catalog.documentVersion,
      shape: pick(catalog.shapes).id,
      emblem: catalog.emblems.length === 0 || random() < 1 / 6 ? null : pick(catalog.emblems).id,
      textColor: pick(readable),
      bannerCut: pick(catalog.bannerCuts).id,
      ...base,
    };
  }
  return null;
}

/** The eight keys of a crest document, the only ones ever sent back to be saved. */
export function documentOf(stored: CrestDocument): CrestDocument {
  return {
    version: stored.version,
    shape: stored.shape,
    fieldPattern: stored.fieldPattern,
    emblem: stored.emblem,
    crestColor: stored.crestColor,
    borderColor: stored.borderColor,
    textColor: stored.textColor,
    bannerCut: stored.bannerCut,
  };
}

/** Two crest documents that choose exactly the same things. */
export function sameCrest(first: CrestDocument, second: CrestDocument): boolean {
  const a = documentOf(first);
  const b = documentOf(second);
  return (Object.keys(a) as (keyof CrestDocument)[]).every((key) => a[key] === b[key]);
}

/** The crest she opens the workshop on: her stored one, else a random ready-made one. */
export function startingCrest(
  catalog: CrestCatalogReady,
  stored: StoredCrest | null,
  random?: () => number
): CrestDocument | null {
  return stored ? documentOf(stored) : randomCrest(catalog, random);
}

/**
 * An authored description built from labels, never ids (CU-12). The labels come from the
 * catalog, which `withRetiredParts` has already extended with the retired parts she holds;
 * a stored retired label is used only for a part the document still has.
 */
export function describeCrest(
  catalog: CrestCatalogReady,
  document: CrestDocument,
  stored?: StoredCrest | null
): string {
  const held = (key: keyof CrestDocument) =>
    stored && stored[key] === document[key] ? stored.retired?.[key]?.label : undefined;
  const color = (id: string, key: 'crestColor' | 'borderColor' | 'textColor') =>
    held(key) ?? labelOf(catalog.colors, id);
  const shape = held('shape') ?? labelOf(catalog.shapes, document.shape);
  const split = catalog.fieldPatterns.find((entry) => entry.id === document.fieldPattern);
  const emblem = document.emblem
    ? `a ${color(document.textColor, 'textColor')} ${held('emblem') ?? labelOf(catalog.emblems, document.emblem)} on `
    : '';
  const field = `a ${color(document.crestColor, 'crestColor')} ${shape}`;
  const border = `${color(document.borderColor, 'borderColor')} border`;
  const pattern = split && !split.plain ? `, split ${split.label.toLowerCase()}` : '';
  return `Your stable's crest: ${emblem}${field} with a ${border}${pattern}`;
}

const colorFields = ['crestColor', 'borderColor', 'textColor'] as const;

/**
 * The catalog extended with the retired parts a stored crest still holds (CD-11): their
 * labels, swatches, art paths, split masks and readability, all sent by the server. The
 * result is for drawing the crest and for judging what is readable, so a crest that uses
 * a retired option keeps its art and tint. It is never what "Try another" rolls from, and
 * the workshop still offers a retired part only in the field that holds it.
 */
export function withRetiredParts(
  catalog: CrestCatalogReady,
  stored: StoredCrest | null | undefined
): CrestCatalogReady {
  const retired = stored?.retired;
  if (!stored || !retired) return catalog;
  const render = stored.retiredRender ?? {};
  const missing = (list: { id: string }[], id: string) => !list.some((entry) => entry.id === id);

  const shapes = catalog.shapes.map((shape) => {
    const masks = render.patternMasks?.[shape.id];
    return masks ? { ...shape, patternMasks: { ...shape.patternMasks, ...masks } } : shape;
  });
  if (retired.shape && missing(shapes, stored.shape)) {
    shapes.push({
      id: stored.shape,
      label: retired.shape.label,
      layers: render.shape?.layers ?? {},
      patternMasks: render.patternMasks?.[stored.shape] ?? {},
    });
  }

  const fieldPatterns = [...catalog.fieldPatterns];
  if (retired.fieldPattern && missing(fieldPatterns, stored.fieldPattern)) {
    fieldPatterns.push({
      id: stored.fieldPattern,
      label: retired.fieldPattern.label,
      plain: render.fieldPattern?.plain ?? false,
    });
  }

  const emblems = [...catalog.emblems];
  if (retired.emblem && stored.emblem && missing(emblems, stored.emblem)) {
    emblems.push({
      id: stored.emblem,
      label: retired.emblem.label,
      layers: render.emblem?.layers ?? {},
    });
  }

  const bannerCuts = [...catalog.bannerCuts];
  if (retired.bannerCut && missing(bannerCuts, stored.bannerCut)) {
    bannerCuts.push({
      id: stored.bannerCut,
      label: retired.bannerCut.label,
      layers: render.bannerCut?.layers ?? {},
    });
  }

  const colors = [...catalog.colors];
  for (const field of colorFields) {
    const part = retired[field];
    if (part?.swatch && missing(colors, stored[field])) {
      colors.push({ id: stored[field], label: part.label, swatch: part.swatch });
    }
  }

  const unreadableOn: Record<string, string[]> = { ...catalog.unreadableOn };
  for (const [background, texts] of Object.entries(render.unreadableOn ?? {})) {
    unreadableOn[background] = [...new Set([...(unreadableOn[background] ?? []), ...texts])];
  }

  return { ...catalog, shapes, fieldPatterns, emblems, bannerCuts, colors, unreadableOn };
}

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

/** The crest she opens the workshop on: her stored one, else a random ready-made one. */
export function startingCrest(
  catalog: CrestCatalogReady,
  stored: StoredCrest | null,
  random?: () => number
): CrestDocument | null {
  if (stored) {
    const { retired: _retired, ...document } = stored;
    return document;
  }
  return randomCrest(catalog, random);
}

/** An authored description built from labels, never ids (CU-12). */
export function describeCrest(
  catalog: CrestCatalogReady,
  document: CrestDocument,
  stored?: StoredCrest | null
): string {
  const retired = stored?.retired ?? {};
  const color = (id: string, key: 'crestColor' | 'borderColor' | 'textColor') =>
    retired[key]?.label ?? labelOf(catalog.colors, id);
  const shape = retired.shape?.label ?? labelOf(catalog.shapes, document.shape);
  const split = catalog.fieldPatterns.find((entry) => entry.id === document.fieldPattern);
  const emblem = document.emblem
    ? `a ${color(document.textColor, 'textColor')} ${retired.emblem?.label ?? labelOf(catalog.emblems, document.emblem)} on `
    : '';
  const field = `a ${color(document.crestColor, 'crestColor')} ${shape}`;
  const border = `${color(document.borderColor, 'borderColor')} border`;
  const pattern = split && !split.plain ? `, split ${split.label.toLowerCase()}` : '';
  return `Your stable's crest: ${emblem}${field} with a ${border}${pattern}`;
}

/** The label of an option for display, falling back to retired render data she still holds. */
export function optionsWithRetired<T extends CrestOption>(
  options: T[],
  currentId: string | null,
  retired?: { label: string; swatch?: string }
): (CrestOption & { swatch?: string })[] {
  if (!currentId || !retired || options.some((option) => option.id === currentId)) return options;
  return [...options, { id: currentId, label: retired.label, swatch: retired.swatch }];
}

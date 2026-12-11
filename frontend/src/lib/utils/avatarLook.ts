/**
 * Pure helpers for the dressing room (Equoria-e31ko.1; design draft F-04, F-18, D-09).
 *
 * The browser never invents an option: everything offered comes from the catalog
 * response, and a piece that needs a wardrobe entry is worn from one she owns. The server
 * stays the judge of every save.
 */

import type {
  AvatarCatalogReady,
  AvatarDocument,
  AvatarItemOption,
  AvatarOption,
  AvatarPiece,
  AvatarWardrobeEntry,
} from '@/lib/api/avatar';

export const unknownLabel = 'something new';

export function labelOf(list: AvatarOption[], id: string | null | undefined): string {
  return list.find((entry) => entry.id === id)?.label ?? unknownLabel;
}

/** The colours she can pick for an item: all of a starter piece's, or those she owns. */
export function colorsFor(item: AvatarItemOption, entries: AvatarWardrobeEntry[]): string[] {
  if (item.starter) return item.colors;
  return item.colors.filter((color) =>
    entries.some((entry) => entry.itemId === item.id && entry.color === color)
  );
}

/** Items of a slot she may wear: free starter pieces, and pieces she owns. */
export function wearableItems(
  catalog: AvatarCatalogReady,
  slot: string,
  entries: AvatarWardrobeEntry[]
): AvatarItemOption[] {
  return catalog.items.filter((item) => item.slot === slot && colorsFor(item, entries).length > 0);
}

/** A piece of an item in a colour, carrying the wardrobe entry when it is not a starter piece. */
export function pieceFor(
  item: AvatarItemOption,
  color: string,
  entries: AvatarWardrobeEntry[]
): AvatarPiece {
  if (item.starter) return { item: item.id, color, entry: null };
  const owned = entries.find((entry) => entry.itemId === item.id && entry.color === color);
  return { item: item.id, color, entry: owned?.id ?? null };
}

const firstOr = (list: AvatarOption[], id: string): string =>
  list.some((entry) => entry.id === id) ? id : (list[0]?.id ?? id);

/**
 * The look the room opens with: her stored look, else the catalog's default, with any
 * option that is no longer offered swapped for the first one that is (so a click on
 * "Wear this look" never starts from something the server would refuse).
 */
export function startingLook(
  catalog: AvatarCatalogReady,
  stored: AvatarDocument | null,
  entries: AvatarWardrobeEntry[]
): AvatarDocument {
  const source = stored ?? catalog.defaultLook;
  const outfit: AvatarDocument['outfit'] = {};
  for (const { slot, required } of catalog.slots) {
    const piece = source.outfit[slot] ?? null;
    const item = piece ? catalog.items.find((entry) => entry.id === piece.item) : undefined;
    const usable =
      piece && item && item.slot === slot && colorsFor(item, entries).includes(piece.color);
    if (usable) {
      outfit[slot] = pieceFor(item, piece.color, entries);
    } else if (required) {
      const fallback = wearableItems(catalog, slot, entries)[0];
      const color = fallback ? colorsFor(fallback, entries)[0] : undefined;
      outfit[slot] = fallback && color ? pieceFor(fallback, color, entries) : null;
    } else {
      outfit[slot] = null;
    }
  }
  return {
    version: catalog.documentVersion,
    base: firstOr(catalog.bases, source.base),
    skinTone: firstOr(catalog.skinTones, source.skinTone),
    eyeColor: firstOr(catalog.eyeColors, source.eyeColor),
    hairStyle: firstOr(catalog.hairStyles, source.hairStyle),
    hairLength: firstOr(catalog.hairLengths, source.hairLength),
    hairColor: firstOr(catalog.hairColors, source.hairColor),
    outfit,
  };
}

/** Whether two pieces in the look are a pair the catalog says do not go together. */
export function clashes(catalog: AvatarCatalogReady, look: AvatarDocument): boolean {
  const worn = Object.values(look.outfit)
    .filter((piece): piece is AvatarPiece => piece !== null)
    .map((piece) => piece.item);
  return catalog.incompatiblePairs.some(([a, b]) => worn.includes(a) && worn.includes(b));
}

/** Plain-English alt text built from labels, never from ids (F-18). */
export function describeLook(catalog: AvatarCatalogReady, look: AvatarDocument): string {
  const parts: string[] = [];
  const hair = `${labelOf(catalog.hairLengths, look.hairLength)} ${labelOf(
    catalog.hairStyles,
    look.hairStyle
  )} ${labelOf(catalog.hairColors, look.hairColor)} hair`;
  parts.push(hair.toLowerCase());
  for (const { slot } of catalog.slots) {
    const piece = look.outfit[slot];
    if (!piece) continue;
    const item = labelOf(catalog.items, piece.item);
    const color = labelOf(catalog.garmentColors, piece.color);
    parts.push(`${color} ${item}`.toLowerCase());
  }
  return `Your rider: ${parts.join(', ')}`;
}

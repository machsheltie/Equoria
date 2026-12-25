/**
 * Avatar API client (Equoria-e31ko.1; design draft R-01 to R-03).
 *
 *   GET /api/v1/avatar/catalog  → AvatarCatalog (only `ready: false` until the art lands)
 *   GET /api/v1/avatar          → OwnAvatar (her stored look and wardrobe)
 *   PUT /api/v1/avatar          → { avatar } (replaces the whole look)
 *
 * Every option arrives with an authored label; the ids are opaque and never shown.
 */

import { apiClient } from '../http/apiClient.js';

export interface AvatarOption {
  id: string;
  label: string;
  /** A colour swatch (hex) for colour options. */
  swatch?: string;
}

export interface AvatarHairLength extends AvatarOption {
  /** The hair layers this length draws, such as 'hairBack' or 'hairFront'. */
  parts: string[];
}

export interface AvatarItemOption extends AvatarOption {
  slot: string;
  /** Colour ids this piece comes in. */
  colors: string[];
  parts: string[];
  /** A free starter piece (no wardrobe entry needed). */
  starter: boolean;
  /** Whether this legwear's lower layer sits over, rather than under, boots. */
  overBoots?: boolean;
}

export interface AvatarSlot {
  slot: string;
  required: boolean;
  tiers: string[];
}

export interface AvatarPiece {
  item: string;
  color: string;
  /** The wardrobe entry the piece is worn from, or null for a free starter piece. */
  entry: string | null;
}

export interface AvatarDocument {
  version: number;
  base: string;
  skinTone: string;
  eyeColor: string;
  hairStyle: string;
  hairLength: string;
  hairColor: string;
  outfit: Record<string, AvatarPiece | null>;
}

export interface AvatarTrimBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AvatarAsset {
  fileId: string;
  layer: {
    kind: 'body' | 'eyes' | 'brows' | 'hair' | 'item';
    base: string;
    tone?: string;
    style?: string;
    length?: string;
    item?: string;
    part?: string;
  };
  /** Exact path per tier ('full', 'mid', 'portrait'); only the tiers the layer is made in. */
  paths: Partial<Record<'full' | 'mid' | 'portrait', string>>;
  /** Pixel bounds on the untrimmed canvas. Portrait files always use the full canvas. */
  trim?: Record<'full' | 'mid', AvatarTrimBox>;
}

export interface AvatarCatalogDark {
  assetRevision: string;
  ready: false;
}

export interface AvatarCatalogReady {
  assetRevision: string;
  ready: true;
  documentVersion: number;
  /** Canonical back-to-front layer order supplied by the server. */
  drawOrder: string[];
  slots: AvatarSlot[];
  bases: AvatarOption[];
  skinTones: AvatarOption[];
  eyeColors: AvatarOption[];
  hairStyles: AvatarOption[];
  hairLengths: AvatarHairLength[];
  hairColors: AvatarOption[];
  garmentColors: AvatarOption[];
  items: AvatarItemOption[];
  incompatiblePairs: [string, string][];
  defaultLook: AvatarDocument;
  assets: AvatarAsset[];
}

export type AvatarCatalog = AvatarCatalogDark | AvatarCatalogReady;

export interface AvatarWardrobeEntry {
  id: string;
  itemId: string;
  color: string;
  itemLabel: string | null;
  colorLabel: string | null;
}

export interface OwnAvatar {
  avatar: AvatarDocument | null;
  entries: AvatarWardrobeEntry[];
}

export const avatarApi = {
  getCatalog: () => apiClient.get<AvatarCatalog>('/api/v1/avatar/catalog'),
  getOwn: () => apiClient.get<OwnAvatar>('/api/v1/avatar'),
  save: (document: AvatarDocument) =>
    apiClient.put<{ avatar: AvatarDocument }>('/api/v1/avatar', document),
};

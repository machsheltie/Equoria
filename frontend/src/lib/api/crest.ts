/**
 * Crest API client (Equoria-e31ko.2; design draft CR-01 to CR-03).
 *
 *   GET /api/v1/crest/catalog  -> CrestCatalog (only `ready: false` until the art lands)
 *   GET /api/v1/crest          -> { crest } (her stored crest, or null)
 *   PUT /api/v1/crest          -> { crest } (replaces the whole document)
 *
 * Every option arrives with an authored label; the ids are opaque and never shown.
 * Art paths come only from the catalog; the browser builds none.
 */

import { apiClient } from '../http/apiClient.js';

export type CrestTier = 'full' | 'mid' | 'badge';
export type CrestTierPaths = Partial<Record<CrestTier, string>>;

export interface CrestOption {
  id: string;
  label: string;
}

export interface CrestColor extends CrestOption {
  swatch: string;
}

export interface CrestPattern extends CrestOption {
  /** The plain pattern draws no split layer. */
  plain: boolean;
}

export interface CrestShape extends CrestOption {
  /** field, border and shade layers. */
  layers: Partial<Record<'field' | 'border' | 'shade', CrestTierPaths>>;
  /** The split-pattern mask for this shape, by pattern id. */
  patternMasks: Record<string, CrestTierPaths>;
}

export interface CrestEmblem extends CrestOption {
  /** The emblem itself, and an optional untinted detail layer. */
  layers: Partial<Record<'emblem' | 'emblemDetail', CrestTierPaths>>;
}

export interface CrestBannerCut extends CrestOption {
  layers: Partial<Record<'hardware' | 'cloth' | 'trim' | 'shade', CrestTierPaths>>;
}

export interface CrestDocument {
  version: number;
  shape: string;
  fieldPattern: string;
  emblem: string | null;
  crestColor: string;
  borderColor: string;
  textColor: string;
  bannerCut: string;
}

/** What the server sends back for a stored crest: the document plus render data for retired parts. */
export interface StoredCrest extends CrestDocument {
  retired?: Partial<Record<keyof CrestDocument, { label: string; swatch?: string }>>;
}

export interface CrestCatalogDark {
  assetRevision: string;
  ready: false;
}

export interface CrestCatalogReady {
  assetRevision: string;
  ready: true;
  tierFormats: Record<CrestTier, string>;
  placeholderShield: CrestTierPaths | null;
  documentVersion: number;
  minimumContrast: number;
  shapes: CrestShape[];
  fieldPatterns: CrestPattern[];
  emblems: CrestEmblem[];
  bannerCuts: CrestBannerCut[];
  colors: CrestColor[];
  /** For each color: the text colors that will not show on it. */
  unreadableOn: Record<string, string[]>;
}

export type CrestCatalog = CrestCatalogDark | CrestCatalogReady;

export interface OwnCrest {
  crest: StoredCrest | null;
}

export const crestApi = {
  getCatalog: () => apiClient.get<CrestCatalog>('/api/v1/crest/catalog'),
  getOwn: () => apiClient.get<OwnCrest>('/api/v1/crest'),
  save: (document: CrestDocument) =>
    apiClient.put<{ crest: StoredCrest }>('/api/v1/crest', document),
};

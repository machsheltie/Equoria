/**
 * Shared types for HorseDetailPage and its lazy-loaded tab sub-panels.
 *
 * These are the local-to-page types that the tab components need. They are
 * the detail endpoint's own `Horse` interface. It includes fields beyond the
 * list DTO (parentIds, tack, feed-system fields, etc.) without pretending that
 * every horse endpoint shares one entity-wide shape.
 */

import type { HealthBand } from '@/lib/healthWords';
import type { HairLine } from '@/lib/api/types';

export interface HorseStats {
  precision: number;
  strength: number;
  speed: number;
  agility: number;
  intelligence: number;
  stamina: number;
  balance: number;
  flexibility: number;
  obedience: number;
  focus: number;
}

export interface Horse {
  id: number;
  name: string;
  breed: string;
  breedId?: number;
  breedRegistrationStatus?: 'eligible' | 'ineligible' | null;
  age: number;
  // Age in game years (1 game year = 7 days), from the server; breeding and
  // standing at stud go by it (owner ruling 2026-10-23: ages 3-20).
  ageYears?: number;
  gender: string;
  dateOfBirth: string;
  healthStatus: string;
  // Bond with the horse's groom, 0-100; shown on the horse page at every age.
  bondScore?: number;
  imageUrl?: string;
  stats: HorseStats;
  disciplineScores: Record<string, number>;
  // No `traits` or `description` (Equoria-49ouo): neither read sends them. The
  // horse's revealed traits are on the Genetics tab.
  forSale?: boolean;
  salePrice?: number;
  // Stud listing fields (Equoria-q072) — set/cleared via /api/v1/horses/:id/stud-listing
  studStatus?: string;
  studFee?: number;
  userId?: string;
  parentIds?: {
    sireId?: number;
    damId?: number;
  };
  // Equipped tack — JSON field from Prisma; includes item IDs + <category>_condition values
  tack?: Record<string, unknown>;
  // Equoria-67wi8: slot -> the worn item's authored name, from the tack catalogue.
  tackNames?: Record<string, string>;
  // Phenotype JSONB — colorName is the player-visible color (Equoria-lsi5),
  // the one source of a horse's color; the UI shows 'not recorded' when it is
  // absent (Equoria-iwy3).
  phenotype?: { colorName?: string; [key: string]: unknown } | null;
  // The white pattern that shows, in the server's words (Equoria-mxjkz). The page
  // never works it out from the phenotype: the game admin's holds the raw flags.
  whitePattern?: string | null;
  // Mane, tail and feathering in the server's words (Q-DESK-1012 A).
  hairLines?: HairLine[];
  // Feed-system redesign 2026-04-29 (A11/A16): per-horse equipped feed tier
  // and the three derived health bands injected by the backend serializer
  // (backend/utils/horseHealth.mjs withHealth()).
  lastFedDate?: string | null;
  // The server takes a feed for her foal today, whatever lastFedDate says (Equoria-xrbw9).
  feedingDayOpen?: boolean;
  // The date of the horse's last vet check (Horse.lastVettedDate; Equoria-oey96.56).
  lastVettedDate?: string | null;
  equippedFeedType?: string | null;
  feedHealth?: HealthBand;
  vetHealth?: HealthBand;
  displayedHealth?: HealthBand;
  // Feed-system redesign 2026-04-29 (B6, Equoria-ta4s): in-foal state on the
  // mare's row. Set by `breedFoal()` (B3); consumed by `runFoalingJob()` (B5).
  inFoalSinceDate?: string | null;
  pregnancySireId?: number | null;
  pregnancyFeedingsByTier?: Record<string, number>;
  // Epic 31D — innate behavioural temperament (one of 12 types). May be null
  // on legacy horses that predate the temperament system (Equoria-8k7k).
  temperament?: string | null;
  // Epic 31F-FE-2 / Equoria-8xfo — conformation title fields from the
  // /horses/:id payload. currentTitle is null for never-shown horses;
  // titlePoints starts at 0; breedingValueBoost is a 0..N multiplier
  // (0.10 == +10%). Optional because legacy horses predate the title system.
  currentTitle?: string | null;
  titlePoints?: number;
  breedingValueBoost?: number;
  // Epic 31E-3 / Equoria-ga5g — markings generated alongside coat color and
  // stored on Horse.phenotype JSONB by markingGenerationService.mjs. Optional
  // because legacy horses (created before 31E-3) won't have markings on the
  // phenotype payload. Each field independently optional so we can render
  // partial data when only some fields exist.
  markings?: HorseMarkings | null;
}

export interface HorseLegMarkings {
  frontLeft?: string;
  frontRight?: string;
  hindLeft?: string;
  hindRight?: string;
}

export interface HorseAdvancedMarkings {
  bloodyShoulderPresent?: boolean;
  snowflakePresent?: boolean;
  frostPresent?: boolean;
  /** Equoria-a5x2w: sabino-like body white of a horse with two W20 copies. */
  bodyWhitePresent?: boolean;
  /** Equoria-41k97: sparse mane and tail, on some horses of the five spotted breeds. */
  sparseManeTailPresent?: boolean;
}

export interface HorseModifiers {
  isSooty?: boolean;
  isFlaxen?: boolean;
  hasPangare?: boolean;
  isRabicano?: boolean;
}

export interface HorseMarkings {
  faceMarking?: string;
  legMarkings?: HorseLegMarkings;
  advancedMarkings?: HorseAdvancedMarkings;
  modifiers?: HorseModifiers;
}

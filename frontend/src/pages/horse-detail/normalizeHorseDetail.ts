/**
 * normalizeHorseDetail — GET /horses/:id payload -> the detail page's Horse
 * (Equoria-q4uem.12).
 *
 * The page used to re-read most of this payload through `as unknown as` casts
 * (twenty of them), which told the compiler a field existed without checking
 * the wire. `HorseSummary` already declares every field the page needs, so the
 * only reads that stay guarded are the JSONB columns (`phenotype`), whose
 * runtime shape the type cannot promise. Those go through type guards.
 *
 * Pure: builds a NEW object so the React Query cache entry is never mutated.
 */

import type { HorseSummary } from '@/lib/api/types';
import type {
  Horse,
  HorseAdvancedMarkings,
  HorseLegMarkings,
  HorseMarkings,
  HorseModifiers,
  HorseStats,
} from './HorseDetailPageTypes';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function booleanOrUndefined(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function legMarkingsFrom(value: unknown): HorseLegMarkings | undefined {
  if (!isRecord(value)) return undefined;
  return {
    frontLeft: stringOrUndefined(value.frontLeft),
    frontRight: stringOrUndefined(value.frontRight),
    hindLeft: stringOrUndefined(value.hindLeft),
    hindRight: stringOrUndefined(value.hindRight),
  };
}

function advancedMarkingsFrom(value: unknown): HorseAdvancedMarkings | undefined {
  if (!isRecord(value)) return undefined;
  return {
    bloodyShoulderPresent: booleanOrUndefined(value.bloodyShoulderPresent),
    snowflakePresent: booleanOrUndefined(value.snowflakePresent),
    frostPresent: booleanOrUndefined(value.frostPresent),
    // Equoria-a5x2w: W20/W20 body white (owner Q-DESK-534 A).
    bodyWhitePresent: booleanOrUndefined(value.bodyWhitePresent),
    // Equoria-41k97: sparse mane and tail (owner Q-DESK-552 A).
    sparseManeTailPresent: booleanOrUndefined(value.sparseManeTailPresent),
  };
}

function modifiersFrom(value: unknown): HorseModifiers | undefined {
  if (!isRecord(value)) return undefined;
  return {
    isSooty: booleanOrUndefined(value.isSooty),
    isFlaxen: booleanOrUndefined(value.isFlaxen),
    hasPangare: booleanOrUndefined(value.hasPangare),
    isRabicano: booleanOrUndefined(value.isRabicano),
  };
}

/**
 * Epic 31E-3 / Equoria-ga5g — markings live on the phenotype JSONB. Pluck the
 * marking fields into a flat shape; null when none is present. A visit is read
 * through here too, so both pages show the same words (Equoria-bj9pb).
 */
export function markingsFrom(phenotype: Record<string, unknown> | null): HorseMarkings | null {
  if (!phenotype) return null;
  const faceMarking = stringOrUndefined(phenotype.faceMarking);
  const legMarkings = legMarkingsFrom(phenotype.legMarkings);
  const advancedMarkings = advancedMarkingsFrom(phenotype.advancedMarkings);
  const modifiers = modifiersFrom(phenotype.modifiers);
  if (
    faceMarking === undefined &&
    legMarkings === undefined &&
    advancedMarkings === undefined &&
    modifiers === undefined
  ) {
    return null;
  }
  return { faceMarking, legMarkings, advancedMarkings, modifiers };
}

export function normalizeHorseDetail(raw: HorseSummary): Horse {
  // The API returns the Prisma relation object { id, name, ... } for breed
  // (null when the row has no breedId), but the page and its tabs expect the
  // plain breed name.
  const breed = raw.breed?.name ?? '';

  // The Prisma model stores `sex` (e.g. "Mare"); the page's Horse calls it `gender`.
  const gender = raw.sex || '';

  // The row carries the ten stats as flat columns (Equoria-yzmos: the detail
  // read never sends a nested `stats` object); the page groups them.
  const stats: HorseStats = {
    precision: raw.precision ?? 0,
    strength: raw.strength ?? 0,
    speed: raw.speed ?? 0,
    agility: raw.agility ?? 0,
    intelligence: raw.intelligence ?? 0,
    stamina: raw.stamina ?? 0,
    balance: raw.balance ?? 0,
    flexibility: raw.flexibility ?? 0,
    obedience: raw.obedience ?? 0,
    focus: raw.focus ?? 0,
  };

  // JSONB type guard per .claude/rules/CONTRIBUTING.md §1 — Prisma returns
  // JsonValue, which can be null, a primitive, an array or an object. The type
  // says object|null; the wire is not bound by it.
  const phenotypeValue: unknown = raw.phenotype;
  const phenotypeRecord = isRecord(phenotypeValue) ? phenotypeValue : null;

  return {
    id: raw.id,
    name: raw.name,
    breed,
    breedId: raw.breedId,
    breedRegistrationStatus:
      raw.breedRegistrationStatus === 'eligible' || raw.breedRegistrationStatus === 'ineligible'
        ? raw.breedRegistrationStatus
        : null,
    // Equoria-55soj: the page shows the live age the server computes from the
    // birth date (ageYears), not the stored age column, which can be stale.
    age: typeof raw.ageYears === 'number' ? raw.ageYears : raw.age,
    ageYears: raw.ageYears,
    gender,
    // Equoria-gncv — null for legacy horses with no temperament.
    temperament: raw.temperament ?? null,
    dateOfBirth: raw.dateOfBirth,
    healthStatus: raw.displayedHealth ?? raw.healthStatus,
    bondScore: raw.bondScore,
    imageUrl: raw.imageUrl,
    stats,
    disciplineScores: raw.disciplineScores ?? {},
    forSale: raw.forSale,
    salePrice: raw.salePrice,
    // Equoria-zd12a: a stallion at stud shows its standing, the fee its owner
    // set, and the control to remove it from stud.
    studStatus: raw.studStatus ?? undefined,
    studFee: raw.studFee ?? undefined,
    userId: raw.userId,
    // Equoria-qi7rm: the detail read sends the row's sireId / damId; nothing
    // on the server builds parentIds, so without these a bred horse showed
    // "Store Horse" parents with no links and no View Parents (Equoria-49ouo:
    // they are the only source).
    parentIds: {
      sireId: raw.sireId ?? undefined,
      damId: raw.damId ?? undefined,
    },
    tack: raw.tack,
    tackNames: isRecord(raw.tackNames) ? raw.tackNames : {},
    // Equoria-lsi5 + Equoria-iwy3: the render layer shows phenotype.colorName,
    // else 'not recorded'.
    phenotype: phenotypeRecord
      ? { ...phenotypeRecord, colorName: stringOrUndefined(phenotypeRecord.colorName) }
      : null,
    whitePattern: stringOrUndefined(raw.whitePattern) ?? null,
    markings: markingsFrom(phenotypeRecord),
    hairLines: raw.hairLines ?? [],
    // In-foal state — feed-system redesign 2026-04-29 (B6, Equoria-ta4s).
    inFoalSinceDate: raw.inFoalSinceDate ?? null,
    pregnancySireId: raw.pregnancySireId ?? null,
    pregnancyFeedingsByTier: raw.pregnancyFeedingsByTier ?? {},
    lastFedDate: raw.lastFedDate ?? null,
    feedingDayOpen: raw.feedingDayOpen ?? false,
    lastVettedDate: raw.lastVettedDate ?? null,
    equippedFeedType: raw.equippedFeedType ?? null,
    feedHealth: raw.feedHealth,
    // Equoria-u0jop: the server's displayed health (worse of feed and vet) is
    // what every gate checks and what the health badge and labels show.
    vetHealth: raw.vetHealth,
    displayedHealth: raw.displayedHealth,
    // Equoria-8xfo (31F-FE-2) — conformation title fields. currentTitle is null
    // for never-shown horses; titlePoints starts at 0; breedingValueBoost is a
    // 0..N multiplier (0.10 == +10%).
    currentTitle: raw.currentTitle ?? null,
    titlePoints: raw.titlePoints ?? 0,
    breedingValueBoost: raw.breedingValueBoost ?? 0,
  };
}

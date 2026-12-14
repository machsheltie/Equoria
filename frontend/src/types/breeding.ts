/**
 * Shared breeding vocabulary.
 *
 * Endpoint DTOs and feature views belong to `lib/api`; this module keeps only
 * the canonical sex vocabulary consumed by the API horse adapter.
 */

/**
 * Mirrors backend/constants/schema.mjs HORSE_SEX /
 * packages/database/horseSexCanonical.mjs CANONICAL_HORSE_SEX_VALUES — the
 * database never stores 'Male'/'Female'. 'Filly'/'Colt' are young
 * mares/stallions, not separate sexes; use isFemaleHorseSex/isMaleHorseSex
 * from '@/lib/utils' for any breeding-eligibility group check instead of
 * comparing against a single exact value.
 */
export type HorseSex = 'Stallion' | 'Mare' | 'Colt' | 'Filly';

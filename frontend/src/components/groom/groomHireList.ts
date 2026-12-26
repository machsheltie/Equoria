/** The one hire list of new grooms and grooms back for hire (q284): its entries and order. */

import type { MarketplaceGroom } from '@/lib/api-client';
import type { PoolGroom } from '@/lib/api/staffPoolTypes';

/** One card in the hire list: a new groom, or one back for hire (q284). */
export type GroomEntry =
  | { kind: 'offer'; groom: MarketplaceGroom }
  | { kind: 'returning'; groom: PoolGroom };

/** The same card before and after a reload. */
export const entryKey = (e: GroomEntry) =>
  e.kind === 'offer' ? e.groom.marketplaceId : `returning-${e.groom.id}`;

const entryName = (e: GroomEntry) =>
  e.kind === 'offer' ? `${e.groom.firstName} ${e.groom.lastName}` : e.groom.name;
const entryPrice = (e: GroomEntry) => e.groom.weeklyFee;
const entryExperience = (e: GroomEntry) =>
  e.kind === 'offer' ? e.groom.experience : ((e.groom as { experience?: number }).experience ?? 0);

const orders: Record<string, (_a: GroomEntry, _b: GroomEntry) => number> = {
  name: (a, b) => entryName(a).localeCompare(entryName(b)),
  'price-asc': (a, b) => entryPrice(a) - entryPrice(b),
  'price-desc': (a, b) => entryPrice(b) - entryPrice(a),
  'experience-asc': (a, b) => entryExperience(a) - entryExperience(b),
  'experience-desc': (a, b) => entryExperience(b) - entryExperience(a),
};

export const compareEntries = (sortBy: string) => orders[sortBy] ?? orders.name;

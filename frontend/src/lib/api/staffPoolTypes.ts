/**
 * The staff hiring pools (owner rulings 2026-10-28, q153/q177; Equoria-266h7).
 *
 * A rider or groom a player lets go, or stops paying, returns to the hiring list at its
 * current level with what it has revealed intact. These are the rows of
 * GET /api/v1/riders/free-agents and GET /api/v1/groom-marketplace/free-agents: real
 * staff rows (hired by `id`, not a marketplace offer id), each with its weekly price
 * and only its revealed growth items, as authored labels.
 *
 * New riders wait in the rider pool too: it is the one list of riders for hire, the same
 * for every player (owner ruling Q-DESK-873, 2026-12-18; Equoria-cs5sh).
 */

import type { StaffGrowthView } from './types';
import type { GroomPersonality } from '../../types/groomPersonality';

export interface PoolRider {
  id: number;
  firstName: string;
  lastName: string;
  name: string;
  /** Stored word, used only as the badge key; players read `personalityLabel`. */
  personality: string;
  personalityLabel: string;
  /** Equoria-nawn5: star level (rookie..expert); shown through StaffLevelStars, never raw. */
  starLevel: string;
  bio?: string | null;
  /** One week at the rider's current level's price; hiring charges this once. */
  weeklyRate: number;
  growth?: StaffGrowthView;
}

export interface PoolGroom {
  id: number;
  name: string;
  /** Stored word, used only as the badge key; players read `personalityLabel`. */
  personality: GroomPersonality;
  personalityLabel: string;
  starLevel: string;
  bio?: string | null;
  /** One week at the groom's current level's price; hiring charges this once. */
  weeklyFee: number;
  growth?: StaffGrowthView<GroomPersonality>;
}

/** GET /api/v1/riders/free-agents (unwrapped `data`). */
export interface PoolRiderList {
  riders: PoolRider[];
  total: number;
}

/** What the rider list can be narrowed to; the server filters. */
export interface PoolRiderFilters {
  level?: string;
  personality?: string;
}

/** GET /api/v1/groom-marketplace/free-agents (unwrapped `data`). */
export interface PoolGroomList {
  grooms: PoolGroom[];
  total: number;
}

/** How many pool rows one page of the hiring list asks for (the server's maximum). */
export const staffPoolPageSize = 100;

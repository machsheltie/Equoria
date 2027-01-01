/**
 * Horses API client (Equoria-jog8w, Equoria-aodym slice 2).
 *
 * Owns the coat-color genetics/color response types (31E-4, Equoria-lsdb)
 * alongside the horsesApi surface that consumes them.
 */

import { apiClient } from '../http/apiClient.js';
import type { HorseListItemDto } from './horseList.js';
import type { HorseSummary, HorseXP } from './types.js';
import type { HorsePrestigeRank } from './horsePrestige';

/**
 * 31E-4 — coat-color genetics & color response types (Equoria-lsdb).
 * Both endpoints return the canonical envelope { success, message, data } where
 * `data === null` for legacy horses that pre-date the color-genetics system.
 */
export type HorseGeneticsResponse =
  | {
      horseId: number;
      horseName: string;
      colorGeneticsTested: true;
      colorGenotype: Record<string, string>;
      phenotype: Record<string, unknown> | null;
    }
  | {
      // Owner ruling 2026-10-26 (q72): until the Vet's Genetic Testing is paid
      // for, the server sends no genotype at all, except to the game admin
      // (owner ruling 2026-10-29 q294: she sees all colour genetics).
      horseId: number;
      horseName: string;
      colorGeneticsTested: false;
      colorGenotype?: Record<string, string>;
      phenotype?: Record<string, unknown> | null;
    };

/**
 * One offspring from GET /api/v1/horses/:id/offspring (Equoria-oey96.55): its id
 * and name only — a foal sold to another player exposes nothing more.
 */
export interface HorseOffspring {
  id: number;
  name: string;
}

/**
 * The foals answer as the server sends it (Equoria-vdsgk.2): 24 foals, oldest first, with the true
 * total and the cursor for the next 24.
 */
interface HorseFoalsEnvelope {
  data: HorseOffspring[];
  total?: number;
  pageInfo?: { nextCursor: string | null; hasMore: boolean };
}

/** One page of a horse's foals. `nextCursor` is null on the last page. */
export interface HorseFoalsPage {
  foals: HorseOffspring[];
  total: number;
  nextCursor: string | null;
}

/** A foal's one best show result; `event` is null for an ordinary show (Equoria-vdsgk.1). */
export interface ProgenyResult {
  event: string | null;
  showType: string;
  discipline: string;
  placement: number;
  showName: string;
  date: string;
  moreTitles: number;
}

/** What one foal is known for; a foal with nothing notable is not sent at all. */
export interface ProgenyHonor {
  id: number;
  hallOfFame: boolean;
  conformationTitle: string | null;
  /** The highest Prestige rank (Equoria-vdsgk.4): overall, unless one kind of competition is higher. */
  rank: HorsePrestigeRank | null;
  result: ProgenyResult | null;
}

const foalsPageOf = (body: HorseFoalsEnvelope): HorseFoalsPage => ({
  foals: body.data,
  total: body.total ?? body.data.length,
  nextCursor: body.pageInfo?.nextCursor ?? null,
});

/**
 * One horse in GET /api/v1/horses/:id/pedigree (Equoria-kvaii, the Royal
 * Studbook): public facts only, with its own sire and dam beneath it. The
 * root is the horse itself; five generations of ancestors hang below it. An
 * unrecorded parent (or one beyond the fifth generation) is null. The coat is
 * the colour name, shade and visible white pattern only, never the genotype.
 */
export interface HorsePedigreeEntry {
  id: number;
  name: string;
  sex: string | null;
  breed: string | null;
  colorName: string | null;
  shade: string | null;
  /** The white pattern that shows on the coat, in words (Q-DESK-1088 A). */
  whitePattern?: string | null;
  dateOfBirth: string | null;
  imageUrl: string | null;
  /** The conformation title earned in shows ('Champion'), if any. */
  title: string | null;
  hallOfFame: boolean;
  sire: HorsePedigreeEntry | null;
  dam: HorsePedigreeEntry | null;
}

/**
 * One line of GET /api/v1/horses/:id/discipline-scores (Equoria-a0fim): the
 * horse's score in a discipline (its three stats 50/30/20, its training there
 * and its saddle and bridle; no show-day modifiers) and that score's level.
 * `discipline` is the authored discipline name ('Show Jumping').
 */
export interface HorseDisciplineScore {
  discipline: string;
  score: number;
  level: number;
}

/**
 * One line of a familiarity day's breakdown (Equoria-40uae): an authored label
 * ('Time together', 'Affectionate'). `key` is for the code only; players read
 * `label`. No points (Q-DESK-505 + q164, Equoria-tj2j9: words, not numbers).
 */
export interface StaffFamiliarityLine {
  key: string;
  label: string;
}

/**
 * How well the horse knows one groom, rider or trainer (GET
 * /api/v1/horses/:id/staff-familiarity, Equoria-40uae). `today` is the day's gain
 * once it happened (`accrued: true`), the gain still to come while the person is
 * assigned (`accrued: false`: a groom's comes with today's grooming, a rider's or
 * trainer's overnight), or null for someone no longer assigned. A groom's `today`
 * carries no `gain` and only the lines that cannot reveal the groom's personality
 * fit (owner ruling Q-DESK-546 A, Equoria-07ymp).
 */
export interface StaffFamiliarity {
  staffType: 'groom' | 'rider' | 'trainer';
  staff: { id: number; name: string | null };
  isAssigned: boolean;
  score: number;
  activeAssignmentDays: number;
  firstAssignedAt: string;
  lastAssignedAt: string;
  today: { accrued: boolean; gain?: number; breakdown: StaffFamiliarityLine[] } | null;
}

/** POST /api/v1/horses/:id/allocate-stat answer. */
export interface AllocateStatResult {
  statName: string;
  newStatValue: number;
  remainingStatPoints: number;
}

/** One page of GET /api/v1/horses (Equoria-6tda3): the envelope with its keyset pageInfo. */
interface HorseListPage {
  data?: HorseListItemDto[];
  pageInfo?: { nextCursor?: string | null; hasMore?: boolean };
}

export const horsesApi = {
  // NOTE (Equoria-6p398.2, 2026-09-05 audit Finding 2): there is deliberately
  // no `create` here. `POST /api/v1/horses` handed any authenticated player a
  // free horse and is now closed (403). Players acquire horses through the
  // Horse Trader (`marketplaceApi` store purchase), through breeding, or as
  // the starter horse registration grants them. Do not re-add a generic
  // create helper; it would only ever receive a 403.
  // NOTE (Equoria-9tque, owner ruling 2026-09-08): there is deliberately no
  // `delete` here either — "players are not allowed to delete horses".
  // `DELETE /api/v1/horses/:id` is closed (403) for every caller. A player parts
  // with a horse by listing it in the marketplace, never by destroying it. Do not
  // add a delete helper or a "remove from stable" affordance that calls one.
  /**
   * The whole stable (Equoria-6tda3). GET /api/v1/horses answers at most 200
   * horses a page with keyset `pageInfo` (Equoria-cmw85.19); this follows
   * `pageInfo.nextCursor` to the last page, so a stable of more than 200 horses
   * is read in full. A failed page fails the whole read: never a partial stable.
   */
  list: async (): Promise<HorseListItemDto[]> => {
    const horses: HorseListItemDto[] = [];
    const cursorsUsed = new Set<string>();
    let cursor: string | null = null;
    for (;;) {
      const query: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
      const page: HorseListPage | HorseListItemDto[] = await apiClient.getEnvelope<
        HorseListPage | HorseListItemDto[]
      >(`/api/v1/horses?t=${Date.now()}${query}`);
      if (Array.isArray(page)) {
        horses.push(...page);
        return horses;
      }
      horses.push(...(page.data ?? []));
      const next: string | null = page.pageInfo?.hasMore
        ? (page.pageInfo.nextCursor ?? null)
        : null;
      if (!next) {
        return horses;
      }
      // A repeated cursor would loop for ever: fail the read rather than show part of the stable.
      if (cursorsUsed.has(next)) {
        throw { message: 'The horse list repeated a page.', status: 'error', statusCode: 500 };
      }
      cursorsUsed.add(next);
      cursor = next;
    }
  },
  /** `onAttempt` is called each time the read goes out, a replay included. */
  get: (horseId: number, onAttempt?: () => void) =>
    apiClient.get<HorseSummary>(`/api/v1/horses/${horseId}?t=${Date.now()}`, { onAttempt }),
  /** The owner's first 24 foals. */
  getOffspring: (horseId: number) =>
    apiClient
      .getEnvelope<HorseFoalsEnvelope>(`/api/v1/horses/${horseId}/offspring`)
      .then(foalsPageOf),
  /** The 24 foals after `cursor`; the same read for owner and visitor. */
  getMoreOffspring: (horseId: number, cursor: string) =>
    apiClient
      .getEnvelope<HorseFoalsEnvelope>(
        `/api/v1/horses/${horseId}/visit/offspring?cursor=${encodeURIComponent(cursor)}`
      )
      .then(foalsPageOf),
  /** Honors and best results of up to 24 of this horse's foals (Equoria-vdsgk.1). */
  getProgenyHonors: (horseId: number, foalIds: number[]) =>
    apiClient.get<{ foals: ProgenyHonor[] }>(
      `/api/v1/horses/${horseId}/progeny-honors?foals=${foalIds.join(',')}`
    ),
  /** The five-generation studbook pedigree; public, any player's horse (Equoria-kvaii). */
  getPedigree: (horseId: number) =>
    apiClient.get<HorsePedigreeEntry>(`/api/v1/horses/${horseId}/pedigree`),
  getXP: (horseId: number) => apiClient.get<HorseXP>(`/api/v1/horses/${horseId}/xp`),
  getDisciplineScores: (horseId: number) =>
    apiClient.get<{ disciplines: HorseDisciplineScore[] }>(
      `/api/v1/horses/${horseId}/discipline-scores`
    ),
  getStaffFamiliarity: (horseId: number) =>
    apiClient.get<{ horseId: number; relationships: StaffFamiliarity[] }>(
      `/api/v1/horses/${horseId}/staff-familiarity`
    ),
  /** Spend one earned stat allocation on `statName` (every 1,000 Horse Points earns one). */
  allocateStat: (horseId: number, statName: string) =>
    apiClient.post<AllocateStatResult>(`/api/v1/horses/${horseId}/allocate-stat`, { statName }),
  // NOTE (Equoria-4fnro, owner ruling 2026-09-14): there is deliberately no
  // `update` here any more. It existed to carry `{ name }` to PUT
  // /api/v1/horses/:id; renaming now has its own endpoint (`rename` below) and
  // the PUT route REFUSES any body containing `name`, which left this helper —
  // and the `useUpdateHorse` hook above it — with no caller. PUT /horses/:id
  // still accepts sex, gender, dateOfBirth, sireId and damId on the server; if a
  // surface ever needs one of those, add a helper for THAT, never one that takes
  // a name.
  /**
   * Rename a horse — the ONE way a player's chosen name reaches `horses.name`
   * after birth (Equoria-4fnro). PATCH /api/v1/horses/:id/name accepts exactly
   * `{ name }`, holds it to the shared name policy (1-40 characters, no `<`),
   * and answers `{ id, name }` with the name that was actually committed.
   */
  rename: (horseId: number, name: string) =>
    apiClient.patch<{ id: number; name: string }>(`/api/v1/horses/${horseId}/name`, { name }),
  /** List a stallion at stud (Equoria-q072). POST /api/v1/horses/:id/stud-listing */
  listAtStud: (horseId: number, studFee: number) =>
    apiClient.post<{
      id: number;
      name: string;
      sex: string;
      studStatus: string;
      studFee: number;
    }>(`/api/v1/horses/${horseId}/stud-listing`, { studFee }),
  /** Unlist a stallion from stud (Equoria-q072). DELETE /api/v1/horses/:id/stud-listing */
  unlistAtStud: (horseId: number) =>
    apiClient.delete<{
      id: number;
      name: string;
      sex: string;
      studStatus: string;
      studFee: number;
    }>(`/api/v1/horses/${horseId}/stud-listing`),
  getConformation: (horseId: number | string) =>
    apiClient.get<{
      horseId: number;
      horseName: string;
      breedId: number;
      conformationScores: {
        head: number;
        neck: number;
        shoulders: number;
        back: number;
        hindquarters: number;
        legs: number;
        hooves: number;
        topline: number;
        overallConformation: number;
      };
    }>(`/api/v1/horses/${horseId}/conformation`),
  getBreedAverages: (breedId: number | string) =>
    apiClient.get<{
      breedId: string;
      breedName: string;
      averages: {
        head: number;
        neck: number;
        shoulders: number;
        back: number;
        hindquarters: number;
        legs: number;
        hooves: number;
        topline: number;
        overallConformation: number;
      };
    }>(`/api/v1/breeds/${breedId}/conformation-averages`),
  // Equoria-aa6b — gait scores endpoint
  getGaits: (horseId: number | string) =>
    apiClient.get<{
      horseId: number;
      horseName: string;
      breedId: number;
      gaitScores: {
        walk: number;
        trot: number;
        canter: number;
        gallop: number;
        gaiting: { name: string; score: number }[] | null;
      };
    } | null>(`/api/v1/horses/${horseId}/gaits`),
  // Equoria-876o — temperament reference definitions (all 12 types)
  getTemperamentDefinitions: () =>
    apiClient.get<{
      count: number;
      definitions: {
        name: string;
        description: string;
      }[];
    }>(`/api/v1/horses/temperament-definitions`),
  // Equoria-lsdb — 31E-4 coat-color genetics endpoint.
  // Returns null when the horse has no genotype data (legacy horse), not an
  // error. Consumers should branch on `data === null` to render fallback UI.
  getGenetics: (horseId: number | string) =>
    apiClient.get<HorseGeneticsResponse | null>(`/api/v1/horses/${horseId}/genetics`),
};

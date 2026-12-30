import {
  useQueries,
  useQuery,
  useMutation,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { ApiError, HorseListItemDto, HorseSummary, horsesApi } from '@/lib/api-client';
import type {
  HorseDisciplineScore,
  HorseFoalsPage,
  ProgenyHonor,
  HorsePedigreeEntry,
  StaffFamiliarity,
} from '@/lib/api/horses';

const horseKeys = {
  all: ['horses'] as const,
  detail: (horseId: number) => ['horses', horseId] as const,
  offspring: (horseId: number) => ['horses', horseId, 'offspring'] as const,
  moreOffspring: (horseId: number, cursor: string) =>
    ['horses', horseId, 'offspring', 'after', cursor] as const,
  progenyHonors: (horseId: number, foalIds: number[]) =>
    ['horses', horseId, 'progeny-honors', foalIds.join(',')] as const,
  pedigree: (horseId: number) => ['horses', horseId, 'pedigree'] as const,
  disciplineScores: (horseId: number) => ['horses', horseId, 'discipline-scores'] as const,
  staffFamiliarity: (horseId: number) => ['horses', horseId, 'staff-familiarity'] as const,
};

/**
 * Refresh every horse's familiarity line at once. Assigning or unassigning a
 * rider or trainer changes who a horse is paired with, and an unassign knows only
 * the assignment, not the horse, so this matches by key shape instead of one id.
 */
export const invalidateStaffFamiliarity = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({
    predicate: ({ queryKey }) => queryKey[0] === 'horses' && queryKey[2] === 'staff-familiarity',
  });

/**
 * How well the horse knows each groom, rider and trainer it has been assigned
 * (Equoria-40uae). Under the ['horses', id] prefix, so grooming the horse (which
 * refreshes the horse) refreshes this too.
 */
export const useHorseStaffFamiliarity = (horseId: number) =>
  useQuery<StaffFamiliarity[], ApiError>({
    queryKey: horseKeys.staffFamiliarity(horseId),
    queryFn: async () => (await horsesApi.getStaffFamiliarity(horseId)).relationships,
    enabled: Number.isFinite(horseId) && horseId > 0,
    staleTime: 30 * 1000,
  });

/**
 * The horse's Discipline Scores (Equoria-a0fim): every discipline's score and
 * level, computed by the server with the show scorer's own flat score. Under
 * the ['horses', id] prefix, so anything that refreshes the horse (a stat
 * allocation, new tack) refreshes these too.
 */
export const useHorseDisciplineScores = (horseId: number) =>
  useQuery<HorseDisciplineScore[], ApiError>({
    queryKey: horseKeys.disciplineScores(horseId),
    queryFn: async () => (await horsesApi.getDisciplineScores(horseId)).disciplines,
    enabled: Boolean(horseId),
    staleTime: 60 * 1000,
  });

export const useHorses = () =>
  useQuery<HorseListItemDto[], ApiError>({
    queryKey: horseKeys.all,
    queryFn: horsesApi.list,
    staleTime: 2 * 60 * 1000, // 2 minutes — core entity, moderate update frequency
    // Owner ruling 2026-10-23 (Equoria-m00gp, option a): the community hub shows
    // an honest error with Try again when this cannot load. The default
    // networkMode 'online' pauses an offline query (no data, no error) instead.
    networkMode: 'always',
  });

/** Every read of a horse of the player's own is numbered each time it is sent. */
let ownReadsSent = 0;
/** What the server said of a horse to one read: here he is, or a 404. */
type OwnHorseAnswer = { sent: number; horse: HorseSummary } | { sent: number; gone: ApiError };
/** The answer to the read sent last of those answered, for each horse a query client holds. */
const decidingAnswer = new WeakMap<object, OwnHorseAnswer>();

/**
 * One horse of the player's own. A 404 says he is not hers (any more): the copy held from
 * before is dropped with it, so a late answer finds nothing to write into and a read that
 * merely fails brings nothing back. Only a good read makes him hers again (Equoria-aqxv4.6).
 *
 * Reads can overlap and be answered in any order, also after React Query has replaced them.
 * Of those answered with the horse or a 404 the one sent last decides: an older one ends as
 * that one did. Any other failure decides nothing. A read sent again after the sign-in was
 * renewed counts from then (Equoria-sf5jw). What the cache says of itself cannot tell: a
 * feeding or a stud save writes there too. Nor can an answer outlive a change of player or
 * a purchase: every read after that is sent later.
 */
export const useHorse = (horseId: number) =>
  useQuery<HorseSummary, ApiError>({
    queryKey: horseKeys.detail(horseId),
    queryFn: async ({ client, queryKey }) => {
      const query = client.getQueryCache().find<HorseSummary, ApiError>({ queryKey });
      let sent = 0;
      let answer: OwnHorseAnswer;
      try {
        const horse = await horsesApi.get(horseId, () => {
          sent = ownReadsSent += 1;
        });
        answer = { sent, horse };
      } catch (thrown) {
        const error = thrown as ApiError;
        if (error.statusCode !== 404) throw error;
        answer = { sent, gone: error };
      }
      const decided = query && decidingAnswer.get(query);
      if (decided && decided.sent > sent) answer = decided;
      if (query) decidingAnswer.set(query, answer);
      if ('horse' in answer) return answer.horse;
      // With nothing held there is nothing to drop: the read under way says what is so.
      if (query?.state.data) {
        query.setState({ data: undefined, error: answer.gone, status: 'error' });
      }
      throw answer.gone;
    },
    enabled: Boolean(horseId),
    staleTime: 60 * 1000,
  });

/**
 * A horse's offspring for the Progeny tab (Equoria-oey96.55): id + name each,
 * oldest first, including foals now owned by other players. Under the
 * ['horses'] prefix, so a rename refreshes the names here too.
 */
export const useHorseOffspring = (horseId: number) =>
  useQuery<HorseFoalsPage, ApiError>({
    queryKey: horseKeys.offspring(horseId),
    queryFn: () => horsesApi.getOffspring(horseId),
    enabled: Boolean(horseId),
    staleTime: 60 * 1000,
  });

/**
 * The pages of foals after the first, one query for each cursor the player has asked past
 * (Equoria-vdsgk.2). Offline fails instead of pausing, so the button never waits for ever.
 */
export const useLaterFoalPages = (horseId: number, cursors: string[]) =>
  useQueries({
    queries: cursors.map((cursor) => ({
      queryKey: horseKeys.moreOffspring(horseId, cursor),
      queryFn: (): Promise<HorseFoalsPage> => horsesApi.getMoreOffspring(horseId, cursor),
      staleTime: 60 * 1000,
      networkMode: 'always' as const,
    })),
  });

/** What the foals on screen went on to do, one query for each page of names. */
export const useProgenyHonors = (horseId: number, pages: number[][]) =>
  useQueries({
    queries: pages.map((foalIds) => ({
      queryKey: horseKeys.progenyHonors(horseId, foalIds),
      queryFn: (): Promise<{ foals: ProgenyHonor[] }> =>
        horsesApi.getProgenyHonors(horseId, foalIds),
      staleTime: 60 * 1000,
      networkMode: 'always' as const,
    })),
  });

/**
 * A horse's five-generation pedigree for the Royal Studbook (Equoria-kvaii).
 * Public: the same read serves the owner and a visitor. Under the
 * ['horses', id] prefix, so a rename of the horse refreshes it.
 */
export const useHorsePedigree = (horseId: number) =>
  useQuery<HorsePedigreeEntry, ApiError>({
    queryKey: horseKeys.pedigree(horseId),
    queryFn: () => horsesApi.getPedigree(horseId),
    enabled: Boolean(horseId),
    staleTime: 60 * 1000,
  });

/**
 * Rename a horse through the dedicated endpoint (Equoria-4fnro).
 *
 * WHY THERE IS NO `useUpdateHorse` BESIDE IT: renaming used to ride on
 * PUT /horses/:id, a mass-assignment route that also takes sex, dateOfBirth and
 * parentage. The owner ruled that the form uses the dedicated rename endpoint
 * and the older route stops renaming (Equoria-4fnro) — which left the update
 * hook with no caller at all, so it is gone rather than left as dead code for
 * someone to wire a name back through. PUT /horses/:id is now closed on the
 * server (410, Equoria-h4zni): sex, birth date and parentage are fixed at birth.
 *
 * Every surface that shows a horse's name is invalidated, because the name is
 * on all of them — the horse's own page, the roster, and the next-actions
 * prompts that call horses by name.
 */
export const useRenameHorse = () => {
  const queryClient = useQueryClient();
  return useMutation<{ id: number; name: string }, ApiError, { horseId: number; name: string }>({
    mutationFn: ({ horseId, name }) => horsesApi.rename(horseId, name),
    onSuccess: (_result, { horseId }) => {
      queryClient.invalidateQueries({ queryKey: horseKeys.detail(horseId) });
      queryClient.invalidateQueries({ queryKey: horseKeys.all });
      queryClient.invalidateQueries({ queryKey: ['next-actions'] });
    },
  });
};

export const horseQueryKeys = horseKeys;

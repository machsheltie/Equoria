/**
 * Stud breeding hooks (Equoria-q4uem.9): the visitor view of a horse, the
 * stallion's standing at stud, breeding to a stallion, and breeding requests.
 *
 * Every breeding or money move invalidates the horses (a mare goes in foal),
 * the requests and ['profile'] (the EQ balance), so no consumer shows a stale
 * mare state or balance. A stud standing change also refreshes the Marketplace
 * search, and a 409 (the stud fee or the mare changed) refreshes the stallion
 * and the search so the button shows the current terms (Equoria-e7tgc.9). There is no toast: each control reports its own
 * failure in place (FRONTEND_ASYNC_STATE_DOCTRINE §3).
 */

import { useLayoutEffect, useState } from 'react';
import {
  isCancelledError,
  useMutation,
  useQuery,
  useQueryClient,
  type Mutation,
  type QueryClient,
} from '@tanstack/react-query';
import type { ApiError, MarketplaceSearchHorse } from '@/lib/api-client';
import {
  studsApi,
  type HorseVisit,
  type StudAnswer,
  type StudChange,
  type StudMode,
  type StudRequestList,
  type StudRequestQuery,
} from '@/lib/api/studs';
import { isConflictError, isRefusal, refreshOnConflict } from '@/lib/http/conflict';
import { nextPress, noteBookingSent, takeDown } from './saleNews';
import { useMutationCacheNow } from './useMutatingNow';

export const studKeys = {
  visit: (horseId: number) => ['horses', horseId, 'visit'] as const,
  requests: (query: StudRequestQuery) => ['stud-requests', query] as const,
  allRequests: ['stud-requests'] as const,
  breed: () => ['stud-breeding'] as const,
  answer: (requestId: number) => ['stud-answer', requestId] as const,
};

/**
 * A horse read that answered 404: on another player's stallion, the owner-only
 * read. Breeding to him does not make him hers, so it is not read again. A
 * re-read would put that read back to pending (it holds no data), the horse page
 * would show its loading skeleton, and the Breed button would remount without
 * its "in foal" line (Equoria-xmk0). A refused purchase leaves it alone too.
 */
export function isNotHersRead(query: { state: { status: string; error: unknown } }): boolean {
  return (
    query.state.status === 'error' && (query.state.error as ApiError | null)?.statusCode === 404
  );
}

/** How often the reads of each horse were dropped, for a read that must see an answer. */
const drops = new Map<number, number>();

/**
 * Drops the reads of the catalog and of this horse that are under way. An invalidation alone
 * waits for a first read, asked before the answer, and asks nothing after it.
 */
export function dropReadsUnderWay(qc: QueryClient, horseId: number) {
  drops.set(horseId, (drops.get(horseId) ?? 0) + 1);
  void qc.cancelQueries({ queryKey: ['marketplace'] });
  void qc.cancelQueries({
    queryKey: ['horses', horseId],
    predicate: (query) => !isNotHersRead(query),
  });
}

function refreshAfterBreeding(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ['horses'], predicate: (query) => !isNotHersRead(query) });
  qc.invalidateQueries({ queryKey: studKeys.allRequests });
  qc.invalidateQueries({ queryKey: ['profile'] });
}

/** The visit in the catalog's words. */
const visitSays = (visit: HorseVisit): [number, Partial<MarketplaceSearchHorse>][] => [
  [
    visit.id,
    {
      color: visit.colorName,
      sale: visit.forSale && visit.salePrice !== null ? { price: visit.salePrice } : null,
      stud: visit.stud,
      isOwnHorse: visit.isOwn,
    },
  ],
];

/** Another player's horse (or any horse) as a visitor sees it. */
export const useHorseVisit = (horseId: number, enabled = true) =>
  useQuery<HorseVisit, ApiError>({
    queryKey: studKeys.visit(horseId),
    queryFn: ({ client }) => takeDown(client, () => studsApi.visit(horseId), visitSays),
    enabled: enabled && Boolean(horseId),
    staleTime: 60 * 1000,
    retry: false,
  });

/** One stallion's (incoming) or one mare's (outgoing) breeding requests. */
export const useStudRequests = (query: StudRequestQuery, enabled = true) =>
  useQuery<StudRequestList, ApiError>({
    queryKey: studKeys.requests(query),
    queryFn: () => studsApi.listRequests(query),
    enabled,
    staleTime: 30 * 1000,
  });

/** Saves what the player changed on a stud listing, or takes him off stud. */
export function useSetStudStanding(horseId: number) {
  const qc = useQueryClient();
  const readAgain = () => {
    dropReadsUnderWay(qc, horseId);
    qc.invalidateQueries({ queryKey: ['horses'] });
    qc.invalidateQueries({ queryKey: studKeys.allRequests });
    // The Marketplace search lists stallions at stud with their terms.
    qc.invalidateQueries({ queryKey: ['marketplace'] });
  };
  return useMutation<StudAnswer, ApiError, StudChange | 'offStud'>({
    mutationFn: (change) =>
      change === 'offStud'
        ? studsApi.takeOffStud(horseId)
        : studsApi.saveStudListing(horseId, change),
    onSuccess: ({ studStatus, studFee }) => {
      // The page shows what was written at once, not the older terms until he is read again.
      const written = { studStatus, studFee };
      qc.setQueryData(['horses', horseId], (horse?: object) => horse && { ...horse, ...written });
      readAgain();
    },
    // Without an answer it may have been saved, and the page must know before another save.
    onError: (error) => {
      if (isConflictError(error) || !isRefusal(error)) readAgain();
    },
  });
}

/**
 * Reads him again after a Save that changed nothing: what the page holds may be older
 * than what the server has, so only the answer to this read may be stated.
 */
export function useReadStanding(horseId: number) {
  const qc = useQueryClient();
  return useMutation<{ studStatus?: string; studFee?: number } | undefined, ApiError, void>({
    mutationFn: async () => {
      const queryKey = ['horses', horseId];
      // The first time he is asked anew. A dropped or replaced read ends with what was held
      // before it, so the one asked since is waited for (Equoria-pp9ea). Only someone else's
      // cancel goes round again; a read that fails ends the Save.
      let cancelRefetch = true;
      let dropsBefore: number | undefined;
      let wasCancelled: boolean;
      do {
        dropsBefore = drops.get(horseId);
        wasCancelled = false;
        try {
          const read = { queryKey, exact: true };
          await qc.refetchQueries(read, { throwOnError: true, cancelRefetch });
        } catch (error) {
          // The read that was waited for was dropped or replaced in its turn. Not every
          // refresh of the horses counts a drop (farrier, vet, care, tack).
          if (!isCancelledError(error)) throw error;
          wasCancelled = true;
        }
        cancelRefetch = false;
      } while (wasCancelled || drops.get(horseId) !== dropsBefore);
      return qc.getQueryData(queryKey);
    },
  });
}

/** How the stallion takes mares: her own, a Public Stud or a Private Stud. */
export type BreedingKind = 'own' | StudMode;

export interface BreedToStallionVars {
  kind: BreedingKind;
  sireId: number;
  damId: number;
  fee: number;
  /** The mare and the words for a yes, kept with what was sent: the terms may change. */
  mareName: string;
  doneLine: string;
}

/** A booking as it is sent, with the number of its press, by which its answer is known. */
type PressedBooking = BreedToStallionVars & { press: number };

const dayMs = 24 * 60 * 60 * 1000;

/** The one click: her own pair, a Public Stud booking, or a Private Stud request. */
export function useBreedToStallion() {
  const qc = useQueryClient();
  const { mutateAsync } = useMutation<unknown, ApiError, PressedBooking>({
    mutationKey: studKeys.breed(),
    mutationFn: ({ kind, sireId, damId, fee }) => {
      if (kind === 'own') return studsApi.breedOwnPair(sireId, damId);
      if (kind === 'public') return studsApi.bookPublicStud(sireId, damId, fee);
      return studsApi.requestPrivateStud(sireId, damId, fee);
    },
    onMutate: ({ sireId }) => {
      noteBookingSent(qc, sireId);
    },
    onSuccess: () => refreshAfterBreeding(qc),
    // Kept for a player who comes back late (useBookingToTell), but not until "due in 7 days"
    // is plainly wrong.
    gcTime: dayMs,
    // Not `refreshOnConflict`: like a completed breeding, a refused one must not put this
    // horse's own (404) read back to pending and flash the page to its skeleton
    // (Equoria-gt5pt).
    onError: (error, { sireId }) => {
      if (!isConflictError(error)) return;
      dropReadsUnderWay(qc, sireId);
      qc.invalidateQueries({ queryKey: ['horses'], predicate: (query) => !isNotHersRead(query) });
      qc.invalidateQueries({ queryKey: ['marketplace'] });
    },
  });
  /** The number of the press, and the promise of its answer. */
  return (vars: BreedToStallionVars) => {
    const press = nextPress();
    return { press, answer: mutateAsync({ ...vars, press }) };
  };
}

type Booking = Mutation<unknown, ApiError, PressedBooking>;

/** The last booking of this stallion. A sign-out forgets it, also while it runs. */
export function lastBooking(client: QueryClient, sireId: number) {
  const ofHim = client.getMutationCache().findAll({
    mutationKey: studKeys.breed(),
    predicate: ({ state }) => (state.variables as PressedBooking | undefined)?.sireId === sireId,
  });
  // The cache does not say what kind of change each one is; the key above does.
  return ofHim[ofHim.length - 1] as unknown as Booking | undefined;
}

/** The number of the press that sent this booking. */
const pressOf = (booking: Booking | undefined) => booking?.state.variables?.press;

/** The press of the last booking of this stallion; undefined once a sign-out forgot it. */
export const lastBookingPress = (client: QueryClient, sireId: number) =>
  pressOf(lastBooking(client, sireId));

/**
 * The last booking of this stallion, running or answered (Equoria-aqxv4.7). It is read from the
 * mutation cache, which outlives the part that sent it: his Breed button can go, or another
 * horse come into the ring, before the answer does.
 */
export function useLastBooking(sireId: number) {
  const client = useQueryClient();
  useMutationCacheNow((cache) => {
    const last = lastBooking(cache, sireId);
    return last ? `${pressOf(last)} ${last.state.status}` : '';
  });
  return lastBooking(client, sireId);
}

/** The presses whose answer a part of a page has taken, and whether it has drawn it. */
const taken = new Map<number, 'toDraw' | 'drawn'>();

/**
 * The answers that no Breed part has told and none is there to tell: every stallion's but the
 * one in the ring. Taken by the page (useLeftBooking), which draws them at once.
 */
export function takeLeftBookings(client: QueryClient, inRing: number | undefined) {
  const bookings = client
    .getMutationCache()
    .findAll({ mutationKey: studKeys.breed() }) as unknown as Booking[];
  return bookings.flatMap(({ state: { status, variables, error } }) => {
    if (!variables || status === 'pending' || variables.sireId === inRing) return [];
    if (taken.has(variables.press)) return [];
    taken.set(variables.press, 'drawn');
    return [{ sent: variables, error }];
  });
}

/** Whether a change in the mutation cache is a booking. */
export const isBooking = ({ options }: { options: { mutationKey?: readonly unknown[] } }) =>
  options.mutationKey?.join() === studKeys.breed().join();

/**
 * The booking that this part of a page has to tell. While it runs every part shows it. Its
 * answer is told by one part only, the first to take it, and by nobody after that part has
 * turned to another stallion, gone, or been told to `forget`.
 *
 * It is taken in an effect: React may draw a part and throw it away. Until then `isTakingYes`
 * says that there is a yes and it is not yet known whose it is; that is never painted.
 */
export function useBookingToTell(sireId: number) {
  const last = useLastBooking(sireId);
  const status = last?.state.status;
  const answered = status === 'pending' ? undefined : pressOf(last);
  const [mine, setMine] = useState<{ answered: number; isToldHere: boolean }>();
  useLayoutEffect(() => {
    if (answered === undefined) return;
    const isToldHere = !taken.has(answered);
    if (isToldHere) taken.set(answered, 'toDraw');
    setMine({ answered, isToldHere });
    return () => {
      setMine(undefined);
      // Taken by a part that was gone before it could draw it (React runs effects twice in
      // development): it is still to be told.
      if (isToldHere && taken.get(answered) === 'toDraw') taken.delete(answered);
    };
  }, [answered]);

  const isTaking = answered !== undefined && mine?.answered !== answered;
  const isToldHere = !isTaking && mine?.isToldHere === true;
  useLayoutEffect(() => {
    if (answered !== undefined && isToldHere) taken.set(answered, 'drawn');
  }, [answered, isToldHere]);

  return {
    booking: answered !== undefined && !isToldHere ? undefined : last,
    /** The press whose answer this part tells. */
    told: isToldHere ? answered : undefined,
    isTakingYes: isTaking && status === 'success',
    forget: () => setMine((was) => was && { ...was, isToldHere: false }),
  };
}

type StudReply = 'approve' | 'reject' | 'cancel';

/**
 * Accept or reject a request (stallion owner), or withdraw one (mare owner).
 *
 * One press, one answer (Equoria-4ixyu.4): the server refuses a second answer, and that refusal
 * would cover the first one's success. Both are read from the mutation cache, which a part drawn
 * again also sees: ask `isRunning()` before sending, and show `running` as busy.
 */
export function useAnswerStudRequest(requestId: number) {
  const qc = useQueryClient();
  const mutationKey = studKeys.answer(requestId);
  const running = useMutationCacheNow((client) => {
    const sent = client.getMutationCache().find({ mutationKey, status: 'pending' });
    return (sent?.state.variables as StudReply | undefined) ?? '';
  });
  const mutation = useMutation<unknown, ApiError, StudReply>({
    mutationKey,
    mutationFn: (reply) => studsApi.answerRequest(requestId, reply),
    onSuccess: () => refreshAfterBreeding(qc),
    // A 409 means the request already ended (answered, withdrawn, or declined
    // because it could not go ahead): fetch its true state (Equoria-e7tgc.10).
    onError: (error) =>
      refreshOnConflict(qc, error, [studKeys.allRequests, ['horses'], ['profile']]),
  });
  return { ...mutation, running, isRunning: () => qc.isMutating({ mutationKey }) > 0 };
}

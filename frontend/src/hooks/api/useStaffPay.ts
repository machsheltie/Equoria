/**
 * Pay Groom / Pay Rider hooks (Equoria-hc96y).
 *
 * Payday is a player action (owner rulings 2026-10-28; q268): one click pays one groom
 * or rider for this week. The POST answers with the refreshed pay state, which is
 * written straight into the cache so the Staff page updates in place — no receipt, no
 * confirm step. The balance in the header follows from the same answer.
 *
 * A press sends the amount its button shows (Equoria-6ylxn.2). When that is no longer right
 * nothing is paid, and the refusal's amount goes on the button at once. The re-read that
 * follows is never awaited, so one that hangs cannot keep a button disabled.
 */

import {
  useMutation,
  useQuery,
  useQueryClient,
  type MutationKey,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-client';
import {
  staffPayApi,
  type GroomPayPress,
  type GroomPayStatus,
  type RiderPayPress,
  type RiderPayStatus,
  type StaffPayLine,
} from '@/lib/api/staffPay';
import { groomKeys } from './useGrooms';
import { currentPriceOf } from './useMarketplace';
import { useMutationCacheNow } from './useMutatingNow';
import { riderKeys } from './useRiders';

export const staffPayKeys = {
  grooms: () => [...groomKeys.all, 'pay'] as const,
  riders: () => [...riderKeys.all, 'pay'] as const,
  /** The presses. The two above are the reads. */
  payGroom: () => [...groomKeys.all, 'payPress'] as const,
  payRider: () => [...riderKeys.all, 'payPress'] as const,
};

/**
 * Whose pay is on its way, read from the mutation cache (Equoria-4ixyu.9): a mutation observer
 * follows its latest press only, and is new on a page opened again.
 */
function useBeingPaid<Press>(mutationKey: MutationKey, idOf: (press: Press) => number) {
  const queryClient = useQueryClient();
  const idsIn = (client: QueryClient) =>
    client
      .getMutationCache()
      .findAll({ mutationKey, status: 'pending' })
      .map((mutation) => String(idOf(mutation.state.variables as Press)));
  const shown = useMutationCacheNow((client) => idsIn(client).join(' ')).split(' ');
  return {
    /** For the look of a button, as of this render. */
    looksBusy: (id: number) => shown.includes(String(id)),
    /** For a press, as of now: a second one can come before the redraw. */
    isBusy: (id: number) => idsIn(queryClient).includes(String(id)),
  };
}

export const useGroomsBeingPaid = () =>
  useBeingPaid<GroomPayPress>(staffPayKeys.payGroom(), (press) => press.groomId);

export const useRidersBeingPaid = () =>
  useBeingPaid<RiderPayPress>(staffPayKeys.payRider(), (press) => press.riderId);

function setProfileMoney(queryClient: QueryClient, money: number) {
  queryClient.setQueryData(['profile'], (old: { user: Record<string, unknown> } | undefined) => {
    if (!old?.user) return old;
    return { ...old, user: { ...old.user, money } };
  });
}

/**
 * A read still under way was asked before this pay: ask again in its place, so its late answer
 * cannot put the unpaid state back.
 */
function replaceReadUnderWay(queryClient: QueryClient, queryKey: QueryKey) {
  if (queryClient.isFetching({ queryKey, exact: true }) > 0) {
    void queryClient.invalidateQueries({ queryKey, exact: true });
  }
}

/** The line with the amount a refused press named, which is all it is known to cost now. */
const withAmount = <L extends StaffPayLine>(line: L, amountDue: number): L => ({
  ...line,
  amountDue,
  amountOnly: true,
});

export function useGroomPay(enabled = true) {
  return useQuery<GroomPayStatus, ApiError>({
    queryKey: staffPayKeys.grooms(),
    queryFn: staffPayApi.getGroomPay,
    enabled,
    networkMode: 'always',
  });
}

export function useRiderPay(enabled = true) {
  return useQuery<RiderPayStatus, ApiError>({
    queryKey: staffPayKeys.riders(),
    queryFn: staffPayApi.getRiderPay,
    enabled,
    networkMode: 'always',
  });
}

export function usePayGroom() {
  const queryClient = useQueryClient();
  return useMutation<GroomPayStatus, ApiError, GroomPayPress>({
    mutationKey: staffPayKeys.payGroom(),
    mutationFn: (press) => staffPayApi.payGroom(press),
    onSuccess: (status) => {
      queryClient.setQueryData(staffPayKeys.grooms(), status);
      replaceReadUnderWay(queryClient, staffPayKeys.grooms());
      setProfileMoney(queryClient, status.money);
      void queryClient.invalidateQueries({ queryKey: groomKeys.salaries() });
      void queryClient.invalidateQueries({ queryKey: staffPayKeys.riders() });
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
    onError: (error, { groomId }) => {
      const currentPrice = currentPriceOf(error);
      if (currentPrice !== undefined) {
        queryClient.setQueryData<GroomPayStatus>(
          staffPayKeys.grooms(),
          (status) =>
            status && {
              ...status,
              grooms: status.grooms.map((line) =>
                line.groomId === groomId ? withAmount(line, currentPrice) : line
              ),
            }
        );
        // The amount follows the stars, which the row shows too.
        void queryClient.invalidateQueries({ queryKey: [...groomKeys.all, 'user'] });
      }
      // Already paid elsewhere, or the balance or amount moved: show the real state again.
      void queryClient.invalidateQueries({ queryKey: staffPayKeys.grooms() });
    },
  });
}

export function usePayRider() {
  const queryClient = useQueryClient();
  return useMutation<RiderPayStatus, ApiError, RiderPayPress>({
    mutationKey: staffPayKeys.payRider(),
    mutationFn: (press) => staffPayApi.payRider(press),
    onSuccess: (status) => {
      queryClient.setQueryData(staffPayKeys.riders(), status);
      replaceReadUnderWay(queryClient, staffPayKeys.riders());
      setProfileMoney(queryClient, status.money);
      void queryClient.invalidateQueries({ queryKey: [...riderKeys.all, 'user'] });
      void queryClient.invalidateQueries({ queryKey: staffPayKeys.grooms() });
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
    onError: (error, { riderId }) => {
      const currentPrice = currentPriceOf(error);
      if (currentPrice !== undefined) {
        queryClient.setQueryData<RiderPayStatus>(
          staffPayKeys.riders(),
          (status) =>
            status && {
              ...status,
              riders: status.riders.map((line) =>
                line.riderId === riderId ? withAmount(line, currentPrice) : line
              ),
            }
        );
        void queryClient.invalidateQueries({ queryKey: [...riderKeys.all, 'user'] });
      }
      void queryClient.invalidateQueries({ queryKey: staffPayKeys.riders() });
    },
  });
}

import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { currentPriceOf } from './saleNews';

/**
 * A paid staff-list refresh refused because the fee is no longer the one shown
 * (Equoria-6ylxn.4): put the fee named on the button at once, then read the list again
 * without holding the next press.
 */
export function showChangedRefreshFee(
  queryClient: QueryClient,
  marketplaceKey: QueryKey,
  error: unknown
) {
  const refreshCost = currentPriceOf(error);
  if (refreshCost === undefined) return;
  queryClient.setQueryData<{ refreshCost?: number; canRefreshFree?: boolean }>(
    marketplaceKey,
    (list) => list && { ...list, refreshCost, canRefreshFree: false }
  );
  void queryClient.invalidateQueries({ queryKey: marketplaceKey, exact: true });
}

/**
 * One press of Buy at a shop whose repeat says so (`repeated`): the Horse Trader, the Tack Shop
 * and the Feed Shop (Equoria-vnu9z). The press carries the key kept for this player and this
 * order (pressKey.ts), so pressing again after a lost answer is not charged again.
 *
 * Only the shop's answer to that order ends the key: a purchase made now at once, "already
 * bought" when the open page has that answer to show, so that the next press buys. Errors, other
 * purchases, the balance, leaving the page, a reload and sign-out never end it.
 *
 * `data` belongs to the latest purchase of this page and is gone when the page closes: an
 * "already bought" nobody could see keeps the key, and the next press says it again.
 */

import { useEffect } from 'react';
import { useMutation, type UseMutationOptions } from '@tanstack/react-query';
import type { ApiError } from '@/lib/http/types';
import { playerOnPage } from '@/lib/keptPage';
import { pressKeyFor, settlePressKey } from '@/lib/utils/pressKey';

interface ShopPurchase<Answer, Order> {
  mutationKey: readonly unknown[];
  /** What the order buys, for example `tack-purchase:saddle-a`. Keep it stable. */
  pressOf: (_order: Order) => string;
  send: (_order: Order, _requestKey: string) => Promise<Answer>;
  onSuccess: UseMutationOptions<Answer, ApiError, Order>['onSuccess'];
}

export function useShopPurchase<Answer extends { repeated?: boolean }, Order>({
  mutationKey,
  pressOf,
  send,
  onSuccess,
}: ShopPurchase<Answer, Order>) {
  const mutation = useMutation<Answer, ApiError, Order>({
    mutationKey,
    mutationFn: async (order) => {
      const press = pressOf(order);
      const player = playerOnPage();
      const answer = await send(order, pressKeyFor(press, player));
      if (!answer.repeated) settlePressKey(press, player);
      return answer;
    },
    onSuccess,
  });
  const { data, variables } = mutation;

  // The page has "already bought" to show: only now may the next press buy.
  useEffect(() => {
    if (data?.repeated && variables !== undefined) {
      settlePressKey(pressOf(variables), playerOnPage());
    }
  }, [data, variables, pressOf]);

  return mutation;
}

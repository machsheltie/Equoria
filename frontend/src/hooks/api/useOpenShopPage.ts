/**
 * Says that a shop page is open (Equoria-vnu9z). While it is, a purchase it shows as failed is
 * the same press when its button is pressed again; leaving the page ends that (sendPurchase in
 * lib/utils/sendPress.ts).
 */

import { useEffect } from 'react';
import { openShopPage } from '@/lib/utils/sendPress';

export function useOpenShopPage(): void {
  useEffect(openShopPage, []);
}

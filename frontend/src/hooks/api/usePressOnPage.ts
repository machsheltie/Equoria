/**
 * Ties an open shop page to the purchase it stands at (Equoria-vnu9z): the last one pressed
 * there, while it runs and while its failure is shown. Both end with the next press of another
 * button, or when the player leaves the page. Until then the same button is the same press
 * (sendPurchase in lib/utils/sendPress.ts).
 */

import { useEffect } from 'react';
import { keepPressOnPage } from '@/lib/utils/sendPress';

export function usePressOnPage(press: string | undefined): void {
  useEffect(() => (press === undefined ? undefined : keepPressOnPage(press)), [press]);
}

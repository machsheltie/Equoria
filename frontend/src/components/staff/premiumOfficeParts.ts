/** What the Owner's two Premium areas share in the Steward's Office (Equoria-hoawb.3). */

import { useEffect } from 'react';
import { isCheckinRequired } from '@/hooks/api/useStaff';

/** A button that names its amount breaks onto two lines before it leaves a narrow screen. */
export const wraps = 'h-auto min-h-11 whitespace-normal text-balance';

/** Send the page back to check-in when any of these errors says this browser's check-in lapsed. */
export function useCheckinWatch(errors: unknown[], onCheckinRequired: () => void) {
  const lapsed = errors.some(isCheckinRequired);
  useEffect(() => {
    if (lapsed) onCheckinRequired();
  }, [lapsed, onCheckinRequired]);
}

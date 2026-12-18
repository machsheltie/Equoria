/**
 * CelestialThemeProvider (Story 22-2, patched 22-4; switch removed Equoria-0rns5)
 *
 * Applies the `body.celestial` class which scopes Celestial Night design tokens.
 * Celestial Night is the one binding look (owner ruling). The old ?theme=default
 * and ?theme=celestial URL switches and the 'equoria-theme' localStorage preference
 * were removed: no URL or stored value changes the look any more.
 *
 * There is no welcome announcement. The pre-Epic-22 "new look" toast was removed
 * with the toast layer (owner ruling q173: the page itself changes, no pop-ups);
 * the new look is its own announcement.
 *
 * Implementation note: The body class is applied via useLayoutEffect (not useEffect)
 * so it fires synchronously before the first paint. This prevents a flash of unstyled
 * content (FOUC) where glass panels briefly render without their frosted-glass blur.
 */

import { useLayoutEffect } from 'react';

export function CelestialThemeProvider() {
  // Apply body.celestial synchronously before first paint — prevents FOUC.
  useLayoutEffect(() => {
    document.body.classList.add('celestial');
  }, []);

  return null;
}

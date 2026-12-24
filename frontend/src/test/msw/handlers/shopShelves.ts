import { http, HttpResponse } from 'msw';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/**
 * The players' shelves in the World shops (Equoria-8o83w.3). By default nobody has listed
 * anything and the player has nothing to sell. A test with goods overrides it.
 */
export const shopShelvesHandlers = [
  http.get(`${base}/api/v1/shop-shelves/tack-shop`, () =>
    HttpResponse.json({ success: true, data: { shelves: [], sellable: [] } })
  ),
];

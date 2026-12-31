import { http, HttpResponse } from 'msw';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/** The player's own Premium (Equoria-hoawb.3). By default the player has none. */
export const premiumHandlers = [
  http.get(`${base}/api/v1/premium`, () =>
    HttpResponse.json({ success: true, message: 'Premium retrieved', data: { premium: null } })
  ),
];

import { http, HttpResponse } from 'msw';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/**
 * Bridleway Clothiers handlers (Equoria-e31ko.4). By default nothing is on sale, as the
 * server answers until show-piece art is released. A test for an open shop overrides it.
 */
export const clothiersHandlers = [
  http.get(`${base}/api/v1/bridleway-clothiers/storefront`, () =>
    HttpResponse.json({
      success: true,
      message: 'Bridleway Clothiers',
      data: { price: 500, pieces: [] },
    })
  ),
];

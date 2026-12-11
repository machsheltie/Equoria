import { http, HttpResponse } from 'msw';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/**
 * Crest handlers (Equoria-e31ko.2). By default the crest workshop is closed, as the
 * server answers until the art is released. A test for a ready catalog overrides it.
 */
export const crestHandlers = [
  http.get(`${base}/api/v1/crest/catalog`, () =>
    HttpResponse.json({
      success: true,
      message: 'Crest catalog',
      data: { assetRevision: 'test', ready: false },
    })
  ),
];

import { http, HttpResponse } from 'msw';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/**
 * Avatar handlers (Equoria-e31ko.1). By default the dressing room is closed, as the
 * server answers until the art is released. A test for a ready catalog overrides it.
 */
export const avatarHandlers = [
  http.get(`${base}/api/v1/avatar/catalog`, () =>
    HttpResponse.json({
      success: true,
      message: 'Avatar catalog',
      data: { assetRevision: 'test', ready: false },
    })
  ),
];

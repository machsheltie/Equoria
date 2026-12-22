import { http, HttpResponse } from 'msw';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/**
 * Seasonal Events "Coming up" (Equoria-y82j8). By default nothing is coming up, as the server
 * answers in a month with no published theme, Parades or tasks. A test overrides it.
 */
export const seasonalComingUpHandlers = [
  http.get(`${base}/api/v1/seasonal-coming-up`, () =>
    HttpResponse.json({
      success: true,
      message: 'Coming up retrieved',
      data: {
        today: '2026-12-16',
        themeName: null,
        themeEndsOn: null,
        showDays: [],
        weekEndsOn: null,
      },
    })
  ),
];

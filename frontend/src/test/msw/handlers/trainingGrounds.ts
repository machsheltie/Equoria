/**
 * Training Grounds reads (Equoria-dcpyc.10 server, dcpyc.11 parts):
 *   GET /api/v1/training-grounds           an empty stable
 *   GET /api/v1/training-grounds/:horseId  404 until a test says otherwise
 */

import { http, HttpResponse } from 'msw';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

export const trainingGroundsHandlers = [
  http.get(`${base}/api/v1/training-grounds`, () =>
    HttpResponse.json({
      success: true,
      data: {
        counts: { ready: 0, trained: 0, noTrainer: 0, ineligible: 0 },
        total: 0,
        page: 1,
        totalPages: 0,
        horses: [],
      },
    })
  ),
  http.get(`${base}/api/v1/training-grounds/:horseId`, () =>
    HttpResponse.json({ success: false, message: 'Horse not found' }, { status: 404 })
  ),
];

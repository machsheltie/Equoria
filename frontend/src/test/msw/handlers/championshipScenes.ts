import { http, HttpResponse } from 'msw';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/** No first Championship win is waiting (Equoria-km1aw). A test overrides it. */
export const championshipSceneHandlers = [
  http.get(`${base}/api/v1/championship-scenes`, () =>
    HttpResponse.json({ success: true, data: { scenes: [] } })
  ),
];

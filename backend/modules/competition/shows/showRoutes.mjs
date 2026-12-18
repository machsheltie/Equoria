/**
 * Show Routes (Epic BACKEND-A)
 *
 * BA-2: POST /api/v1/shows/create     — create a player-run show
 * 3s28k: POST /api/v1/shows/club    — a club officer creates a club show or Parade
 * BA-3: GET  /api/v1/shows            — browse shows (paginated)
 * BA-3: POST /api/v1/shows/:id/enter  — RETIRED (owner ruling Q-DESK-511 A,
 *       Equoria-xfzxz); the game enters shows through POST /api/v1/competition/enter.
 * BA-4: POST /api/v1/shows/execute    — RETIRED (q158, Equoria-s6cd0); the nightly
 *       show job runs due shows, and the Owner re-runs one that did not run from
 *       the Steward's Office (Diagnose, Test Run, Run Show).
 *
 * Auth (authenticateToken + csrfProtection) is applied at authRouter level in
 * app.mjs for every route here.
 */

import express from 'express';
import { createShow, getShows, getHostingStatus } from './showController.mjs';
import { createClubShowRoute } from './clubShowController.mjs';

const router = express.Router();

// Static routes before :id parameterised routes
router.post('/create', createShow);
// A club's president or officer creates a club show or Parade (Equoria-3s28k). Create only:
// no edit and no cancel route exists for a created show (Q-DESK-801).
router.post('/club', createClubShowRoute);

// POST /execute (any admin's run of every due show, Equoria-619ik) was retired:
// owner ruling 2026-10-28 q158 lets only the Owner re-run a show, only one that
// did not run, and only after a verified fix, through the Steward's Office
// quarantine flow (Diagnose, then Test Run, then Run Show). The nightly show job
// calls executeClosedShows in-process and is unaffected (Equoria-s6cd0).

router.get('/hosting', getHostingStatus);
router.get('/', getShows);
// POST /:id/enter (a second door into the same entry transaction as
// POST /competition/enter, which the game uses) was removed: owner ruling
// Q-DESK-511 A (2026-12-07, Equoria-xfzxz). It answers the app's 404.

export default router;

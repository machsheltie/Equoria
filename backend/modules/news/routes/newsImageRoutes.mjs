/**
 * News pictures (owner ruling q429, 2026-12-01): GET /api/v1/news/images/:fileName.
 *
 * Mounted on the publicRouter (no login): an <img> tag cannot send the
 * player's bearer token, the pictures are public News art, and each file is
 * named by the sha256 of its bytes. The Railway bucket they live in is
 * private, so Equoria reads the object and sends it back. The app-wide /api/
 * limiter and the polluted-query guard apply as for every route; the file
 * name is checked against the checksum pattern before storage is contacted.
 *
 * This route also has its own per-visitor limit, well below the app-wide
 * 10,000 per 15 minutes, because every miss is a bucket read of up to 5 MB.
 * The News page shows at most a handful of tiles and browsers keep each
 * picture for a year (Cache-Control immutable), so a player needs a few
 * requests per visit; 300 per 15 minutes covers dozens of cold page loads
 * from one address (a shared home connection included) and still stops one
 * visitor pulling pictures thousands of times. Test runs keep the real cap
 * (useEnvOverride: false), like the app-wide limiter.
 */

import express from 'express';
import { createRateLimiter } from '../../../middleware/rateLimiting/rateLimiterFactory.mjs';
import { getRedisRateLimiterDependencies } from '../../../middleware/rateLimiting/redisLifecycle.mjs';
import { serveImage } from '../controllers/newsController.mjs';

const newsImageRateLimiter = createRateLimiter(
  {
    windowMs: 15 * 60 * 1000,
    max: 300,
    message: 'Too many requests for News pictures. Please wait a few minutes.',
    keyPrefix: 'rl:newsImages',
    useEnvOverride: false,
  },
  getRedisRateLimiterDependencies(),
);

const router = express.Router();

router.get('/:fileName', newsImageRateLimiter, serveImage);

export default router;

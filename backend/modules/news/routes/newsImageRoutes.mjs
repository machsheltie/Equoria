/**
 * News pictures (owner ruling q429, 2026-12-01): GET /api/v1/news/images/:fileName.
 *
 * Mounted on the publicRouter (no login): an <img> tag cannot send the
 * player's bearer token, the pictures are public News art, and each file is
 * named by the sha256 of its bytes. The Railway bucket they live in is
 * private, so Equoria reads the object and streams it back. The app-wide
 * /api/ rate limiter and the polluted-query guard apply as for every route;
 * the file name is checked against the checksum pattern before storage is
 * contacted.
 */

import express from 'express';
import { serveImage } from '../controllers/newsController.mjs';

const router = express.Router();

router.get('/:fileName', serveImage);

export default router;

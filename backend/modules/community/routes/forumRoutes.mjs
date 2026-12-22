/**
 * Forum Routes (19B-1)
 * All forum endpoints under /api/forum.
 *
 *   GET    /threads              → list threads (paginated, section-filtered)
 *   GET    /threads/:id          → thread detail with posts
 *   POST   /threads              → create thread + first post
 *   POST   /threads/:id/posts    → reply
 *   POST   /threads/:id/view     → increment view count
 *   PATCH  /threads/:id/pin      → toggle pin (admin only)
 *   POST   /posts/:postId/report → report someone else's post (q382)
 */

import express from 'express';
import { body, query, validationResult } from 'express-validator';
import logger from '../../../utils/logger.mjs';
import { requireRole, requireStaffCheckin } from '../../../middleware/auth.mjs';
import {
  getThreads,
  getThread,
  createThread,
  createPost,
  incrementView,
  pinThread,
} from '../controllers/forumController.mjs';
import { reportPost } from '../controllers/forumReportController.mjs';

const router = express.Router();

const handleValidation = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    logger.warn(`[forumRoutes] Validation errors: ${JSON.stringify(errors.array())}`);
    return res
      .status(400)
      .json({ success: false, message: 'Validation failed', errors: errors.array() });
  }
  next();
};

const validSections = ['general', 'art', 'sales', 'services', 'clubs', 'venting'];

router.get(
  '/threads',
  [
    query('section').optional().isIn(validSections).withMessage('Invalid section'),
    query('page').optional().isInt({ min: 1 }).withMessage('page must be a positive integer'),
    handleValidation,
  ],
  getThreads,
);

router.get('/threads/:id', getThread);

router.post(
  '/threads',
  [
    body('section')
      .isIn(validSections)
      .withMessage(`section must be one of: ${validSections.join(', ')}`),
    body('title')
      .trim()
      .notEmpty()
      .withMessage('title is required')
      .isLength({ max: 200 })
      .withMessage('title max 200 chars'),
    body('content')
      .trim()
      .notEmpty()
      .withMessage('content is required')
      .isLength({ max: 10000 })
      .withMessage('content max 10000 chars'),
    body('tags').optional().isArray().withMessage('tags must be an array'),
    handleValidation,
  ],
  createThread,
);

router.post(
  '/threads/:id/posts',
  [
    body('content')
      .trim()
      .notEmpty()
      .withMessage('content is required')
      .isLength({ max: 10000 })
      .withMessage('content max 10000 chars'),
    handleValidation,
  ],
  createPost,
);

router.post('/threads/:id/view', incrementView);

// Equoria-puj1e.3 (owner ruling q382): a player reports someone else's post to the
// moderators. The controller checks the reason, the note and the post itself.
router.post('/posts/:postId/report', reportPost);

// Admin-only pin toggle.
router.patch('/threads/:id/pin', requireRole('admin'), requireStaffCheckin('admin'), pinThread);

export default router;

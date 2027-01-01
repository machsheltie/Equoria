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
import { body, query } from 'express-validator';
import { requireRole, requireStaffCheckin } from '../../../middleware/auth.mjs';
import { postMaxLength, postTitleMaxLength } from '../../../constants/communityTextLimits.mjs';
import { maxPostgresInt } from '../../../constants/postgresInt.mjs';
import {
  getThreads,
  getThread,
  createThread,
  createPost,
  incrementView,
  pinThread,
} from '../controllers/forumController.mjs';
import { reportPost } from '../controllers/forumReportController.mjs';
import { checkRequiredText, checkTags, refuseInvalid } from '../validators/playerText.mjs';

const router = express.Router();

const handleValidation = refuseInvalid('forumRoutes', undefined, 'textTooLong');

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
      .custom(section => validSections.includes(section))
      .withMessage(`section must be one of: ${validSections.join(', ')}`),
    checkRequiredText(body('title'), 'title', postTitleMaxLength),
    checkRequiredText(body('content'), 'content', postMaxLength),
    checkTags(body('tags').optional(), 5, 30),
    // Equoria-m2jpv.1: a custom check sees the value itself; isInt would look inside a list.
    body('horseId')
      .optional()
      .custom(id => Number.isInteger(id) && id >= 1 && id <= maxPostgresInt)
      .withMessage('horseId must be one whole number'),
    handleValidation,
  ],
  createThread,
);

router.post(
  '/threads/:id/posts',
  [checkRequiredText(body('content'), 'content', postMaxLength), handleValidation],
  createPost,
);

router.post('/threads/:id/view', incrementView);

// Equoria-puj1e.3 (owner ruling q382): a player reports someone else's post to the
// moderators. The controller checks the reason, the note and the post itself.
router.post('/posts/:postId/report', reportPost);

// Admin-only pin toggle.
router.patch('/threads/:id/pin', requireRole('admin'), requireStaffCheckin('admin'), pinThread);

export default router;

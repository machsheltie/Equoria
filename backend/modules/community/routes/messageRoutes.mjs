/**
 * Message Routes (19B-2)
 * All direct message endpoints under /api/messages.
 *
 *   GET   /inbox                → inbox for authenticated user
 *   GET   /sent                 → sent messages for authenticated user
 *   GET   /unread-count         → count of unread messages
 *   GET   /conversations-count  → count of distinct correspondents
 *   GET   /:id                  → single message detail (auto-marks as read)
 *   POST  /               → compose + send a message
 *   PATCH /:id/read       → explicitly mark message as read
 *   POST  /:id/report     → report a received message to the moderators (Equoria-10fyr)
 */

import express from 'express';
import { body, validationResult } from 'express-validator';
import logger from '../../../utils/logger.mjs';
import {
  getInbox,
  getSent,
  getUnreadCount,
  getConversationsCount,
  getMessage,
  sendMessage,
  markRead,
} from '../controllers/messageController.mjs';
import { reportMessage } from '../controllers/forumReportController.mjs';
// Equoria-jk9oj.2: declare auth at the router that OWNS these mutations rather
// than inferring it from the authRouter mount comment. Idempotent with the
// mount-level authenticateToken; the guard travels with the file if re-mounted.
import { authenticateToken } from '../../../middleware/auth.mjs';

const router = express.Router();
router.use(authenticateToken);

const handleValidation = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    logger.warn(`[messageRoutes] Validation errors: ${JSON.stringify(errors.array())}`);
    return res
      .status(400)
      .json({ success: false, message: 'Validation failed', errors: errors.array() });
  }
  next();
};

router.get('/inbox', getInbox);
router.get('/sent', getSent);
router.get('/unread-count', getUnreadCount);
// Specific route registered BEFORE the /:id catch-all (CONTRIBUTING.md §2).
router.get('/conversations-count', getConversationsCount);
router.get('/:id', getMessage);

router.post(
  '/',
  [
    body('recipientId').notEmpty().withMessage('recipientId is required'),
    body('subject').trim().notEmpty().withMessage('subject is required').isLength({ max: 200 }),
    body('content')
      .trim()
      .notEmpty()
      .withMessage('content is required')
      .isLength({ max: 10000 })
      .withMessage('content max 10000 chars'),
    body('tag').optional().isString(),
    handleValidation,
  ],
  sendMessage,
);

router.patch('/:id/read', markRead);

// Equoria-10fyr (owner ruling BF-09B-10): the q382 report reasons and steward queue,
// for a message the player received. The controller checks the reason, the note and
// the message itself.
router.post('/:id/report', reportMessage);

export default router;

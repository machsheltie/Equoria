/**
 * A player reports someone else's forum post (Equoria-puj1e.3, owner ruling q382).
 *
 * POST /api/v1/forum/posts/:postId/report { reason, note? }
 *
 * The reasons are a short list: rude or bullying, spam or selling, personal
 * information, or other with a note. The report goes to the moderators in the
 * Steward's Office. A player has at most one open report per post: a second while
 * the first is open is refused (a partial unique index holds this under a race).
 * A player cannot report their own post, or a post they cannot see (a held post,
 * anything in a held thread, or a post the forum hides from them by a mute or
 * block, answers like a missing one).
 *
 * POST /api/v1/messages/:id/report { reason, note? } (Equoria-10fyr, BF-09B-10)
 *
 * The same reasons, the same queue and the same one-open-report rule, for a direct
 * message the player received. Only the message itself goes to the moderators,
 * never the rest of the conversation. A player cannot report a message they sent,
 * or one they cannot see (someone else's, or one withheld from them by a block).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { isSavableText } from '../../../constants/savableText.mjs';
import logger from '../../../utils/logger.mjs';
import { hiddenAuthorIdsFor } from '../services/playerBlocks.mjs';

export const forumReportReasons = Object.freeze([
  'rudeOrBullying',
  'spamOrSelling',
  'personalInformation',
  'other',
]);

export const maxReportNote = 500;

const refuse = (res, status, code, message) =>
  res.status(status).json({ success: false, code, message });

/** A positive integer id from a path segment, or null. */
function positiveIdFrom(raw) {
  if (typeof raw !== 'string' || !/^[1-9][0-9]{0,9}$/.test(raw)) {
    return null;
  }
  const id = Number(raw);
  return id <= 2_147_483_647 ? id : null;
}

class ReportRefusal extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const isUniqueViolation = error =>
  error?.code === 'P2002' ||
  (error?.code === 'P2010' && error?.meta?.code === '23505') ||
  /forum_reports_open_(postId|messageId)_reporterId_key/.test(String(error?.message ?? ''));

/**
 * The reason and note of a report, or a refusal already sent. `what` names the
 * thing reported in the player's words ('post' or 'message').
 * @returns {{ reason: string, note: string | null } | null} null when refused
 */
function readReportBody(req, res, what) {
  const { reason } = req.body ?? {};
  if (!forumReportReasons.includes(reason)) {
    refuse(res, 400, 'forumReportReason', `Choose why you are reporting this ${what}.`);
    return null;
  }
  const rawNote = req.body?.note;
  if (rawNote !== undefined && rawNote !== null && !isSavableText(rawNote)) {
    refuse(res, 400, 'forumReportNote', 'The note must be words.');
    return null;
  }
  const note = typeof rawNote === 'string' && rawNote.trim() !== '' ? rawNote.trim() : null;
  if (note !== null && note.length > maxReportNote) {
    refuse(res, 400, 'forumReportNote', `Keep the note to ${maxReportNote} characters.`);
    return null;
  }
  if (reason === 'other' && note === null) {
    refuse(res, 400, 'forumReportNote', 'Say a few words about what is wrong.');
    return null;
  }
  return { reason, note };
}

/** POST /api/v1/forum/posts/:postId/report */
export async function reportPost(req, res) {
  const postId = positiveIdFrom(req.params.postId);
  if (postId === null) {
    return refuse(res, 400, 'forumReportPost', 'That post could not be found.');
  }
  const body = readReportBody(req, res, 'post');
  if (body === null) {
    return undefined;
  }
  const { reason, note } = body;
  const reporterId = req.user.id;

  try {
    await prisma.$transaction(async tx => {
      const post = await tx.forumPost.findUnique({
        where: { id: postId },
        select: {
          authorId: true,
          status: true,
          thread: { select: { status: true, authorId: true } },
        },
      });
      // A post the reporter cannot see answers exactly like a missing one.
      if (!post || post.status !== 'published' || post.thread.status !== 'published') {
        throw new ReportRefusal(404, 'forumReportPost', 'That post could not be found.');
      }
      // Equoria-r3i5m: so does a post the forum hides from them, its writer or its
      // thread's writer muted or blocked by them, or blocking them (Equoria-sj8f3).
      // Stewards are never hidden from, and never have anything hidden (Q-DESK-493 A).
      const hiddenIds = await hiddenAuthorIdsFor(tx, req.user);
      if (hiddenIds.includes(post.authorId) || hiddenIds.includes(post.thread.authorId)) {
        throw new ReportRefusal(404, 'forumReportPost', 'That post could not be found.');
      }
      if (post.authorId === reporterId) {
        throw new ReportRefusal(400, 'forumReportOwnPost', 'You cannot report your own post.');
      }
      const open = await tx.forumReport.findFirst({
        where: { postId, reporterId, status: 'open' },
        select: { id: true },
      });
      if (open) {
        throw new ReportRefusal(
          409,
          'forumReportDuplicate',
          'You have already reported this post.',
        );
      }
      await tx.forumReport.create({ data: { postId, reporterId, reason, note } });
    });
    logger.info(`[forum] user ${reporterId} reported post ${postId}`);
    return res.status(201).json({ success: true, data: { postId, reportedByMe: true } });
  } catch (error) {
    if (error instanceof ReportRefusal) {
      return refuse(res, error.status, error.code, error.message);
    }
    if (isUniqueViolation(error)) {
      return refuse(res, 409, 'forumReportDuplicate', 'You have already reported this post.');
    }
    logger.error(`[forum] report on post ${postId} failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to send the report' });
  }
}

/** POST /api/v1/messages/:id/report */
export async function reportMessage(req, res) {
  const messageId = positiveIdFrom(req.params.id);
  if (messageId === null) {
    return refuse(res, 404, 'messageReportMessage', 'That message could not be found.');
  }
  const body = readReportBody(req, res, 'message');
  if (body === null) {
    return undefined;
  }
  const { reason, note } = body;
  const reporterId = req.user.id;

  try {
    await prisma.$transaction(async tx => {
      const message = await tx.directMessage.findUnique({
        where: { id: messageId },
        select: { senderId: true, recipientId: true, withheldFromRecipient: true },
      });
      if (message && message.senderId === reporterId) {
        throw new ReportRefusal(
          400,
          'messageReportOwnMessage',
          'You cannot report your own message.',
        );
      }
      // Someone else's message, or one a block withheld, answers like a missing one.
      if (!message || message.recipientId !== reporterId || message.withheldFromRecipient) {
        throw new ReportRefusal(404, 'messageReportMessage', 'That message could not be found.');
      }
      const open = await tx.forumReport.findFirst({
        where: { messageId, reporterId, status: 'open' },
        select: { id: true },
      });
      if (open) {
        throw new ReportRefusal(
          409,
          'forumReportDuplicate',
          'You have already reported this message.',
        );
      }
      await tx.forumReport.create({ data: { messageId, reporterId, reason, note } });
    });
    logger.info(`[messages] user ${reporterId} reported message ${messageId}`);
    return res.status(201).json({ success: true, data: { messageId, reportedByMe: true } });
  } catch (error) {
    if (error instanceof ReportRefusal) {
      return refuse(res, error.status, error.code, error.message);
    }
    if (isUniqueViolation(error)) {
      return refuse(res, 409, 'forumReportDuplicate', 'You have already reported this message.');
    }
    logger.error(`[messages] report on message ${messageId} failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to send the report' });
  }
}

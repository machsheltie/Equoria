/**
 * Message Controller (19B-2)
 * Handles DirectMessage inbox, sent, compose, and mark-read.
 *
 * Routes:
 *   GET  /api/messages/inbox                → inbox for authenticated user
 *   GET  /api/messages/sent                 → sent messages for authenticated user
 *   GET  /api/messages/unread-count         → count of unread messages
 *   GET  /api/messages/conversations-count  → count of distinct correspondents
 *   GET  /api/messages/:id           → single message (marks as read for recipient)
 *   POST /api/messages               → compose + send
 *   PATCH /api/messages/:id/read     → mark as read
 *   POST /api/messages/:id/report    → report a received message (forumReportController)
 *
 * Equoria-10fyr (owner ruling BF-09B-10) with Stacey's answers of 2026-12-07
 * (Equoria-sj8f3): a block stops messages both ways (Q-DESK-491 A+). A player cannot
 * write to someone they blocked, and a blocked player who writes to the blocker is
 * told "This player isn't taking your messages." (488 B); nothing is saved either
 * way. Messages from before the block stay on both sides. A message an earlier build
 * saved withheld during a block is never received (no inbox row, count, read or
 * nudge), even after an unblock (492 A); the withheld mark never leaves the server.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import {
  InvalidCursorError,
  findKeysetPage,
  readKeysetParams,
} from '../../../utils/paginationHelper.mjs';
// Equoria-lewrv (ADR-011): publish a low-latency 'message' SSE nudge to the
// recipient AFTER the DirectMessage row is persisted. Fire-and-forget — bus
// delivery must never affect the send (the DB row is the source of truth).
import { publishUserEvent } from '../../../services/eventBus.mjs';
import { runRetryableTransaction } from '../../../utils/retryableTransaction.mjs';
import { isStaffRole } from '../../staff/index.mjs';
import { sendHelpMessageTx } from '../services/helpGuardrails.mjs';
import { blockKindBetween } from '../services/playerBlocks.mjs';
import { startOfText } from '../rules/textStart.mjs';
import { positiveIdFrom } from '../validators/addressId.mjs';

const userSelect = { id: true, username: true };

/**
 * A message's two players for the single-message view: whether each is a steward
 * (never the role itself), so the page offers no mute or block where the server
 * would refuse it (Equoria-10fyr).
 */
const withStewardMarks = ({ sender, recipient, ...message }) => {
  const mark = ({ role, ...user }) => ({ ...user, isSteward: isStaffRole(role) });
  return { ...message, sender: mark(sender), recipient: mark(recipient) };
};

/** What a recipient can see: everything sent to them that a block did not withhold. */
const deliveredTo = userId => ({ recipientId: userId, withheldFromRecipient: false });

/** A message as a player sees it: the withheld mark stays on the server. */
const shown = ({ withheldFromRecipient: _withheld, ...message }) => message;

/**
 * A send refused by a block between two players (Equoria-sj8f3, Q-DESK-488 B and
 * 491 A+). The page shows the same words, keyed by the code.
 */
const blockRefusals = Object.freeze({
  senderBlocked: {
    code: 'messageRecipientBlocked',
    message: 'You have blocked this player. Unblock them to write to them.',
  },
  recipientBlocked: {
    code: 'messageBlockedByRecipient',
    message: "This player isn't taking your messages.",
  },
});

const pageSize = 50;
/** How much of a message its row in a box shows, in UTF-16 units. */
const previewLength = 120;

// Newest first, ties on the instant broken by id (Equoria-cmw85.20), so a message
// written while the player pages through the box is neither skipped nor repeated.
const messageSort = [
  { key: 'createdAt', dir: 'desc', type: 'date' },
  { key: 'id', dir: 'desc', type: 'int' },
];

/**
 * The messages of a box, each with only the start of its text as `content` (Equoria-55eo6): a
 * message may hold 20,000 characters and is read whole by itself (getMessage). The database cuts
 * first, one character past the preview, so that whole texts are not read for a list.
 */
async function withStartOfText(messages) {
  const ids = messages.map(({ id }) => id);
  const rows = await prisma.$queryRaw`
    SELECT id, left(content, ${previewLength + 1}::int) AS start
    FROM "DirectMessage" WHERE id = ANY(${ids}::int[])`;
  const starts = new Map(rows.map(({ id, start }) => [id, start]));
  return messages.map(message => {
    const start = starts.get(message.id) ?? '';
    const content = start.length > previewLength ? `${startOfText(start, previewLength)}…` : start;
    return { ...message, content };
  });
}

/**
 * One keyset page of a message box plus the box's total. `?cursor` continues a
 * list; `?page` still works without one. Replies with the shape the screen has
 * always read, plus `pageInfo`.
 */
async function respondWithMessageBox(req, res, { where, counterpart, label }) {
  try {
    const { limit, cursor, skip } = readKeysetParams(req.query, { def: pageSize, max: 100 });
    const [{ items, pageInfo }, total] = await Promise.all([
      findKeysetPage(args => prisma.directMessage.findMany(args), {
        where,
        sort: messageSort,
        limit,
        cursor,
        skip,
        extra: { omit: { content: true }, include: { [counterpart]: { select: userSelect } } },
      }),
      prisma.directMessage.count({ where }),
    ]);
    const messages = await withStartOfText(items.map(shown));
    const page = Math.max(1, parseInt(req.query.page ?? '1', 10) || 1);
    return res.json({
      success: true,
      data: { messages, total, page, pageInfo },
    });
  } catch (error) {
    if (error instanceof InvalidCursorError) {
      return res.status(400).json({ success: false, message: error.message });
    }
    logger.error(`[messageController.${label}] ${error.message}`);
    return res.status(500).json({
      success: false,
      message: `Failed to fetch ${label === 'getInbox' ? 'inbox' : 'sent messages'}`,
    });
  }
}

/** GET /api/messages/inbox?page=1 (or ?cursor=...) */
export function getInbox(req, res) {
  return respondWithMessageBox(req, res, {
    where: deliveredTo(req.user.id),
    counterpart: 'sender',
    label: 'getInbox',
  });
}

/** GET /api/messages/sent?page=1 (or ?cursor=...) */
export function getSent(req, res) {
  return respondWithMessageBox(req, res, {
    where: { senderId: req.user.id },
    counterpart: 'recipient',
    label: 'getSent',
  });
}

/** GET /api/messages/unread-count */
export async function getUnreadCount(req, res) {
  const userId = req.user.id;
  try {
    const count = await prisma.directMessage.count({
      where: { ...deliveredTo(userId), isRead: false },
    });
    return res.json({ success: true, data: { count } });
  } catch (error) {
    logger.error(`[messageController.getUnreadCount] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to fetch unread count' });
  }
}

/**
 * GET /api/messages/conversations-count
 *
 * Count of distinct correspondents — users the caller has exchanged at least
 * one DirectMessage with, in either direction (Equoria-r4cyk: backs the
 * community-hub "Conversations" stat with real data instead of a stub).
 * Deduplicates across directions: sending to AND receiving from the same
 * user is ONE conversation.
 */
export async function getConversationsCount(req, res) {
  const userId = req.user.id;
  try {
    const [inboundSenders, outboundRecipients] = await Promise.all([
      prisma.directMessage.findMany({
        where: deliveredTo(userId),
        distinct: ['senderId'],
        select: { senderId: true },
      }),
      prisma.directMessage.findMany({
        where: { senderId: userId },
        distinct: ['recipientId'],
        select: { recipientId: true },
      }),
    ]);
    const correspondents = new Set([
      ...inboundSenders.map(m => m.senderId),
      ...outboundRecipients.map(m => m.recipientId),
    ]);
    return res.json({ success: true, data: { count: correspondents.size } });
  } catch (error) {
    logger.error(`[messageController.getConversationsCount] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to fetch conversations count' });
  }
}

/** GET /api/messages/:id — marks as read for recipient */
export async function getMessage(req, res) {
  const id = positiveIdFrom(req.params.id);
  const userId = req.user.id;
  if (!id || id <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid message ID' });
  }

  try {
    // CWE-639 (Equoria-y0l4): scope by sender/recipient so cross-user access
    // is indistinguishable from not-found — same 404 + same body for both.
    const message = await prisma.directMessage.findFirst({
      where: {
        id,
        OR: [{ senderId: userId }, deliveredTo(userId)],
      },
      include: {
        sender: { select: { ...userSelect, role: true } },
        recipient: { select: { ...userSelect, role: true } },
      },
    });

    if (!message) {
      return res.status(404).json({ success: false, message: 'Message not found' });
    }

    // Auto-mark as read when recipient fetches
    if (message.recipientId === userId && !message.isRead) {
      await prisma.directMessage.update({ where: { id }, data: { isRead: true } });
      message.isRead = true;
    }

    // The recipient's own open report on it, so the message says it was reported.
    const reportedByMe =
      message.recipientId === userId &&
      (await prisma.forumReport.count({
        where: { messageId: id, reporterId: userId, status: 'open' },
      })) > 0;

    return res.json({
      success: true,
      data: { message: { ...withStewardMarks(shown(message)), reportedByMe } },
    });
  } catch (error) {
    logger.error(`[messageController.getMessage] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to fetch message' });
  }
}

/** POST /api/messages — compose + send */
export async function sendMessage(req, res) {
  const { recipientId, subject, content, tag } = req.body;
  const senderId = req.user.id;

  if (senderId === recipientId) {
    return res.status(400).json({
      success: false,
      message: 'Cannot send a message to yourself',
      code: 'messageToSelf',
    });
  }

  try {
    const recipientExists = await prisma.user.findUnique({ where: { id: recipientId } });
    if (!recipientExists) {
      return res.status(404).json({ success: false, message: 'Recipient not found' });
    }

    // Equoria-vc5x1: a player writing to a staff member is asking for help, and
    // the Need Help? guardrails apply however the message was composed.
    const sender = await prisma.user.findUnique({
      where: { id: senderId },
      select: { role: true },
    });
    // Blocks are between players: a message to or from staff always goes through.
    const betweenPlayers = !isStaffRole(recipientExists.role) && !isStaffRole(sender?.role);
    let message;
    if (isStaffRole(recipientExists.role) && !isStaffRole(sender?.role)) {
      const outcome = await runRetryableTransaction(prisma, tx =>
        sendHelpMessageTx(tx, {
          senderId,
          recipient: recipientExists,
          subject,
          content,
          now: new Date(),
        }),
      );
      if (outcome.refused) {
        const { status, code, message: refusalMessage, retryAfterSeconds } = outcome.refused;
        return res.status(status).json({
          success: false,
          message: refusalMessage,
          code,
          ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
        });
      }
      message = shown(outcome.message);
    } else {
      const outcome = await prisma.$transaction(async tx => {
        // The recipient's block wins when both blocked each other (Q-DESK-533 A, Codex
        // REVISE): unblocking would not let the sender through, so they are told the
        // recipient isn't taking their messages, never to unblock.
        if (betweenPlayers && (await blockKindBetween(tx, recipientId, senderId)) === 'block') {
          return { refused: blockRefusals.recipientBlocked };
        }
        if (betweenPlayers && (await blockKindBetween(tx, senderId, recipientId)) === 'block') {
          return { refused: blockRefusals.senderBlocked };
        }
        const created = await tx.directMessage.create({
          data: { senderId, recipientId, subject, content, tag },
          include: {
            sender: { select: userSelect },
            recipient: { select: userSelect },
          },
        });
        return { created };
      });
      if (outcome.refused) {
        return res.status(403).json({ success: false, ...outcome.refused });
      }
      message = shown(outcome.created);
    }

    logger.info(`[messageController.sendMessage] ${senderId} → ${recipientId}`);

    // Equoria-lewrv (ADR-011): real-time receipt to the recipient AFTER the
    // DB write succeeded. Emitted as type 'message' — per the SSE spec a
    // frame with `event: message` dispatches to the EventSource onmessage
    // catch-all (useEventStream.ts), which invalidates the messages
    // unread-count query live. publishUserEvent never throws, but guard
    // anyway so a future change cannot couple the send to bus delivery.
    try {
      publishUserEvent(recipientId, 'message', {
        messageId: message.id,
        senderId,
        subject: message.subject ?? null,
      });
    } catch (busError) {
      logger.error(`[messageController.sendMessage] event bus publish failed: ${busError.message}`);
    }

    return res.status(201).json({ success: true, data: { message } });
  } catch (error) {
    if (error?.status === 503) {
      return res.status(503).json({ success: false, message: error.message });
    }
    logger.error(`[messageController.sendMessage] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to send message' });
  }
}

/** PATCH /api/messages/:id/read */
export async function markRead(req, res) {
  const id = positiveIdFrom(req.params.id);
  const userId = req.user.id;
  if (!id || id <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid message ID' });
  }

  try {
    // CWE-639 (Equoria-a3kp): scope by recipient so non-recipient is
    // indistinguishable from not-found.
    const message = await prisma.directMessage.findFirst({
      where: { id, ...deliveredTo(userId) },
    });
    if (!message) {
      return res.status(404).json({ success: false, message: 'Message not found' });
    }

    await prisma.directMessage.update({ where: { id }, data: { isRead: true } });
    return res.json({ success: true });
  } catch (error) {
    logger.error(`[messageController.markRead] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to mark message as read' });
  }
}

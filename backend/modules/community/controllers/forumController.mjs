/**
 * Forum Controller (19B-1)
 * Handles CRUD for ForumThread and ForumPost.
 *
 * Routes:
 *   GET  /api/forum/threads           → list threads by section, pinned first
 *   GET  /api/forum/threads/:id       → thread detail with a page of its posts
 *   POST /api/forum/threads           → create thread (first post included)
 *   POST /api/forum/threads/:id/posts → reply to thread
 *   POST /api/forum/threads/:id/view  → increment viewCount
 *   PATCH /api/forum/threads/:id/pin  → toggle isPinned (admin)
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import {
  InvalidCursorError,
  findKeysetPage,
  readKeysetParams,
} from '../../../utils/paginationHelper.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
// Equoria-pwwuz (ADR-011): publish a low-latency 'forumReply' SSE nudge to the
// thread author when someone replies to their thread. Mirrors the DM 'message'
// producer (Equoria-lewrv). Fire-and-forget — the DB write is the source of
// truth and must never be coupled to bus delivery.
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../utils/notificationService.mjs';
// Equoria-puj1e.3 (owner ruling q375): a steward's posting cooldown stops new threads
// and replies until it ends.
// Owner rulings q380/q381: a blocked word refuses the post; a review word holds it.
import {
  blockedWordRefusal,
  forumWordVerdict,
  postingCooldownRefusal,
  postingCooldownUntil,
  isStaffRole,
  recordStaffActionTx,
} from '../../staff/index.mjs';
// Equoria-10fyr (owner ruling BF-09B-10): a player's mutes hide those authors' threads
// and posts from that player only; a block hides them both ways (Q-DESK-490 B).
import { forumHidingFor, hiddenAuthorIdsFor } from '../services/playerBlocks.mjs';
import {
  horseSectionRefusal,
  salesHorseCard,
  salesHorseRefusal,
  salesHorseSelect,
} from '../services/salesHorse.mjs';
import { activityAsSeen, findThreadPageHidingWriters } from '../services/forumThreadActivity.mjs';
import { findThreadPostPage } from '../services/threadPostPages.mjs';
import { positiveIdFrom } from '../validators/addressId.mjs';

/** In-memory dedup map: key = `${userId}:${threadId}`, value = timestamp of last view increment */
const _viewLog = new Map();
const viewCooldownMs = 60 * 60 * 1000; // 1 hour

const validSections = ['general', 'art', 'sales', 'services', 'clubs', 'venting'];
const threadsPerPage = 20;
const postsPerPage = 50;

/**
 * Owner ruling q376 (Equoria-puj1e.3): a held post or thread is shown only to its
 * author, marked as awaiting a moderator; nobody else sees it until a moderator
 * accepts it. These are the read filters every forum read applies. A missing viewer
 * must never reach `authorId: undefined`, which Prisma reads as no filter at all.
 */
const visibleTo = viewerId =>
  typeof viewerId === 'string' && viewerId !== ''
    ? { OR: [{ status: 'published' }, { authorId: viewerId }] }
    : { status: 'published' };

/** Leave out the authors hidden from this viewer (none: no filter at all). */
const notBy = hiddenIds => (hiddenIds.length > 0 ? { authorId: { notIn: hiddenIds } } : {});

/** A refusal decided inside a posting transaction: nothing is written, the body is sent. */
class PostingRefusal extends Error {
  constructor(status, body) {
    super(body.message);
    this.status = status;
    this.body = body;
  }
}

const threadNotFound = () =>
  new PostingRefusal(404, { success: false, message: 'Thread not found' });
const busyMessage = { message: 'Forum service is busy right now, please retry in a moment.' };

/**
 * The first step of every posting transaction (Equoria-puj1e.3, q375): lock the
 * author's account row, then read their posting cooldown. A steward's cooldown is
 * written under FOR UPDATE on the same row (staffConductController runAction), so a
 * post and a cooldown serialise: the post either commits before the cooldown exists
 * or, waiting on the lock, reads it here and is refused. The same lock orders a reply
 * after a steward's accept or reject of its author's held opening post.
 */
async function lockAuthorOffCooldown(tx, authorId) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${authorId} FOR SHARE`;
  const until = await postingCooldownUntil(tx, authorId);
  if (until) {
    const refusal = postingCooldownRefusal(until);
    throw new PostingRefusal(refusal.status, refusal.body);
  }
}

/**
 * Ask the word lists about a new thread or reply (Equoria-puj1e.3, q380). Throws the
 * refusal for a blocked word (the player is never told which); otherwise returns the
 * status to save: 'held' for a review word, else 'published'.
 */
async function statusForWords(tx, texts) {
  const verdict = await forumWordVerdict(tx, texts);
  if (verdict === 'blocked') {
    throw new PostingRefusal(blockedWordRefusal.status, blockedWordRefusal.body);
  }
  return verdict === 'review' ? 'held' : 'published';
}

/** Answer a posting failure: a refusal, the retryable 503, or a logged 500. */
function answerPostingError(res, error, where, fallback) {
  if (error instanceof PostingRefusal) {
    return res.status(error.status).json(error.body);
  }
  // Equoria-7x9po: surface the retryable 503 from withRetryableTxMapping.
  if (error?.status === 503) {
    return res.status(503).json({ success: false, message: error.message });
  }
  logger.error(`[forumController.${where}] ${error.message}`);
  return res.status(500).json({ success: false, message: fallback });
}

// Pinned threads first, then the most recently active, ties broken by id
// (Equoria-cmw85.21). A thread that is bumped or pinned while a player pages moves to the
// FRONT of this order, ahead of any cursor already issued, so it is never shown twice.
const threadSort = [
  { key: 'isPinned', dir: 'desc', type: 'bool' },
  { key: 'lastActivityAt', dir: 'desc', type: 'date' },
  { key: 'id', dir: 'desc', type: 'int' },
];

/**
 * GET /api/forum/threads?section=&page= (or ?cursor=&limit=)
 * Returns threads for a section, pinned first, then by lastActivityAt desc.
 * A numbered-page request (?page, no cursor) also gets the section's `total`;
 * a cursor request does not pay for the count. For a viewer who hides some writers,
 * reply counts and activity leave those writers' posts out (Equoria-qvwlv).
 */
export async function getThreads(req, res) {
  const { section } = req.query;
  const { limit, cursor, skip } = readKeysetParams(req.query, {
    def: threadsPerPage,
    max: 100,
  });
  const pageNum = Math.max(1, parseInt(req.query.page ?? '1', 10) || 1);

  if (section && !validSections.includes(section)) {
    return res.status(400).json({
      success: false,
      message: `Invalid section. Valid sections: ${validSections.join(', ')}`,
    });
  }

  try {
    const hiddenIds = await hiddenAuthorIdsFor(prisma, req.user);
    const where = {
      ...(section ? { section } : {}),
      ...visibleTo(req.user?.id),
      ...notBy(hiddenIds),
    };
    // Equoria-qvwlv: a reply by a writer hidden from this viewer is neither counted
    // nor allowed to bump the thread for them, as the thread page leaves it out.
    const include = {
      author: { select: { id: true, username: true } },
      _count: { select: { posts: { where: { status: 'published', ...notBy(hiddenIds) } } } },
    };
    const page =
      hiddenIds.length > 0
        ? findThreadPageHidingWriters(prisma, {
            section,
            viewerId: req.user.id,
            hiddenIds,
            limit,
            cursor,
            skip,
            include,
          })
        : findKeysetPage(args => prisma.forumThread.findMany(args), {
            where,
            sort: threadSort,
            limit,
            cursor,
            skip,
            extra: { include },
          });
    const [{ items: threads, pageInfo }, total] = await Promise.all([
      page,
      cursor ? Promise.resolve(undefined) : prisma.forumThread.count({ where }),
    ]);

    const shaped = threads.map(t => ({
      id: t.id,
      section: t.section,
      title: t.title,
      author: t.author,
      tags: t.tags,
      isPinned: t.isPinned,
      status: t.status,
      viewCount: t.viewCount,
      replyCount: t._count.posts,
      lastActivityAt: t.lastActivityAt,
      createdAt: t.createdAt,
    }));

    return res.json({
      success: true,
      data: { threads: shaped, total, page: pageNum, pageInfo },
    });
  } catch (error) {
    if (error instanceof InvalidCursorError) {
      return res.status(400).json({ success: false, message: error.message });
    }
    logger.error(`[forumController.getThreads] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to fetch threads' });
  }
}

/**
 * GET /api/forum/threads/:id?cursor= | ?before= | ?post= | ?at=newest (and &limit=)
 * Returns a single thread with one page of its posts, and the card of the horse it shows, if
 * any. The page: the posts after `cursor`, before `before`, from `post` on (the next one shown,
 * or else the newest page, when that post cannot be shown, without saying why), the newest, or
 * the first (Equoria-1g867). The counts and `lastActivityAt` are the whole thread's.
 */
export async function getThread(req, res) {
  const id = positiveIdFrom(req.params.id);
  if (!id || id <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid thread ID' });
  }
  const post = req.query.post === undefined ? null : positiveIdFrom(req.query.post);
  if (req.query.post !== undefined && post === null) {
    return res.status(400).json({ success: false, message: 'Invalid post ID' });
  }

  try {
    const viewerId = req.user?.id;
    const { hiddenIds, blockedByIds, chosenIds } = await forumHidingFor(prisma, req.user);
    const thread = await prisma.forumThread.findUnique({
      where: { id },
      include: {
        author: { select: { id: true, username: true } },
        horse: { select: salesHorseSelect },
      },
    });

    // A held thread answers exactly like a missing one to everyone but its author.
    if (!thread || (thread.status === 'held' && thread.authorId !== viewerId)) {
      return res.status(404).json({ success: false, message: 'Thread not found' });
    }
    // Equoria-sj8f3: a thread whose writer blocked the viewer answers like a missing
    // one (Q-DESK-490 B, Q-DESK-533 A), and that comes first: the viewer's own mute or
    // block of the same writer must not reveal that the thread exists (Codex REVISE).
    // Otherwise a thread whose writer this viewer muted or blocked answers only that it
    // is hidden, nothing of what it holds (Q-DESK-495 B).
    if (blockedByIds.includes(thread.authorId)) {
      return res.status(404).json({ success: false, message: 'Thread not found' });
    }
    if (chosenIds.includes(thread.authorId)) {
      return res.json({ success: true, data: { threadHidden: true } });
    }

    // Equoria-m2jpv.1: the horse row never goes out, only the card made from it.
    const { horse, ...threadData } = thread;
    const where = { threadId: id, ...visibleTo(viewerId), ...notBy(hiddenIds) };
    const { limit, cursor } = readKeysetParams(req.query, { def: postsPerPage, max: 100 });
    const { posts, pageInfo } = await findThreadPostPage(prisma, {
      where,
      include: { author: { select: { id: true, username: true, role: true } } },
      limit,
      cursor,
      before: req.query.before,
      post,
      newest: req.query.at === 'newest',
    });
    const postCount = await prisma.forumPost.count({ where });
    // q382: the viewer's own open reports, so a post they reported says so.
    const reported =
      typeof viewerId === 'string' && viewerId !== '' && posts.length > 0
        ? await prisma.forumReport.findMany({
            where: { reporterId: viewerId, status: 'open', postId: { in: posts.map(p => p.id) } },
            select: { postId: true },
          })
        : [];
    const reportedIds = new Set(reported.map(r => r.postId));
    // Equoria-10fyr: whether each writer is a steward (never the role itself), so the
    // page offers no mute or block where the server would refuse it.
    const shaped = posts.map(({ author: { role, ...author }, ...p }) => ({
      ...p,
      author: { ...author, isSteward: isStaffRole(role) },
      reportedByMe: reportedIds.has(p.id),
    }));
    // Equoria-10fyr: how many published posts here are by players this viewer blocked
    // or muted, so the page can say some are hidden (the viewer chose that). Posts by
    // a player who blocked the viewer are left out without a word (Equoria-sj8f3).
    const hiddenPostCount =
      chosenIds.length > 0
        ? await prisma.forumPost.count({
            where: { threadId: id, status: 'published', authorId: { in: chosenIds } },
          })
        : 0;
    // Equoria-qvwlv (review-1 F3): the stored time carries hidden writers' replies, so a
    // viewer who hides someone gets the list's rule, from the newest post they are shown.
    const newestShown =
      hiddenIds.length > 0
        ? await prisma.forumPost.findMany({
            where: { ...where, status: 'published' },
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { status: true, createdAt: true },
          })
        : null;
    const threadShown = newestShown
      ? { ...threadData, lastActivityAt: activityAsSeen(threadData.createdAt, newestShown) }
      : threadData;
    return res.json({
      success: true,
      data: {
        thread: threadShown,
        posts: shaped,
        pageInfo,
        postCount,
        hiddenPostCount,
        horseCard: salesHorseCard(horse, thread.authorId),
      },
    });
  } catch (error) {
    if (error instanceof InvalidCursorError) {
      return res.status(400).json({ success: false, message: error.message });
    }
    logger.error(`[forumController.getThread] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to fetch thread' });
  }
}

/**
 * POST /api/forum/threads
 * Creates a thread and its first post atomically.
 * Body: { section, title, content, tags?, horseId? }; horseId in Horse Sales only (Equoria-m2jpv.1)
 */
export async function createThread(req, res) {
  const { section, title, content, tags = [], horseId } = req.body;
  const authorId = req.user.id;
  const wrongSection = horseSectionRefusal(section, horseId);
  if (wrongSection) {
    return res.status(wrongSection.status).json(wrongSection.body);
  }

  try {
    // Equoria-7x9po: transient P2028 tx-timeout -> retryable 503 (catch honours error.status).
    const [thread, firstPost] = await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        await lockAuthorOffCooldown(tx, authorId);
        const status = await statusForWords(tx, [
          title,
          content,
          ...(Array.isArray(tags) ? tags : []),
        ]);
        const refused =
          horseId === undefined ? null : await salesHorseRefusal(tx, horseId, authorId);
        if (refused) {
          throw new PostingRefusal(refused.status, refused.body);
        }
        const t = await tx.forumThread.create({
          data: { section, title, authorId, tags, status, horseId },
          include: { author: { select: { id: true, username: true } } },
        });
        const p = await tx.forumPost.create({
          data: { threadId: t.id, authorId, content, status },
          include: { author: { select: { id: true, username: true } } },
        });
        return [t, p];
      }),
      busyMessage,
    );

    logger.info(`[forumController.createThread] User ${authorId} created thread ${thread.id}`);
    return res.status(201).json({ success: true, data: { thread, firstPost } });
  } catch (error) {
    return answerPostingError(res, error, 'createThread', 'Failed to create thread');
  }
}

/**
 * POST /api/forum/threads/:id/posts
 * Adds a reply to a thread and updates lastActivityAt.
 * Body: { content }
 */
export async function createPost(req, res) {
  const threadId = positiveIdFrom(req.params.id);
  const { content } = req.body;
  const authorId = req.user.id;

  if (!threadId || threadId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid thread ID' });
  }

  try {
    const { post, notice } = await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        await lockAuthorOffCooldown(tx, authorId);
        // Read under the author's lock: a steward deciding this author's held opening
        // post holds the same row, so the thread's status here is the settled one.
        const found = await tx.forumThread.findUnique({ where: { id: threadId } });
        // A held thread is missing to everyone but its author (q376).
        if (!found || (found.status === 'held' && found.authorId !== authorId)) {
          throw threadNotFound();
        }
        // Equoria-sj8f3 (Q-DESK-490 B): a thread hidden from the replier (its writer
        // muted or blocked by them, or blocking them) is missing to them.
        if ((await hiddenAuthorIdsFor(tx, req.user)).includes(found.authorId)) {
          throw threadNotFound();
        }
        const byWords = await statusForWords(tx, [content]);
        // A reply in a thread still awaiting a moderator waits too: accepting the
        // opening post must never publish a reply nobody has reviewed (q376).
        const saved = found.status === 'held' ? 'held' : byWords;
        const created = await tx.forumPost.create({
          data: { threadId, authorId, content, status: saved },
          include: { author: { select: { id: true, username: true } } },
        });
        // A held reply is not activity yet: accepting it bumps the thread (q376).
        if (saved === 'published') {
          await tx.forumThread.update({
            where: { id: threadId },
            data: { lastActivityAt: new Date() },
          });
        }
        // Equoria-10fyr: the thread's author hears nothing of a reply by a player they
        // muted. Both users' live roles count, so a steward is always heard
        // (Equoria-sj8f3, 10fyr review M-B).
        const threadAuthor =
          found.authorId && found.authorId !== authorId
            ? await tx.user.findUnique({
                where: { id: found.authorId },
                select: { id: true, role: true },
              })
            : null;
        const silenced =
          threadAuthor !== null && (await hiddenAuthorIdsFor(tx, threadAuthor)).includes(authorId);
        // Equoria-ujc2q: a durable bell notice for the thread's writer, saved with the
        // reply so an offline writer still learns of it. Nothing for a held reply, a
        // self-reply, or a replier the writer blocked or muted.
        let notice = null;
        if (saved === 'published' && !silenced && threadAuthor !== null) {
          notice = {
            userId: found.authorId,
            type: 'forumReply',
            payload: {
              message: `${created.author.username} replied to your thread "${found.title}".`,
              threadId,
              postId: created.id,
              threadTitle: found.title ?? null,
              replierId: authorId,
            },
          };
          await createNotificationTx(tx, notice.userId, notice.type, notice.payload);
        }
        return { thread: found, post: created, status: saved, silenced, notice };
      }),
      busyMessage,
    );

    // Equoria-pwwuz (ADR-011) + Equoria-ujc2q: the bell notice is already saved with
    // the reply; after the commit, send the live nudge (same type and payload) and
    // schedule the retention prune. Never throws, so bus delivery is never coupled to
    // the reply write.
    if (notice) {
      finalizeNotificationAfterCommit(notice.userId, notice.type, notice.payload);
    }

    return res.status(201).json({ success: true, data: { post } });
  } catch (error) {
    return answerPostingError(res, error, 'createPost', 'Failed to create post');
  }
}

/**
 * POST /api/forum/threads/:id/view
 * Increments viewCount by 1, deduplicated per user per thread per hour. A thread the
 * viewer may not see (missing, or held and not theirs, q376) answers 404 and is not
 * counted, so the endpoint never tells whether a held thread exists.
 */
export async function incrementView(req, res) {
  const id = positiveIdFrom(req.params.id);
  const userId = req.user.id;
  if (!id || id <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid thread ID' });
  }

  const key = `${userId}:${id}`;
  const now = Date.now();
  const last = _viewLog.get(key);
  const remembered = last !== undefined && now - last < viewCooldownMs;

  try {
    // Equoria-sj8f3: a thread hidden from the viewer by a mute or block is not counted.
    const hiddenIds = await hiddenAuthorIdsFor(prisma, req.user);
    const where = { id, ...visibleTo(userId), ...notBy(hiddenIds) };
    // Equoria-hs30i: a view remembered from the last hour is not counted again, but it
    // answers only after the same check, so a thread whose writer has since blocked
    // the viewer answers like a missing one (Q-DESK-533 A).
    const { count } = remembered
      ? { count: await prisma.forumThread.count({ where }) }
      : await prisma.forumThread.updateMany({ where, data: { viewCount: { increment: 1 } } });
    if (count === 0) {
      return res.status(404).json({ success: false, message: 'Thread not found' });
    }
    if (remembered) {
      return res.json({ success: true });
    }
    _viewLog.set(key, now);
    // Prune entries older than the cooldown window to prevent unbounded growth
    for (const [k, ts] of _viewLog) {
      if (now - ts >= viewCooldownMs) {
        _viewLog.delete(k);
      }
    }
    return res.json({ success: true });
  } catch (error) {
    logger.error(`[forumController.incrementView] ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to update view count' });
  }
}

/**
 * PATCH /api/forum/threads/:id/pin
 * Toggles isPinned. Admin only (enforced in routes).
 */
export async function pinThread(req, res) {
  const id = positiveIdFrom(req.params.id);
  if (!id || id <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid thread ID' });
  }

  try {
    const updated = await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        // Serialize concurrent toggles so each audit row records the state it changed.
        const [thread] = await tx.$queryRaw`
          SELECT "isPinned" FROM "ForumThread" WHERE id = ${id} FOR UPDATE
        `;
        if (!thread) {
          throw threadNotFound();
        }

        const result = await tx.forumThread.update({
          where: { id },
          data: { isPinned: !thread.isPinned },
          select: { isPinned: true },
        });
        await recordStaffActionTx(tx, {
          actorId: req.user.id,
          actorRole: req.user.role,
          capability: 'thread.pin',
          targetType: 'thread',
          targetId: String(id),
          before: { isPinned: thread.isPinned },
          after: { isPinned: result.isPinned },
        });
        return result;
      }),
      busyMessage,
    );
    return res.json({ success: true, data: { isPinned: updated.isPinned } });
  } catch (error) {
    return answerPostingError(res, error, 'pinThread', 'Failed to update pin status');
  }
}

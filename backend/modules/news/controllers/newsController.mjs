/**
 * News HTTP handlers (Equoria-wbt8l).
 *
 * - getNews: the players' feed (GET /api/v1/news).
 * - serveImage: a stored News picture (GET /api/v1/news/images/:fileName),
 *   public, read from the private bucket or the in-memory picture cache
 *   (owner ruling q429).
 * - the News Desk (GET/POST /api/v1/admin/news, PUT/DELETE /:id, POST
 *   /images): staff write posts and upload tile pictures. The /admin router
 *   already requires an admin-role token; the desk service re-reads the role
 *   and applies the per-type rule in ../newsPostTypes.mjs.
 *
 * Failures are AppErrors thrown by the services and answered by the global
 * error handler ({ success: false, message }).
 */

import AppError from '../../../errors/AppError.mjs';
import { listPublishedNews } from '../services/newsFeedService.mjs';
import {
  createNewsPost,
  deleteNewsPost,
  getNewsDesk,
  updateNewsPost,
} from '../services/newsDeskService.mjs';
import { newsImageEtag, readNewsImage, uploadNewsImage } from '../services/newsImageStorage.mjs';

/** GET /api/v1/news?before=<cursor>&limit=<n> */
export async function getNews(req, res, next) {
  try {
    const data = await listPublishedNews({
      cursor: typeof req.query.before === 'string' ? req.query.before : null,
      limit: req.query.limit === undefined ? undefined : Number(req.query.limit),
    });
    return res.json({ success: true, data });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/v1/news/images/:fileName — the picture's bytes. The file is named
 * by its checksum, so it never changes: browsers may keep it for a year, and
 * the checksum is its ETag (a matching If-None-Match is a 304 with no storage
 * read). Equoria never makes a picture URL with a query string, so one is
 * refused rather than let cache-busting strings reach storage. If the visitor
 * leaves before the picture arrives, the storage read is abandoned.
 */
export async function serveImage(req, res, next) {
  const etag = newsImageEtag(req.params.fileName);
  if (!etag || req.originalUrl.includes('?')) {
    return next(new AppError('That picture is not here.', 404));
  }
  res.set('ETag', etag);
  if (req.fresh) {
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    return res.status(304).end();
  }

  const visitor = new AbortController();
  res.once('close', () => visitor.abort());
  let image;
  try {
    image = await readNewsImage(req.params.fileName, { signal: visitor.signal });
  } catch (error) {
    if (visitor.signal.aborted) {
      return undefined;
    }
    res.removeHeader('ETag');
    return next(error);
  }
  if (visitor.signal.aborted) {
    return undefined;
  }
  res.set({
    'Content-Type': image.contentType,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  });
  return res.status(200).send(image.bytes);
}

/** GET /api/v1/admin/news */
export async function getDesk(req, res, next) {
  try {
    return res.json({ success: true, data: await getNewsDesk({ writerId: req.user.id }) });
  } catch (error) {
    return next(error);
  }
}

/** POST /api/v1/admin/news */
export async function createPost(req, res, next) {
  try {
    const post = await createNewsPost({ writerId: req.user.id, input: req.body ?? {} });
    return res.status(201).json({ success: true, data: { post } });
  } catch (error) {
    return next(error);
  }
}

/** PUT /api/v1/admin/news/:id */
export async function updatePost(req, res, next) {
  try {
    const post = await updateNewsPost({
      writerId: req.user.id,
      id: Number(req.params.id),
      input: req.body ?? {},
    });
    return res.json({ success: true, data: { post } });
  } catch (error) {
    return next(error);
  }
}

/** DELETE /api/v1/admin/news/:id */
export async function deletePost(req, res, next) {
  try {
    const removed = await deleteNewsPost({ writerId: req.user.id, id: Number(req.params.id) });
    return res.json({ success: true, data: removed });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/v1/admin/news/images?filename=<name> — the raw picture is the
 * request body, sent with its own image Content-Type.
 */
export async function uploadImage(req, res, next) {
  const buffer = Buffer.isBuffer(req.body) ? req.body : null;
  const filename = typeof req.query.filename === 'string' ? req.query.filename : '';
  const contentType = req.get('Content-Type') ?? '';
  // /admin requests are written to the audit trail with req.body; record what
  // was uploaded, never the picture's bytes.
  req.body = { filename, contentType, size: buffer?.length ?? 0 };
  try {
    const image = await uploadNewsImage({ filename, contentType, buffer });
    return res.status(201).json({ success: true, data: image });
  } catch (error) {
    return next(error);
  }
}

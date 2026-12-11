import express from 'express';
import { verifyJsonBody } from './requestBodySecurity.mjs';

/**
 * Route-scoped JSON body limit (Equoria-e31ko.1; avatar design draft R-11).
 *
 * Mounted ahead of the global 10 MB parser for one path prefix. A request that has a
 * body and is not `application/json` gets 415; a bodyless request such as a GET passes
 * untouched. A JSON body is parsed here with the small limit, so reading stops at
 * `limit` for both Content-Length and chunked bodies (413), and body-parser then skips
 * the global parser because `req._body` is set. The same `verifyJsonBody` scanner runs.
 *
 * @param {object} options
 * @param {string|number} options.limit body-parser limit, for example '2kb'
 * @returns {import('express').RequestHandler}
 */
export function createRouteJsonBodyLimit({ limit }) {
  const parse = express.json({ limit, inflate: false, verify: verifyJsonBody });
  return function routeJsonBodyLimit(req, res, next) {
    const declaredLength = Number.parseInt(req.headers['content-length'] ?? '0', 10);
    const hasBody =
      req.headers['transfer-encoding'] !== undefined ||
      (Number.isFinite(declaredLength) && declaredLength > 0);
    if (!hasBody) {
      return next();
    }
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (!/^application\/json(\s*;|$)/.test(contentType)) {
      return res.status(415).json({ success: false, message: 'Send JSON' });
    }
    return parse(req, res, next);
  };
}

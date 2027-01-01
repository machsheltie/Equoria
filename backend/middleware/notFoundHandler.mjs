/**
 * notFoundHandler — app-level catch-all for undefined routes.
 *
 * In production, client-side routes (e.g. /horses/5) get the SPA's index.html
 * so the browser can boot the React router. Backend paths — /api, /health,
 * /api-docs — must ALWAYS get a JSON 404 so API callers see a real error.
 *
 * Mounting note: app.mjs mounts this with no path. A path such as '*' makes
 * Express decode the whole address, which refused a percent sign that starts no
 * code with a 400 (Equoria-nq5x9). Under a mounted path Express rewrites
 * `req.path` relative to the mount point, so the backend-path guard reads
 * `req.baseUrl` and `req.path` together and holds however the handler is
 * mounted. (Regression: under `app.use('*', ...)` the original guard used
 * `req.path` alone, which was always '/', so every unknown API route in
 * production was answered with index.html and the frontend failed with
 * `Unexpected token '<', "<!doctype "... is not valid JSON`.) Not
 * `req.originalUrl`: that is the raw text, which may hold a host or other
 * slashes than the address the routers read (Equoria-8lbew).
 */

import { maskSensitiveQueryInUrl } from './requestLogger.mjs';

/**
 * Addresses that must never receive SPA html: everything that begins with /api or /health, in any
 * letter case, as the routers match it. Deliberately no list of the mounted addresses: a mistyped
 * one (/healthz, /api-docs.json) must not look healthy, and no page of the game begins so.
 */
const backendAddress = /^[\\/]+(?:api|health)/i;

/**
 * @param {object} options
 * @param {string|null} options.spaHtml - index.html contents, or null when the
 *   SPA fallback is unavailable.
 * @param {{ warn: (message: string) => void }} options.logger
 */
export function createNotFoundHandler({ spaHtml, logger }) {
  return (req, res) => {
    const address = `${req.baseUrl}${req.path}`;
    if (spaHtml && process.env.NODE_ENV === 'production' && !backendAddress.test(address)) {
      // SPA HTML pins the current bundle hash — it must never be served from
      // a stale cache, otherwise users boot an old bundle whose chunks no
      // longer exist on the server (ZAP rule 10049).
      res.setHeader('Cache-Control', 'no-store');
      return res.type('html').send(spaHtml);
    }

    logger.warn(
      `404 - Route not found: ${req.method} ${maskSensitiveQueryInUrl(req.originalUrl)} from ${req.ip}`,
    );
    return res.status(404).json({
      success: false,
      message: 'Route not found',
      path: req.originalUrl,
      method: req.method,
    });
  };
}

export default createNotFoundHandler;

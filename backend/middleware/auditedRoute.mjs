/**
 * A route that changes an account although it is opened with GET says so itself (Equoria-8lbew):
 * mount this first on it, and the audit log records the request. The router has then already
 * decided which address reaches the route, so the audit log needs no copy of the router's rules.
 *
 * It holds the route's own address beside the request: Express takes `req.baseUrl` back when a
 * route hands its error on. Which of these addresses is audited, and as what, is decided by
 * classifyAuditAction (auditLog.mjs), so a new route needs an entry there too.
 */

const routeOfRequest = new WeakMap();

export function noteAuditedRoute(req, _res, next) {
  routeOfRequest.set(req, `${req.baseUrl}${req.route.path}`);
  next();
}

export const auditedRouteOf = req => routeOfRequest.get(req) ?? null;

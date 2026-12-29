import logger from '../utils/logger.mjs';
import { maskEmailsInText } from '../utils/emailIdentityPolicy.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { auditedPlayerOf } from './auditedPlayer.mjs';
import { auditedRouteOf } from './auditedRoute.mjs';
import { bracketedNames, plainFieldName } from './loggedFieldName.mjs';

/**
 * Audit Logging Middleware
 * Persists sensitive state-changing operations to the AuditLog table.
 *
 * Equoria-hjnrc (owner ruling 2026-10-22): the per-route auditLog() factory,
 * its six pre-built wrappers, the in-process suspicious-activity detector and
 * the Sentry threshold alerting were never mounted and were deleted. There is
 * no suspicious-activity detection; the live defences are the rate limiters
 * and this DB audit trail.
 *
 * Equoria-jw10w (OWASP A09): sensitive mutating operations are persisted to a
 * tamper-evident, queryable `AuditLog` DB table (see storeAuditLog below) and
 * enforced globally by construction via `globalAuditTrail` — NOT opt-in
 * per-route. Read (GET/HEAD/OPTIONS) traffic is intentionally NOT persisted:
 * the audit trail scopes to state-changing verbs (POST/PUT/PATCH/DELETE) on
 * the sensitive prefixes enumerated in sensitiveAuditPrefixes, and to the mailed
 * links that change an account when opened (auditedLinks). Audit writes
 * are best-effort/fail-soft: a write failure logs and is swallowed — it must
 * never break, delay-block, or 500 the underlying request.
 */

/**
 * The parts of a request path after a leading 'api' and version ('v1', 'v2', …). The router
 * matches addresses in any letter case, so this does too.
 */
function pathSegments(path) {
  if (!path || typeof path !== 'string') {
    return [];
  }
  const segments = path.split('?')[0].split('/').filter(Boolean);
  if (segments[0]?.toLowerCase() === 'api') {
    segments.shift();
  }
  if (/^v\d+$/i.test(segments[0] ?? '')) {
    segments.shift();
  }
  return segments;
}

/**
 * Derive the logical resource + (best-effort) resource id from a request path.
 * `/api/auth/register` -> { resource: 'auth' }
 * `/api/v1/horses/42`  -> { resource: 'horses', resourceId: '42' }
 */
function deriveResource(path) {
  const [first, candidate] = pathSegments(path);
  const resource = first?.toLowerCase() ?? null;
  // A numeric / uuid-ish segment immediately after the resource is its id.
  const looksLikeId =
    candidate &&
    (/^\d+$/.test(candidate) ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(candidate));
  return { resource, resourceId: looksLikeId ? candidate : null };
}

/**
 * A plain JSON copy whose text is savable (constants/savableText.mjs): a character that is not
 * stays readable as its written-out escape. JSON.stringify escapes exactly these characters so.
 */
function toStorableJson(value) {
  const text = JSON.stringify(value, (_key, item) =>
    typeof item === 'bigint' ? String(item) : item,
  );
  return JSON.parse(
    text.replace(/\\(?:u(?:0000|d[89a-f][0-9a-f]{2})|[^])/g, escape =>
      escape.length > 2 ? `\\${escape}` : escape,
    ),
  );
}

/** Why a write failed, in one line: Prisma puts the reason last, after a copy of the data. */
function failureReason(error) {
  const lines = String(error?.message ?? error)
    .split('\n')
    .filter(line => line.trim());
  return maskEmailsInText((lines.at(-1) ?? 'unknown').trim().slice(0, 500));
}

/**
 * Store audit log in the database (Equoria-jw10w).
 *
 * Best-effort / fail-soft: ANY error (validation, connectivity, schema) is
 * caught and logged — this function never throws and never rejects. It is
 * called off the request's critical path so an audit-subsystem outage cannot
 * break, delay-block, or 500 a user request. Exported for integration tests.
 *
 * Secrets in `logEntry.requestBody` / `.errorResponse` are already redacted by
 * `sanitizeLogData()` upstream; this function does not re-handle raw secrets.
 *
 * Resolves to the row's id, or null when it was not written. `earlier`, the result of a
 * previous call for the same request, makes this call complete that row instead of adding one.
 */
export async function storeAuditLog(logEntry, earlier = null) {
  const safeEntry = logEntry || {};
  try {
    const { resource, resourceId } = deriveResource(safeEntry.path);

    // Build a redacted metadata blob. requestBody/errorResponse are already
    // sanitized by sanitizeLogData(); params/query are low-risk but we still
    // pass them through sanitizeLogData for defence-in-depth.
    const metadata = {
      sensitivityLevel: safeEntry.sensitivityLevel ?? null,
      userEmail: safeEntry.userEmail ?? null,
      userRole: safeEntry.userRole ?? null,
      duration: typeof safeEntry.duration === 'number' ? safeEntry.duration : null,
      username:
        safeEntry.requestBody && typeof safeEntry.requestBody === 'object'
          ? (safeEntry.requestBody.username ?? null)
          : null,
      body: sanitizeLogData(safeEntry.requestBody),
      params: sanitizeLogData(safeEntry.requestParams),
      query: sanitizeLogData(safeEntry.requestQuery),
      errorResponse: safeEntry.errorResponse ?? null,
    };

    const statusCode = typeof safeEntry.statusCode === 'number' ? safeEntry.statusCode : 0;

    const data = toStorableJson({
      userId: typeof safeEntry.userId === 'string' ? safeEntry.userId : null,
      action: typeof safeEntry.operationType === 'string' ? safeEntry.operationType : 'mutation',
      resource,
      resourceId,
      method: typeof safeEntry.method === 'string' ? safeEntry.method : 'UNKNOWN',
      path: typeof safeEntry.path === 'string' ? safeEntry.path : 'UNKNOWN',
      statusCode,
      ip: typeof safeEntry.ip === 'string' ? safeEntry.ip : null,
      userAgent: typeof safeEntry.userAgent === 'string' ? safeEntry.userAgent : null,
      success: statusCode > 0 ? statusCode < 400 : Boolean(safeEntry.success),
      metadata,
    });
    const id = await earlier;
    const select = { id: true };
    const row = id
      ? await prisma.auditLog.update({ where: { id }, data, select })
      : await prisma.auditLog.create({ data, select });
    return row.id;
  } catch (error) {
    // Fail-soft: never propagate. A09 audit must not be on the critical path. The report names
    // the request, so the missing record can be traced, and repeats nothing the player sent.
    logger.error('[audit] Failed to persist audit log to DB', {
      reason: failureReason(error),
      code: error?.code,
      action: safeEntry.operationType,
      method: safeEntry.method,
      path: maskEmailsInText(safeEntry.path),
      statusCode: safeEntry.statusCode,
      userId: safeEntry.userId,
    });
    return null;
  }
}

const sensitiveLogFields = [
  'password',
  'token',
  'secret',
  'key',
  'auth',
  'credential',
  'ssn',
  'social',
  'credit',
  'card',
  'cvv',
  'pin',
  // Equoria-iqzn: date of birth is sensitive PII (COPPA age-gate input).
  // Substring match: redacts `dateOfBirth` (-> `dateofbirth` contains
  // `birth`) and any `dob`-named field from persisted audit metadata.
  'birth',
  'dob',
];

// Matched by exact name, not substring: an emailed one-time code travels as
// `code` (Equoria-7gsqq), while names such as `coatCode` are not secrets.
const sensitiveLogExactFields = new Set(['code']);

const isSensitiveLogField = key => {
  const name = plainFieldName(key);
  return (
    name === null ||
    bracketedNames(name).some(part => sensitiveLogExactFields.has(part)) ||
    sensitiveLogFields.some(s => name.includes(s))
  );
};

// Equoria-oierg: only objects and arrays are walked. A tag check, not a
// prototype identity check, so cross-realm objects (e.g. Prisma Json reads)
// still walk; Date, Buffer and Map are left as-is (matched by key only).
const sanitizeMaxDepth = 8;
const isWalkable = value =>
  Array.isArray(value) || Object.prototype.toString.call(value) === '[object Object]';

/**
 * Sanitize sensitive data for logging. Recurses (Equoria-oierg): a key
 * containing a sensitive substring has its whole subtree redacted at any depth,
 * arrays stay arrays, cycles become '[CIRCULAR]' and nesting past
 * sanitizeMaxDepth becomes '[MAX_DEPTH]' (never emitted unscanned). Never
 * mutates input. `depth` / `ancestors` are internal recursion state.
 * Exported for unit-testing pure branch coverage (Equoria-jkht)
 */
export function sanitizeLogData(data, depth = 0, ancestors = new Set()) {
  if (!data || typeof data !== 'object' || !isWalkable(data)) {
    return data;
  }
  if (ancestors.has(data)) {
    return '[CIRCULAR]';
  }
  if (depth >= sanitizeMaxDepth) {
    return '[MAX_DEPTH]';
  }
  ancestors.add(data);
  const sanitized = Array.isArray(data)
    ? data.map(item => sanitizeLogData(item, depth + 1, ancestors))
    : Object.fromEntries(
        Object.entries(data).map(([key, child]) => [
          key,
          isSensitiveLogField(key) ? '[REDACTED]' : sanitizeLogData(child, depth + 1, ancestors),
        ]),
      );
  // Ancestors only: a shared, non-cyclic reference is sanitized at every position.
  ancestors.delete(data);
  return sanitized;
}

/**
 * Equoria-jw10w — Global, enforced-by-construction audit trail.
 *
 * Mounted ONCE app-wide in app.mjs (not opt-in per route). Persists a DB
 * AuditLog row for every state-changing request (POST/PUT/PATCH/DELETE) whose
 * path begins with a sensitive prefix. Reads (GET/HEAD/OPTIONS) are NOT
 * persisted by design — the trail scopes to mutations (documented in
 * SECURITY.md A09). The links in auditedLinks are opened with GET but are
 * mutations. The classifier maps the prefix to a stable `action`.
 *
 * Path coverage rationale: auth (account/session), bank + transactions
 * (financial), breeding/breed/studs, training, admin, and groom mutations are the
 * highest-value sensitive surfaces. Only addresses the routers in app.mjs can
 * serve are recorded: elsewhere the page fallback may answer 200, and the record
 * would show a success for something that never happened (Equoria-8lbew).
 */
const auditedMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Every audited route is mounted under here, in any letter case.
const mountedAddress = /^\/api\/v1\//i;

// Links from an email that change the account when opened (Equoria-8lbew). Express answers HEAD
// with the GET route, so that changes it too. Their routes say so themselves (auditedRoute.mjs):
// this list is compared with the address of the route that ran, not with the one asked for.
const linkMethods = new Set(['GET', 'HEAD']);
const auditedLinks = new Set(['auth/verify-email', 'auth/email-change/confirm']);

// Each entry: [pathTest, action]. pathTest runs against the request path with
// the leading `/api/v1` stripped (normalized form).
const sensitiveAuditPrefixes = [
  { match: p => p.startsWith('auth'), action: 'authentication' },
  // GDPR self-service account ops (Equoria-s3rf): data export + erasure are
  // among the highest-sensitivity operations a user can perform.
  { match: p => p.startsWith('account'), action: 'accountOperation' },
  { match: p => p.startsWith('bank'), action: 'transaction' },
  { match: p => p.startsWith('transactions'), action: 'transaction' },
  { match: p => p.startsWith('breeding') || p.startsWith('breed'), action: 'breeding' },
  // Stud bookings and private stud requests (Equoria-e7tgc.7): approval moves
  // a stud fee between two players and starts a pregnancy.
  { match: p => p.startsWith('studs'), action: 'breeding' },
  { match: p => p.startsWith('training'), action: 'training' },
  { match: p => p.startsWith('admin'), action: 'adminOperation' },
  { match: p => p.startsWith('grooms') || p.startsWith('groom-'), action: 'groomOperation' },
];

/**
 * Strip the leading /api/v1 from a path for prefix classification.
 * `/api/v1/auth/login` -> `auth/login`
 */
function normalizeAuditPath(path) {
  return pathSegments(path).join('/').toLowerCase();
}

/**
 * Classify a request into an audit action, or null if it must not be audited.
 */
export function classifyAuditAction(method, path) {
  const normalized = normalizeAuditPath(path);
  const audited =
    auditedMethods.has(method) || (linkMethods.has(method) && auditedLinks.has(normalized));
  if (!audited || !mountedAddress.test(path)) {
    return null;
  }
  for (const { match, action } of sensitiveAuditPrefixes) {
    if (match(normalized)) {
      return action;
    }
  }
  return null;
}

/**
 * Global audit middleware. It does NOT short-circuit in the test environment —
 * the DB trail must be verifiable by real-DB integration tests and behave
 * identically in prod and test.
 */
export const globalAuditTrail = (req, res, next) => {
  // The path the router matches, whichever way the address was written. Read now: a router
  // shortens it while it handles the request.
  const { method, path } = req;
  // A change is known by its address, so one that is stopped before its route is recorded too. A
  // link is known only once its route has run: ask again when there is something to write.
  const isLinkMethod = linkMethods.has(method);
  const changeAction = isLinkMethod ? null : classifyAuditAction(method, path);
  if (!changeAction && !isLinkMethod) {
    return next();
  }

  const startTime = Date.now();
  let statusCode = 0; // 0: the game has not finished answering
  let closed = false;
  let saved = null;

  // Fire-and-forget: storeAuditLog is fail-soft and never throws.
  const persist = () => {
    const action = changeAction ?? classifyAuditAction(method, auditedRouteOf(req));
    if (!action) {
      return;
    }
    const entry = {
      timestamp: new Date(),
      // Without a sign-in the role below stays 'anonymous': the player is the one it was done for.
      userId: req.user?.id ?? auditedPlayerOf(req),
      userEmail: req.user?.email ?? null,
      userRole: req.user?.role ?? 'anonymous',
      operationType: action,
      sensitivityLevel: 'high',
      method,
      path,
      ip: req.ip,
      userAgent: req.get ? req.get('User-Agent') : undefined,
      statusCode,
      duration: Date.now() - startTime,
      requestBody: sanitizeLogData(req.body),
      // Equoria-wp0ib: previously stored verbatim — a sensitive value in a
      // path param (e.g. /:token) or a query string (?password=...) would
      // persist into audit_logs for the 90-day retention window. Both
      // surfaces now route through the same sanitizeLogData() redactor.
      requestParams: sanitizeLogData(req.params),
      requestQuery: sanitizeLogData(req.query),
      success: statusCode > 0 && statusCode < 400,
    };
    saved = storeAuditLog(entry, saved);
  };

  // The game has answered once a route ends its answer, not when the headers go out (an answer
  // sent in pieces can still break off) nor when the last byte is handed over (compression does
  // that later, and never for a client who left). So this needs the `end` that routes call:
  // app.mjs mounts the compression first.
  const { end } = res;
  res.end = function endAnswer(...args) {
    const result = end.apply(this, args);
    if (!statusCode) {
      ({ statusCode } = res);
      if (closed) {
        persist();
      }
    }
    return result;
  };

  // `finish` fires for normal responses; `close` covers aborted connections so
  // an attacker cannot evade the trail by killing the socket mid-response. The
  // game may still be working on such a request: the row written at once is then
  // completed, with the player and the status, when the game answers.
  res.on('finish', () => {
    closed = true;
    persist();
  });
  res.on('close', () => {
    if (!closed) {
      closed = true;
      persist();
    }
  });

  return next();
};

export default {
  globalAuditTrail,
  storeAuditLog,
  classifyAuditAction,
};

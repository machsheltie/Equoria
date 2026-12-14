import { RequestBodySecurityError } from './errors.mjs';
import { sanitizeForLog } from './logging.mjs';
import { assertNoPollutingKeys, forbiddenQueryKeys } from './walker.mjs';

export function scanRawQueryForForbiddenKey(rawQuery) {
  if (!rawQuery) {
    return null;
  }

  for (const chunk of rawQuery.split('&')) {
    if (!chunk) {
      continue;
    }
    const eqIdx = chunk.indexOf('=');
    const rawKey = eqIdx === -1 ? chunk : chunk.slice(0, eqIdx);
    let decoded;
    try {
      decoded = decodeURIComponent(rawKey.replace(/\+/g, ' '));
    } catch {
      continue;
    }
    const segments = decoded.split(/\[|\]/).filter(segment => segment.length > 0);
    for (const segment of segments) {
      if (forbiddenQueryKeys.has(segment)) {
        return segment;
      }
    }
  }

  return null;
}

export function scanQuery(rawQuery, parsedQuery) {
  const offending = scanRawQueryForForbiddenKey(rawQuery);
  if (offending !== null) {
    throw new RequestBodySecurityError(`forbidden key "${sanitizeForLog(offending, 64)}"`);
  }

  if (parsedQuery && typeof parsedQuery === 'object') {
    assertNoPollutingKeys(parsedQuery, 'query');
  }
}

import { RequestBodySecurityError } from './errors.mjs';
import { sanitizeForLog } from './logging.mjs';

export function detectDuplicateUrlEncodedKeys(raw) {
  const seen = new Set();
  const pairs = raw.split('&');

  for (const pair of pairs) {
    if (pair.length === 0) {
      continue;
    }
    const eq = pair.indexOf('=');
    const rawKey = eq === -1 ? pair : pair.slice(0, eq);
    if (rawKey.length === 0) {
      continue;
    }

    let key;
    try {
      key = decodeURIComponent(rawKey.replace(/\+/g, ' '));
    } catch {
      key = rawKey;
    }

    if (seen.has(key)) {
      throw new RequestBodySecurityError(`duplicate urlencoded key "${sanitizeForLog(key, 64)}"`);
    }
    seen.add(key);
  }
}

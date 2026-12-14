// Sanitise values before they enter structured security logs. The replacement
// is one-for-one so the truncation cap remains easy to reason about.
const logInjectionStrip =
  // eslint-disable-next-line no-control-regex -- matching control bytes is the security logic.
  /[\x00-\x1F\x7F\x80-\x9F\u200E\u200F\u202A-\u202E\u2028\u2029\u2066-\u2069\uFEFF]/g;

export const unexpectedScannerLogPrefix =
  '[RequestBodySecurity] Unexpected scanner error — failing closed';

export function sanitizeForLog(value, maxLength) {
  if (typeof value !== 'string') {
    return undefined;
  }
  if (typeof maxLength !== 'number' || maxLength < 2) {
    return '…';
  }
  const stripped = value.replace(logInjectionStrip, '?');
  if (stripped.length <= maxLength) {
    return stripped;
  }
  const boundaryUnit = stripped.charCodeAt(maxLength - 1);
  const isHighSurrogate = boundaryUnit >= 0xd800 && boundaryUnit <= 0xdbff;
  const safeEnd = isHighSurrogate ? maxLength - 1 : maxLength;
  return `${stripped.slice(0, safeEnd)}…`;
}

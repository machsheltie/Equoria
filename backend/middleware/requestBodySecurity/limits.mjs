export const defaultMaxDepth = 32;
export const maxAllowedOverride = 256;

function fallback(message, context) {
  return {
    value: defaultMaxDepth,
    log: { message, context },
  };
}

export function resolveMaxDepth(raw = process.env.REQUEST_BODY_MAX_DEPTH) {
  if (raw === undefined) {
    return { value: defaultMaxDepth, log: null };
  }

  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) {
    return fallback(
      '[RequestBodySecurity] REQUEST_BODY_MAX_DEPTH is not a positive integer; ' +
        `falling back to default ${defaultMaxDepth}`,
      { provided: raw, fallback: defaultMaxDepth },
    );
  }

  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1) {
    return fallback(
      '[RequestBodySecurity] REQUEST_BODY_MAX_DEPTH parsed to non-positive integer; ' +
        `falling back to default ${defaultMaxDepth}`,
      { provided: raw, parsed, fallback: defaultMaxDepth },
    );
  }

  if (parsed > maxAllowedOverride) {
    return fallback(
      '[RequestBodySecurity] REQUEST_BODY_MAX_DEPTH exceeds maxAllowedOverride; ' +
        `falling back to default ${defaultMaxDepth}`,
      { provided: raw, parsed, ceiling: maxAllowedOverride, fallback: defaultMaxDepth },
    );
  }

  return { value: parsed, log: null };
}

export const maxDepthResolution = resolveMaxDepth();
export const maxDepth = maxDepthResolution.value;

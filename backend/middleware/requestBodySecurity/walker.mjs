import { RequestBodySecurityError } from './errors.mjs';
import { sanitizeForLog } from './logging.mjs';
import { maxDepth } from './limits.mjs';

const forbiddenKey = '__proto__';
const forbiddenConstructorKey = 'constructor';
const forbiddenPrototypeKey = 'prototype';

export function assertNoPollutingKeys(value, path = 'body', depth = 0) {
  if (depth > maxDepth) {
    throw new RequestBodySecurityError('nesting too deep');
  }

  if (!value || typeof value !== 'object') {
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((entry, index) => {
      assertNoPollutingKeys(entry, `${path}[${index}]`, depth + 1);
    });
    return;
  }

  for (const [key, child] of Object.entries(value)) {
    if (key === forbiddenKey) {
      throw new RequestBodySecurityError(`forbidden key "${sanitizeForLog(key, 64)}"`);
    }

    if (
      key === forbiddenConstructorKey &&
      child &&
      typeof child === 'object' &&
      Object.prototype.hasOwnProperty.call(child, forbiddenPrototypeKey)
    ) {
      throw new RequestBodySecurityError('forbidden key path "constructor.prototype"');
    }

    assertNoPollutingKeys(child, `${path}.${key}`, depth + 1);
  }
}

const forbiddenQueryKeys = new Set([forbiddenKey, forbiddenConstructorKey, forbiddenPrototypeKey]);

export function isForbiddenQueryKey(key) {
  return forbiddenQueryKeys.has(key);
}

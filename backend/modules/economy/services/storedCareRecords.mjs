/**
 * What is stored about a horse's care and no answer may carry: its keys, dates and points
 * (Equoria-ool9i, Equoria-t4ekc.3; owner ruling 2026-10-23, players never see code names).
 *
 * On `tack`: the grooming products used, the day of the last herb and the days a mare in foal
 * was fed (Equoria-n7kna). On `pregnancyFeedingsByTier`: the points an herb added.
 */

import { isPlainObject, rewriteMatching } from '../../../utils/copyOnWriteRewrite.mjs';

/** The horse fields that hold such records, and the keys that go. */
const storedKeys = Object.freeze({
  tack: ['groomingProducts', 'herb', 'pregnancyFeeds'],
  pregnancyFeedingsByTier: ['herbPoints'],
});

const holdsStored = (node, field) =>
  isPlainObject(node[field]) && storedKeys[field].some(key => Object.hasOwn(node[field], key));

const fieldsToTrim = node => Object.keys(storedKeys).filter(field => holdsStored(node, field));

function trimmed(node) {
  const out = { ...node };
  for (const field of fieldsToTrim(node)) {
    out[field] = Object.fromEntries(
      Object.entries(node[field]).filter(([key]) => !storedKeys[field].includes(key)),
    );
  }
  return out;
}

/**
 * `body` without those records, at any depth. The input is never changed.
 * @template T
 * @param {T} body
 * @returns {T}
 */
export function withoutStoredCareRecords(body) {
  return rewriteMatching(body, node => fieldsToTrim(node).length > 0, trimmed);
}

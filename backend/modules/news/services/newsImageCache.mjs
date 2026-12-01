/**
 * A small in-process cache of News picture bytes (owner ruling q429, Codex
 * fix round).
 *
 * News pictures are named by the sha256 of their bytes, so a name never
 * changes meaning: once read from the bucket, a picture can be served from
 * memory instead of a fresh signed bucket GET per visitor. The cache holds at
 * most `maxBytes` in total and drops the least recently used picture first.
 * A Map keeps insertion order, so re-inserting on every hit makes its first
 * key the least recently used one.
 */

/**
 * @param {{ maxBytes: number }} options
 */
export function createByteCache({ maxBytes }) {
  const entries = new Map();
  let totalBytes = 0;

  function remove(key) {
    const bytes = entries.get(key);
    if (bytes) {
      entries.delete(key);
      totalBytes -= bytes.length;
    }
  }

  return {
    /** @returns {Buffer | undefined} */
    get(key) {
      const bytes = entries.get(key);
      if (bytes) {
        entries.delete(key);
        entries.set(key, bytes);
      }
      return bytes;
    },

    /** Keep `bytes` under `key`; anything larger than the whole limit is not kept. */
    set(key, bytes) {
      remove(key);
      if (bytes.length > maxBytes) {
        return;
      }
      entries.set(key, bytes);
      totalBytes += bytes.length;
      while (totalBytes > maxBytes) {
        remove(entries.keys().next().value);
      }
    },

    clear() {
      entries.clear();
      totalBytes = 0;
    },

    get totalBytes() {
      return totalBytes;
    },
  };
}

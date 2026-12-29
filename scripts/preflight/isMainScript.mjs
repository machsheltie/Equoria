import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * True when `moduleUrl` (`import.meta.url`) is the process entry point.
 *
 * Resolves both sides with `realpathSync.native` so invoking a script through a
 * symlink, Windows junction, relative path, or different Windows drive-letter
 * casing still matches instead of exiting 0 without running the check.
 */
export function isMainScript(moduleUrl, argv1 = process.argv[1]) {
  if (!argv1) return false;
  const here = fileURLToPath(moduleUrl);
  try {
    return realpathSync.native(argv1) === realpathSync.native(here);
  } catch {
    return path.resolve(argv1) === path.resolve(here);
  }
}

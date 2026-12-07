#!/usr/bin/env node
// Doctrine: Equoria has no weather and no stress anywhere in the game
// (owner rulings 2026-10-16 "no weather/seasons", 2026-10-26 "NO stress, ever",
// and the 2026-12-07 directive "no weather or stress references in game at all",
// Equoria-po2ia). The words must not appear in production game code or content:
// not as a column, enum value, route, constant, identifier, comment or player
// text. Comments that cite the ruling use other words ("that measure does not
// exist").
//
// MATCH: case-insensitive substring "stress" or "weather", which covers every
// spelling form (stressLevel, STRESS_LEVEL, weather_immunity, WeatherType,
// stressed, weathered). "distress" is the same concept and is blocked. The only
// real word allowed is "seamstress" (a profession in the game), matched
// CASE-SENSITIVELY as a whole word (lowercase, or capitalised at a sentence
// start; plural "seamstresses"); it is removed from the line before matching.
// seamStress, SeamStress, SEAMSTRESS, seamstressRate and seamstresstress are all
// still flagged. No per-line allowlist exists, by design: a line is clean or it
// is reworded.
//
// SCOPE (production game code and content): backend (minus tests), frontend/src
// (minus tests), frontend/index.html, frontend/public, packages/database (the
// Prisma schema and the runtime client code the backend imports), and the
// player/API-facing docs (docs/features, docs/design-system,
// docs/api-contracts-backend). OUT OF SCOPE: migration history
// (packages/database/prisma/migrations: applied migrations are immutable, and
// the live shape is the scanned schema), docs/.archive, docs/audits,
// EquoriaBible and the vault (history / owner files), and tests.
// Tests that assert absence are exempt by PATH PATTERN only: __tests__
// directories at any depth, *.test.* files, and the two legacy test roots
// backend/tests/ and frontend/src/test/ (anchored by full path from the repo
// root, never by folder name). Folders named tests, test, build, logs, dist,
// coverage, node_modules or .jest-cache elsewhere, *.spec.* files and
// marker-named files are all scanned.
//
// ANCHORED SKIPS: the generated Jest caches backend/.jest-cache and
// backend/.jest-cache-performance, and the installed dependency folders
// backend/node_modules and packages/database/node_modules, are skipped by full
// path only (Railway rebuilds them with a clean install, so they never carry
// shipped game code). A node_modules or .jest-cache folder anywhere else is
// scanned like any other folder.
//
// GITIGNORED PATHS: when the repo root is a git work tree, the candidate files
// come from `git ls-files --cached --others --exclude-standard` (run with every
// GIT_* variable stripped, so a pre-push hook's GIT_DIR cannot point it at
// another repository). Tracked files are scanned even when an ignore rule
// matches them, except under the test exemptions and anchored skips above;
// untracked files are scanned unless gitignored. Ignored local output (coverage
// reports, caches) cannot ship, so it cannot fail the gate. A submodule (a
// gitlink) or a nested repository inside a scan root cannot be read from this
// repository's file list, so each one is reported as a violation (line 0). When
// the root is not a git work tree (the tests' temp trees), the check falls back
// to walking the scan roots.
//
// FILE CONTENT (every file in a scan root is either searched or reported; no
// file type is skipped by its name alone). Classification is by content:
// - A file with an image, font, audio or video extension is media, and skipped,
//   only when its first bytes are a real image, font, audio or video signature
//   AND its first 4 KB are not text (no UTF-8/UTF-16 byte-order mark, and not
//   NUL-free valid UTF-8). A media-named file that fails either test (code saved
//   as .png, UTF-16 text named .mp3, "ID3..." text named .ogg) is classified
//   like any other file. Media metadata (PNG text chunks, ID3 titles) is not
//   searched.
// - A zip container (.docx, .xlsx, .pptx, .odt, .ods, .odp, .zip) is unpacked in
//   memory one entry at a time, and every entry is classified the same way.
//   XML entries are also searched with character references decoded, and with
//   their tags removed and the runs of each paragraph joined, so a word split
//   across Word runs (on one line or several) is found. Limits, each reported
//   (fail closed) and never skipped: 16 MB inflated per entry, 64 MB inflated
//   and 4096 entries per top-level file (nested archives included), 3 levels
//   of nesting, and entries whose compressed data overlap (the zip-bomb
//   pattern). Memory is bounded per file because inflation stops at the limit.
//   An archive that cannot be read is reported.
// - Anything else is read in full. A NUL byte anywhere is binary content: the
//   file is reported (line 0) and its text is still searched with the NUL
//   bytes removed (which also reads ASCII words in UTF-16 files).
// - A file without NUL bytes whose extension is a listed text type, or that has
//   no extension (Dockerfile, LICENSE, dotfiles), is searched as text. A file
//   of any other type is searched as text when it is valid UTF-8, and reported
//   (and still searched) when it is not.
// A NEW BINARY ASSET TYPE (.bmp, .flac, .mov, .pdf, .glb, .svgz, ...) fails the
// gate as "binary content" until its extension and signature are added to the
// media list below. That is intended: the check fails closed on content it
// cannot prove is media.
//
// Never read: *.test.* files, the lock files package-lock.json and
// npm-shrinkwrap.json, and the secret environment files git ignores or that
// sit untracked beside them: .env and .env.* anywhere, the names .gitignore
// lists as secrets (env.test, env.beta, env.beta-readiness), and env.<name>.bak
// backups of them (backend/env.beta.bak is an untracked, unignored copy). A
// name ending in .example is a committed template and is searched. Any other
// env.* file (env.mjs, env.vtt, env.jsonc, env.vue) is searched like any file.
//
// COMPLETENESS: the check fails (exit 2) when a required scan root or file is
// missing, or when zero files were scanned as text, so a moved folder can never
// turn the gate into a silent pass. Symlinks and junctions inside a scan root are
// never followed, so each one is reported as a violation (line 0), whatever its
// name or target. The exceptions are the agent-worktree junctions at exactly
// backend/node_modules and packages/database/node_modules that resolve to the
// same path in another checkout. Files are scanned whatever their size.
//
// Exit 0 clean, 1 on violations, 2 on an incomplete scan.

import { spawnSync } from 'node:child_process';
import { isUtf8 } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { walkFiles } from '../lib/doctrine-scan-patterns.mjs';

const __filename = fileURLToPath(import.meta.url);
const defaultRepoRoot = path.resolve(path.dirname(__filename), '..', '..');

// Directories and single files scanned, relative to the repo root.
export const scanRoots = [
  'backend',
  'frontend/src',
  'frontend/public',
  'docs/features',
  'docs/design-system',
  'docs/api-contracts-backend',
  'packages/database',
];
export const scanFiles = ['packages/database/prisma/schema.prisma', 'frontend/index.html'];

const skipDirNames = new Set(['__tests__', '.git']);
// Legacy test roots, generated Jest caches, installed dependencies and the
// migration history, anchored by full path from the repo root.
const skipDirPaths = new Set([
  'backend/tests',
  'frontend/src/test',
  'backend/.jest-cache',
  'backend/.jest-cache-performance',
  'backend/node_modules',
  'packages/database/node_modules',
  'packages/database/prisma/migrations',
]);
// The only symlinks allowed inside a scan root: an agent worktree's junctions to
// the main checkout's dependencies (see worktreeDepsLinkAllowed).
const worktreeDepsLinks = new Set(['backend/node_modules', 'packages/database/node_modules']);
// Extensions declared as text: searched as text even when not valid UTF-8.
const textExtensions = new Set([
  '.mjs',
  '.cts',
  '.mts',
  '.js',
  '.cjs',
  '.ts',
  '.tsx',
  '.jsx',
  '.json',
  '.md',
  '.txt',
  '.sql',
  '.prisma',
  '.css',
  '.scss',
  '.less',
  '.example',
  '.html',
  '.htm',
  '.webmanifest',
  '.svg',
  '.yml',
  '.yaml',
  '.csv',
  '.xml',
  '.sh',
  '.ps1',
  '.ejs',
  '.hbs',
  '.mdx',
  '.json5',
  '.map',
  '.env',
]);
// Lock files are generated and huge; matched by exact name, never by suffix.
const lockFileNames = new Set(['package-lock.json', 'npm-shrinkwrap.json']);

// Image, font, audio and video files are skipped only when their first bytes
// are a real media signature (any of these, so a JPEG saved as .png still
// counts as an image) and are not text (see looksLikeText). Adding a new binary
// asset type means extending this list and mediaSignatures.
const mediaExtensions = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.avif',
  '.ico',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.mp3',
  '.wav',
  '.ogg',
  '.mp4',
  '.m4a',
  '.webm',
]);
const startsWith = (buf, bytes, at = 0) =>
  buf.length >= at + bytes.length && bytes.every((b, i) => buf[at + i] === b);
const latin1 = (s) => [...Buffer.from(s, 'latin1')];
const mediaSignatures = [
  (h) => startsWith(h, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), // PNG
  (h) => startsWith(h, [0xff, 0xd8, 0xff]), // JPEG
  (h) => startsWith(h, latin1('GIF87a')) || startsWith(h, latin1('GIF89a')),
  (h) =>
    startsWith(h, latin1('RIFF')) &&
    (startsWith(h, latin1('WEBP'), 8) || startsWith(h, latin1('WAVE'), 8)),
  (h) => startsWith(h, latin1('ftyp'), 4), // AVIF, MP4, M4A
  (h) => startsWith(h, [0, 0, 1, 0]), // ICO
  (h) => startsWith(h, latin1('wOFF')) || startsWith(h, latin1('wOF2')),
  (h) => startsWith(h, [0, 1, 0, 0]) || startsWith(h, latin1('OTTO')), // TTF, OTF
  (h) => startsWith(h, latin1('ID3')) || isMp3FrameHeader(h), // MP3
  (h) => startsWith(h, latin1('OggS')),
  (h) => startsWith(h, [0x1a, 0x45, 0xdf, 0xa3]), // WebM
];

// An MPEG audio Layer III frame header: 11 sync bits, a defined MPEG version,
// layer III, and a valid bitrate and sample rate. The UTF-16LE byte-order mark
// (FF FE) is not one (its layer bits say layer I).
function isMp3FrameHeader(h) {
  if (h.length < 4 || h[0] !== 0xff || (h[1] & 0xe0) !== 0xe0) return false;
  const version = (h[1] >> 3) & 3;
  const layer = (h[1] >> 1) & 3;
  const bitrate = h[2] >> 4;
  const sampleRate = (h[2] >> 2) & 3;
  return version !== 1 && layer === 1 && bitrate !== 0 && bitrate !== 0xf && sampleRate !== 3;
}

// How much of a file's start the media test reads.
const mediaHeadBytes = 4096;

// True when the head of a file reads as text: a UTF-8 or UTF-16 byte-order
// mark, or NUL-free valid UTF-8 (allowing a multi-byte character cut off at the
// end of an incomplete head). Real media carries NUL bytes or invalid UTF-8 in
// its first bytes.
function looksLikeText(head, complete) {
  if (startsWith(head, [0xef, 0xbb, 0xbf]) || startsWith(head, [0xff, 0xfe])) return true;
  if (startsWith(head, [0xfe, 0xff])) return true;
  if (head.includes(0)) return false;
  if (isUtf8(head)) return true;
  if (complete) return false;
  for (let cut = 1; cut <= 3 && cut < head.length; cut++) {
    if (isUtf8(head.subarray(0, head.length - cut))) return true;
  }
  return false;
}

// `complete` says whether `head` is the whole file.
const isMedia = (head, complete) =>
  mediaSignatures.some((matches) => matches(head)) && !looksLikeText(head, complete);

// Zip containers whose entries are searched, and the limits that keep a
// crafted archive (a zip bomb) from exhausting memory or time. Every limit is
// reported when hit, never skipped.
const archiveExtensions = new Set(['.zip', '.docx', '.xlsx', '.pptx', '.odt', '.ods', '.odp']);
const maxArchiveDepth = 3;
const maxEntryBytes = 16 * 1024 * 1024;
// Per top-level file, nested archives included.
const maxArchiveBytes = 64 * 1024 * 1024;
const maxArchiveEntries = 4096;

export const bannedRx = /stress|weather/i;
const realWordRx = /\b[Ss]eamstress(?:es)?\b/g;

function isTestFile(name) {
  return /\.test\.[^.]+$/.test(name);
}

function extOf(name) {
  return path.extname(name).toLowerCase();
}

// The secret environment file names, from the root .gitignore (which ignores
// them in every folder), and their .bak backups. Matched by exact name only, so
// a served or code file named env.<type> (env.vtt, env.jsonc, env.vue) is read.
const secretEnvNames = new Set(['env.test', 'env.beta', 'env.beta-readiness']);

// Real environment files hold secrets and are never read: .env and .env.*
// anywhere, the secret names above, and env.<name>.bak backups (the untracked,
// unignored backend/env.beta.bak). Committed templates ending in .example are
// scanned, as is every other env.* file.
function isSecretEnvFile(name) {
  if (/\.example$/i.test(name)) return false;
  if (/^\.env(\.|$)/.test(name)) return true;
  if (secretEnvNames.has(name.toLowerCase())) return true;
  return /^env\.[^.]+\.bak$/i.test(name);
}

function isScannedFile(name) {
  if (isTestFile(name)) return false;
  if (lockFileNames.has(name)) return false;
  return !isSecretEnvFile(name);
}

function toRel(repoRoot, full) {
  return path.relative(repoRoot, full).split(path.sep).join('/');
}

function worktreeDepsLinkAllowed(repoRoot, full) {
  const rel = toRel(repoRoot, full);
  if (!worktreeDepsLinks.has(rel)) return false;
  let target;
  try {
    target = fs.realpathSync(full);
  } catch {
    return false; // dangling link: report it
  }
  const want = rel.split('/');
  const got = path.resolve(target).split(/[\\/]/);
  return want.every((part, i) => got[got.length - want.length + i] === part);
}

// git with every GIT_* variable removed, so a hook's GIT_DIR or GIT_WORK_TREE
// can never redirect it to another repository.
function runGit(cwd, args) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key))
  );
  return spawnSync('git', args, {
    cwd,
    env,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    windowsHide: true,
  });
}

// True when a path (as '/'-separated parts) lies in a skipped folder. `upTo` is
// the number of leading parts that name folders.
function inSkippedDir(parts, upTo) {
  for (let i = 1; i < upTo; i++) {
    if (skipDirNames.has(parts[i]) || skipDirPaths.has(parts.slice(0, i + 1).join('/'))) {
      return true;
    }
  }
  return false;
}

// Candidate files under the scan roots from git (tracked, plus untracked files
// that are not gitignored), and the submodules or nested repositories git
// lists there, or null when repoRoot is not the top of a git work tree.
function gitCandidateFiles(repoRoot, roots) {
  const probe = runGit(repoRoot, ['rev-parse', '--is-inside-work-tree', '--show-prefix']);
  if (probe.error || probe.status !== 0) return null;
  const [inside, prefix = ''] = probe.stdout.split(/\r?\n/);
  if (inside.trim() !== 'true' || prefix.trim() !== '') return null;
  const rootPrefixes = roots.map((r) => `${r}/`);
  const inRoots = (rel) => rootPrefixes.some((p) => rel.startsWith(p));
  const listed = runGit(repoRoot, ['ls-files', '--cached', '--others', '--exclude-standard', '-z']);
  if (listed.error || listed.status !== 0) {
    throw new Error(`git ls-files failed in ${repoRoot}: ${listed.stderr || listed.error}`);
  }
  // Gitlinks (mode 160000) are submodules, whether or not checked out.
  const staged = runGit(repoRoot, ['ls-files', '--cached', '--stage', '-z']);
  if (staged.error || staged.status !== 0) {
    throw new Error(`git ls-files --stage failed in ${repoRoot}: ${staged.stderr || staged.error}`);
  }
  const files = new Set();
  const unreadable = new Set();
  for (const record of staged.stdout.split('\0')) {
    const tab = record.indexOf('\t');
    if (tab < 0 || !record.startsWith('160000 ')) continue;
    const rel = record.slice(tab + 1);
    const parts = rel.split('/');
    if (inRoots(rel) && !inSkippedDir(parts, parts.length)) unreadable.add(rel);
  }
  for (const entry of listed.stdout.split('\0')) {
    // A nested repository is listed as its folder, with a trailing slash.
    const rel = entry.replace(/\/+$/, '');
    if (rel === '' || !inRoots(rel)) continue;
    const parts = rel.split('/');
    if (inSkippedDir(parts, parts.length - 1)) continue;
    const full = path.join(repoRoot, ...parts);
    let stat;
    try {
      stat = fs.lstatSync(full);
    } catch (err) {
      if (err.code === 'ENOENT') continue; // tracked but deleted in the work tree
      throw err;
    }
    if (stat.isDirectory()) {
      if (!inSkippedDir(parts, parts.length)) unreadable.add(rel);
    } else if (stat.isFile() && isScannedFile(parts[parts.length - 1])) {
      // A symlink is never followed; findSymlinks reports it, as in the walk.
      files.add(full);
    }
  }
  return { files: [...files], unreadable: [...unreadable] };
}

function findSymlinks(repoRoot, roots) {
  const found = [];
  const visit = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      if (err.code === 'ENOENT') return;
      throw err;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        if (!worktreeDepsLinkAllowed(repoRoot, full)) found.push(full);
      } else if (entry.isDirectory() && !isSkippedDir(repoRoot, entry.name, full)) {
        visit(full);
      }
    }
  };
  for (const root of roots) visit(root);
  return found;
}

function isSkippedDir(repoRoot, name, full) {
  return skipDirNames.has(name) || skipDirPaths.has(toRel(repoRoot, full));
}

function report(violations, file, snippet) {
  violations.push({ file, line: 0, snippet });
}

function scanText(rel, source, violations) {
  const lines = source.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const probe = lines[i].replace(realWordRx, '');
    if (bannedRx.test(probe)) {
      const line = lines[i].trim();
      // Long lines (minified files, XML) show the text around the first match.
      const at = line.length > 120 ? Math.max(0, line.search(bannedRx) - 40) : 0;
      violations.push({ file: rel, line: i + 1, snippet: line.slice(at, at + 120) });
    }
  }
}

// Thrown when a top-level file's archive limits are used up: the whole file is
// reported and the rest of it is never searched.
class ArchiveLimitError extends Error {}

// The entries of a zip container as metadata only (nothing is inflated here),
// or an Error when the container itself cannot be read. Entries whose stored
// data ranges overlap (several directory records sharing one compressed body,
// the zip-bomb pattern) make the container unreadable.
function listZipEntries(buffer) {
  let end = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('no end-of-central-directory record');
  const count = buffer.readUInt16LE(end + 10);
  let at = buffer.readUInt32LE(end + 16);
  if (count === 0xffff || at === 0xffffffff) throw new Error('zip64 archives are not read');
  const entries = [];
  const ranges = [];
  for (let n = 0; n < count; n++) {
    if (buffer.readUInt32LE(at) !== 0x02014b50) throw new Error('corrupt central directory');
    const flags = buffer.readUInt16LE(at + 8);
    const method = buffer.readUInt16LE(at + 10);
    const size = buffer.readUInt32LE(at + 20);
    const nameLength = buffer.readUInt16LE(at + 28);
    const local = buffer.readUInt32LE(at + 42);
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    at += 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
    const entry = { name, method, error: null, body: null };
    try {
      if (flags & 1) throw new Error('encrypted');
      if (buffer.readUInt32LE(local) !== 0x04034b50) throw new Error('corrupt local header');
      const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      entry.body = buffer.subarray(start, start + size);
      if (entry.body.length !== size) throw new Error('truncated');
      ranges.push([local, start + size]);
    } catch (err) {
      entry.error = err.message;
    }
    if (!name.endsWith('/')) entries.push(entry); // a folder entry holds nothing
  }
  ranges.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i][0] < ranges[i - 1][1]) {
      throw new Error('entries overlap (shared compressed data, a zip-bomb pattern)');
    }
  }
  return entries;
}

// The inflated bytes of one entry, within the per-entry and per-file limits.
// Inflation stops as soon as the output passes the limit, so a bomb never grows
// memory past it.
function inflateEntry(entry, budget, label) {
  const remaining = maxArchiveBytes - budget.bytes;
  const limit = Math.min(maxEntryBytes, remaining);
  const overFile = (cause) =>
    new ArchiveLimitError(
      `archive passes the ${maxArchiveBytes / 1048576} MB inflated limit at ${label}; the rest is never searched`,
      { cause }
    );
  let data;
  if (entry.method === 0) {
    data = entry.body;
    if (data.length > limit) {
      if (limit === remaining) throw overFile();
      throw new Error(`entry passes the ${maxEntryBytes / 1048576} MB limit`);
    }
  } else if (entry.method === 8) {
    if (limit <= 0) throw overFile();
    try {
      data = inflateRawSync(entry.body, { maxOutputLength: limit });
    } catch (err) {
      if (err.code !== 'ERR_BUFFER_TOO_LARGE') throw err;
      if (limit === remaining) throw overFile(err);
      throw new Error(`entry passes the ${maxEntryBytes / 1048576} MB inflated limit`, {
        cause: err,
      });
    }
  } else {
    throw new Error(`compression method ${entry.method}`);
  }
  budget.bytes += data.length;
  return data;
}

// Searches a zip container one entry at a time: each entry is inflated,
// classified and searched before the next is read, so only the current entry's
// data (one per nesting level) is held in memory.
function scanArchive(rel, buffer, violations, depth, budget) {
  let entries;
  try {
    entries = listZipEntries(buffer);
  } catch (err) {
    report(
      violations,
      rel,
      `archive could not be read (${err.message}); its contents are never searched`
    );
    return false;
  }
  budget.entries += entries.length;
  if (budget.entries > maxArchiveEntries) {
    throw new ArchiveLimitError(
      `archive passes the ${maxArchiveEntries}-entry limit at ${rel}; its contents are never searched`
    );
  }
  for (const entry of entries) {
    const label = `${rel}!/${entry.name}`;
    let data;
    try {
      if (entry.error) throw new Error(entry.error);
      data = inflateEntry(entry, budget, label);
    } catch (err) {
      if (err instanceof ArchiveLimitError) throw err;
      report(violations, label, `archive entry could not be read (${err.message})`);
      continue;
    }
    scanBuffer(label, entry.name, data, violations, depth + 1, budget);
  }
  return true;
}

// Office XML as plain text: tags removed, character references decoded, and the
// runs of a paragraph joined, so a word split across runs is one word again.
// One pass, linear in the input (a '<' that never closes cannot make it
// backtrack). A text gap that is only whitespace with a line break is
// formatting between elements (pretty-printed XML) and is dropped; line breaks
// inside text are removed. Paragraph, shared-string and row ends become new
// lines.
const lineEndTags = new Set(['/w:p', '/a:p', '/text:p', '/si', '/row']);
function officeXmlText(source) {
  const out = [];
  let at = 0;
  while (at < source.length) {
    const open = source.indexOf('<', at);
    const textEnd = open < 0 ? source.length : open;
    const text = source.slice(at, textEnd);
    if (!(/^\s*$/.test(text) && /[\r\n]/.test(text))) {
      out.push(decodeXmlReferences(text.replace(/[\r\n]+/g, '')));
    }
    if (open < 0) break;
    const close = source.indexOf('>', open + 1);
    if (close < 0) {
      // An unclosed '<': the rest is searched as text.
      out.push(decodeXmlReferences(source.slice(open).replace(/[\r\n]+/g, '')));
      break;
    }
    if (source[open + 1] === '/' && lineEndTags.has(source.slice(open + 1, close).trim())) {
      out.push('\n');
    }
    at = close + 1;
  }
  return out.join('');
}

// XML character references (&#97; &#x61;) and the five named entities. Bounded
// quantifiers keep the match linear.
const namedXmlEntities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function decodeXmlReferences(text) {
  if (!text.includes('&')) return text;
  return text.replace(
    /&(?:#[xX]([0-9a-fA-F]{1,6})|#([0-9]{1,7})|(amp|lt|gt|quot|apos));/g,
    (whole, hex, dec, named) => {
      if (named) return namedXmlEntities[named];
      const code = hex ? parseInt(hex, 16) : Number(dec);
      return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
  );
}

// Classifies one file's (or archive entry's) bytes and searches them. Returns
// true when the content was read as text. `budget` carries the archive limits
// of the top-level file being searched.
function scanBuffer(rel, name, buffer, violations, depth, budget = null) {
  const ext = extOf(name);
  if (
    mediaExtensions.has(ext) &&
    isMedia(buffer.subarray(0, mediaHeadBytes), buffer.length <= mediaHeadBytes)
  ) {
    return false;
  }
  if (archiveExtensions.has(ext) && startsWith(buffer, latin1('PK'))) {
    if (depth >= maxArchiveDepth) {
      report(
        violations,
        rel,
        `archive nested more than ${maxArchiveDepth} levels deep; its contents are never searched`
      );
      return false;
    }
    if (budget) return scanArchive(rel, buffer, violations, depth, budget);
    try {
      return scanArchive(rel, buffer, violations, depth, { bytes: 0, entries: 0 });
    } catch (err) {
      if (!(err instanceof ArchiveLimitError)) throw err;
      report(violations, rel, err.message);
      return false;
    }
  }
  if (buffer.includes(0)) {
    // Binary content in a file that is not media: reported, and its text is
    // still searched; it does not count as a file scanned as text.
    report(
      violations,
      rel,
      'binary content (NUL byte) in a file that is not a recognised image, font, audio, video or archive file; save it as UTF-8 text'
    );
    scanText(rel, buffer.toString('utf8').replaceAll('\u0000', ''), violations);
    return false;
  }
  const declaredText = ext === '' || textExtensions.has(ext);
  if (!declaredText && !isUtf8(buffer)) {
    report(
      violations,
      rel,
      'content is neither UTF-8 text nor a recognised image, font, audio, video or archive file'
    );
    scanText(rel, buffer.toString('utf8'), violations);
    return false;
  }
  const source = buffer.toString('utf8');
  const before = violations.length;
  scanText(rel, source, violations);
  if (depth > 0 && (ext === '.xml' || ext === '.rels')) {
    // Office XML hides words behind character references (We&#97;ther, also in
    // attributes such as alt text) and splits them across runs
    // (<w:t>Wea</w:t>...<w:t>ther</w:t>). Each derived text is searched only
    // while nothing was found, so one mention is reported once.
    if (violations.length === before) scanText(rel, decodeXmlReferences(source), violations);
    if (violations.length === before) scanText(rel, officeXmlText(source), violations);
  }
  return true;
}

function readHead(file, bytes) {
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(bytes);
    return head.subarray(0, fs.readSync(fd, head, 0, bytes, 0));
  } finally {
    fs.closeSync(fd);
  }
}

// Searches one file on disk. Media is recognised from its first bytes, so a
// large image is never read in full.
function scanFile(file, rel, violations) {
  const name = path.basename(file);
  try {
    if (mediaExtensions.has(extOf(name))) {
      const head = readHead(file, mediaHeadBytes + 1);
      const complete = head.length <= mediaHeadBytes;
      if (isMedia(head.subarray(0, mediaHeadBytes), complete)) return false;
    }
    return scanBuffer(rel, name, fs.readFileSync(file), violations, 0);
  } catch (err) {
    if (err.code === 'ENOENT') return false; // a concurrent run removed the file
    throw err;
  }
}

/**
 * Scan the production game tree under `repoRoot`. Parameterised on the root so a
 * test can plant a mention in a temporary copy.
 *
 * @param {string} repoRoot
 * @returns {{violations: {file: string, line: number, snippet: string}[], filesScanned: number, missing: string[], mode: 'git' | 'walk'}}
 */
export function scanWeatherAndStressDetailed(repoRoot) {
  const violations = [];
  const missing = [];
  const roots = scanRoots.map((r) => path.join(repoRoot, r));
  for (const rel of scanRoots) {
    const full = path.join(repoRoot, rel);
    if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) missing.push(rel);
  }
  const fromGit = gitCandidateFiles(repoRoot, scanRoots);
  const mode = fromGit ? 'git' : 'walk';
  const files = new Set(
    fromGit
      ? fromGit.files
      : walkFiles(roots, {
          skipDir: (name, full) => isSkippedDir(repoRoot, name, full),
          includeFile: (name) => isScannedFile(name),
          includePlantArtifacts: true,
        })
  );
  // A required file inside a scan root is already listed; it is scanned once.
  for (const rel of scanFiles) {
    const full = path.join(repoRoot, rel);
    if (fs.existsSync(full)) files.add(full);
    else missing.push(rel);
  }
  for (const rel of fromGit?.unreadable ?? []) {
    report(violations, rel, 'submodule or nested repository inside a scan root is never scanned');
  }
  for (const link of findSymlinks(repoRoot, roots)) {
    report(
      violations,
      toRel(repoRoot, link),
      'symlink or junction inside a scan root is never scanned'
    );
  }
  let filesScanned = 0;
  for (const file of files) {
    if (scanFile(file, toRel(repoRoot, file), violations)) filesScanned++;
  }
  return { violations, filesScanned, missing, mode };
}

/** Violations only; see scanWeatherAndStressDetailed for completeness data. */
export function scanWeatherAndStress(repoRoot) {
  return scanWeatherAndStressDetailed(repoRoot).violations;
}

function main() {
  const { violations, filesScanned, missing } = scanWeatherAndStressDetailed(defaultRepoRoot);
  if (missing.length > 0 || filesScanned === 0) {
    process.stderr.write(
      `[no-weather-or-stress] FAIL - incomplete scan: ${filesScanned} file(s) scanned; ` +
        `missing required path(s): ${missing.length > 0 ? missing.join(', ') : 'none'}.\n` +
        '  A scan root or file moved. Update scanRoots/scanFiles to the new location.\n'
    );
    process.exit(2);
  }
  if (violations.length === 0) {
    process.stdout.write(
      '[no-weather-or-stress] OK — no weather or stress wording in production game code or content (Equoria-po2ia)\n'
    );
    process.exit(0);
  }
  process.stderr.write(
    `[no-weather-or-stress] FAIL — ${violations.length} mention(s) of weather or stress.\n` +
      '  Owner rulings 2026-10-16 and 2026-10-26, directive 2026-12-07: Equoria has no weather and\n' +
      '  no stress, anywhere. Remove the mention. A comment that cites the ruling should say\n' +
      '  "that measure does not exist" instead of naming it. Tests that assert absence belong in\n' +
      '  __tests__/ or *.test.* files. A line-0 entry is a file the check could not read as text.\n\n'
  );
  for (const v of violations) {
    process.stderr.write(`  ${v.file}:${v.line}  ${v.snippet}\n`);
  }
  process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}

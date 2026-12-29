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
// start; plural "seamstresses"), letters only, with no character inside it,
// not even an invisible one, and never split across tags (a Seamstress split
// across Word runs is flagged: a false alarm costs a reword, a missed banned
// word is not acceptable); it is removed from the line before matching.
// seamStress, SeamStress, SEAMSTRESS, seamstressRate, seamstresstress and
// Seam<soft hyphen>stress are all still flagged. No per-line allowlist
// exists, by design: a line is clean or it is reworded.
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
// - A file with an image, font, audio or video extension is media, and its
//   body is not searched as text, only when its first bytes are a real image,
//   font, audio or video signature, its first 4 KB are not text (no
//   UTF-8/UTF-16 byte-order mark, and not NUL-free valid UTF-8), AND its
//   content after the signature is binary: control bytes (other than tab, line
//   breaks and form feed) make up at least 1/64 of it, and it is not UTF-16
//   text (every other byte NUL). A media-named file that fails any test (code
//   saved as .png, UTF-16 text named .mp3, "ID3..." text named .ogg, Latin-1
//   text after a GIF signature, UTF-16 text after a font signature) is
//   classified like any other file. The content test is decided from the first
//   4 KB when they are binary (all real media); otherwise the whole file is
//   read and tested.
// - The text metadata of a PNG, JPEG or WebP image (by its signature, inside
//   archives too) is searched, because AI art tools write their prompts there:
//   PNG ancillary chunks (tEXt, zTXt and iTXt, inflated when compressed, eXIf,
//   private chunks such as a C2PA manifest), JPEG APPn segments (EXIF, XMP,
//   ICC, IPTC, C2PA) and COM segments, and WebP chunks other than image data
//   (EXIF, XMP, ICCP). Metadata is read as Latin-1 with NUL bytes removed, so
//   UTF-16 EXIF text (XPComment) reads as words. Pixel data is never searched.
//   One forward pass per image; a malformed chunk, or one that runs past the
//   end of the file, ends it. Compressed metadata counts against the archive
//   limits below, and at most 4096 compressed chunks are inflated per top-level
//   file; each limit is reported. NOT searched: font, audio and video metadata
//   (ID3 titles), GIF and AVIF metadata, chunks inside WebP animation frames,
//   data after a PNG IEND or JPEG EOI, and a text body behind a real binary
//   header (a polyglot).
// - A zip container (.docx, .xlsx, .pptx, .odt, .ods, .odp, .zip) is unpacked in
//   memory one entry at a time, and every entry is classified the same way.
//   XML entries (named .xml/.rels, or any text entry that starts with '<',
//   since a package part may have any name) are also searched with character
//   references decoded (strictly, and also as in HTML, where a numeric one
//   needs no ';', since the entry may be HTML or SVG), and with their tags
//   removed, CDATA text kept and
//   the runs of each paragraph joined, so a word split across Word runs (on one
//   line or several, or with whitespace Word does not show between them) is
//   found. Paragraph, heading, cell, row, tab and break elements separate
//   words. Office Open XML text is joined twice, trimmed (edge whitespace of a
//   text element dropped unless it sets xml:space="preserve" itself) and kept
//   (also kept in PowerPoint's a:t and under an inherited preserve), and a
//   word found in either is a finding. A Word part with hidden runs
//   (w:vanish), field codes or deleted text is also searched joined without
//   them, as Word shows it, in both readings. Hidden, white or tiny text is
//   always searched like shown text; and since such text (also a character
//   style, moved-away text, a text box, ODF hidden text, comments and hidden,
//   white or tiny ODF styles) can sit between the shown letters of a word,
//   Word, PowerPoint, Excel and ODF parts are also searched, in both readings,
//   without any text that may be unreadable (simple rules that fail closed),
//   once more with colour never hiding text (light letters on a dark page),
//   and once per run formatting of each paragraph. The derived
//   texts are built in one preallocated buffer no larger than the entry, so
//   their memory is bounded by it. Each entry's name, its
//   comment and extra field (which holds Unicode names), and its local
//   header's name and extra field are searched, as is the archive comment.
//   Small ZIP64 archives are read: data descriptors with 8-byte sizes (an
//   entry whose local header has a ZIP64 extra field), and a ZIP64 end record
//   and locator before the end record. Limits, each reported (fail closed) and
//   never skipped: 16 MB inflated per entry, 64 MB inflated and 4096 entries
//   per top-level file (nested archives included; every directory record
//   counts, folders too, and the end record's count, or its ZIP64 end
//   record's, is checked before the directory is listed), 3 levels of nesting,
//   entries whose compressed data overlap (the zip-bomb pattern), a directory
//   whose entry count, size or position disagrees with its end record (or its
//   ZIP64 end record), that leaves bytes outside every entry (an entry no
//   directory record lists), or data after the end record, and ZIP64 sizes or
//   offsets in the central directory (archives past 4 GB). Memory is bounded
//   per file because inflation stops at the limit. An archive that cannot be
//   read is reported.
// - Anything else is read in full. A NUL byte anywhere is binary content: the
//   file is reported (line 0) and its text is still searched with the NUL
//   bytes removed (which also reads ASCII words in UTF-16 files).
// - A file without NUL bytes whose extension is a listed text type, or that has
//   no extension (Dockerfile, LICENSE, dotfiles), is searched as text. A file
//   of any other type is searched as text when it is valid UTF-8, and reported
//   (and still searched) when it is not.
// - Every text file and text archive entry that is not Office XML is also
//   searched with character references decoded (&#97; &#x61; with any number
//   of leading zeros, and the five named XML entities), because browsers (svg,
//   html), JSX, Markdown and HTML built in code show them as the character.
//   As in HTML, a numeric reference needs no ';' there (We&#97ther).
// - Every text, and every derived text above, is also searched without the
//   characters a reader never sees (Unicode's default ignorable code points:
//   soft hyphen, zero-width space and joiners, word joiner) and the HTML named
//   references to them (&shy;, &ZeroWidthSpace;, ...), so Wea&shy;ther is found.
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
// REPORT SIZE: at most 50 findings are listed per top-level file (archive
// entries included); the rest are counted in one "N more" line-0 entry, so a
// crafted file with millions of matching lines yields a short report. The CLI
// prints at most 200 entries and the total count. Any finding fails the gate.
//
// TIME: the limits above bound memory per file, and the work per file is linear
// in its size and in what its archives and image metadata inflate to, but no
// budget covers the whole run, so time grows with the number of files: each
// crafted 65 KB archive that inflates to 64 MB of hostile references costs
// about 1.4 s. The office readings cost more: a crafted archive of four
// 15.5 MB Word parts, clean but full of hidden, kept-space and light runs, so
// that every reading runs, costs about 8 s; when every paragraph also holds an
// mc:AlternateContent with more than 4 Choices (each read Choice and the
// Fallback is one more set of readings), about 50 s (about 6 s before the
// alternative readings of Equoria-8gl14, 40 s before the colour-shown
// readings of Equoria-mdfje; measured 2026-12-08); when its paragraphs hold
// several of them, up to 25 sets of alternatives are read instead of 5, see
// alternativeSets (measured in the report of Equoria-8gl14). Memory stays under
// 0.25 GB. Such a file has to be made on purpose in a one-person repository,
// and a whole-run time limit would also fail the gate on a large legitimate
// tree, so none is set (Equoria-3vx0w.1 m8).
//
// Exit 0 clean, 1 on violations, 2 on an incomplete scan.

import { spawnSync } from 'node:child_process';
import { isUtf8 } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync, inflateSync } from 'node:zlib';
import { walkFiles } from '../lib/doctrine-scan-patterns.mjs';
import { listPrismaSchemaFiles } from '../lib/prismaSchemaFiles.mjs';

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
export const scanFiles = [
  'packages/database/prisma/schema.prisma',
  'packages/database/prisma/**/*.prisma',
  'frontend/index.html',
];
const prismaSchemaGlob = 'packages/database/prisma/**/*.prisma';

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
// Each signature returns the length of the leading magic bytes it matched (the
// content test starts after them), or null when it does not match. Size fields
// (the RIFF size, an ftyp box size) are content, not magic.
const magic = (h, bytes) => (startsWith(h, bytes) ? bytes.length : null);
const mediaSignatures = [
  (h) => magic(h, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), // PNG
  (h) => magic(h, [0xff, 0xd8, 0xff]), // JPEG
  (h) => magic(h, latin1('GIF87a')) ?? magic(h, latin1('GIF89a')),
  (h) =>
    startsWith(h, latin1('WEBP'), 8) || startsWith(h, latin1('WAVE'), 8)
      ? magic(h, latin1('RIFF'))
      : null,
  (h) => (startsWith(h, latin1('ftyp'), 4) ? 0 : null), // AVIF, MP4, M4A
  (h) => magic(h, [0, 0, 1, 0]), // ICO
  (h) => magic(h, latin1('wOFF')) ?? magic(h, latin1('wOF2')),
  (h) => magic(h, [0, 1, 0, 0]) ?? magic(h, latin1('OTTO')), // TTF, OTF
  (h) => magic(h, latin1('ID3')) ?? (isMp3FrameHeader(h) ? 0 : null), // MP3
  (h) => magic(h, latin1('OggS')),
  (h) => magic(h, [0x1a, 0x45, 0xdf, 0xa3]), // WebM
];
const signatureLength = (h) => {
  for (const matches of mediaSignatures) {
    const length = matches(h);
    if (length !== null) return length;
  }
  return null;
};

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

// A byte text never holds: NUL and the other control characters, except tab,
// line feed, vertical tab, form feed and carriage return.
const isControlByte = (b) => b < 0x09 || (b > 0x0d && b < 0x20) || b === 0x7f;

// Whether the bytes from `from` on are a binary body: control bytes make up at
// least 1/64 of them (compressed media data is about 10% control bytes; text
// with a stray NUL is not binary), and they are not UTF-16 text (every byte at
// one parity NUL, every byte at the other a non-NUL text byte: ASCII and
// Latin-1 words in UTF-16LE or UTF-16BE).
function isBinaryBody(bytes, from) {
  let controls = 0;
  const zeroLane = [true, true];
  const textLane = [true, true];
  for (let i = from; i < bytes.length; i++) {
    const b = bytes[i];
    if (!isControlByte(b)) {
      zeroLane[i & 1] = false;
      continue;
    }
    controls++;
    textLane[i & 1] = false;
    if (b !== 0) zeroLane[i & 1] = false;
  }
  const length = bytes.length - from;
  const utf16 = length >= 2 && ((zeroLane[0] && textLane[1]) || (zeroLane[1] && textLane[0]));
  return length > 0 && controls * 64 >= length && !utf16;
}

// Whether a media-named file is media: true or false, or null when `head` is
// not the whole file and the rest must be read to decide. Media has a media
// signature, a head that is not text, and a binary body after the magic bytes
// (see isBinaryBody). Real media decides from its head, whose first 4 KB are
// already a binary body; a text-like head means the whole file is read.
function mediaVerdict(head, complete) {
  const from = signatureLength(head);
  if (from === null || looksLikeText(head, complete)) return false;
  if (isBinaryBody(head, from)) return true;
  return complete ? false : null;
}

// For a buffer that holds the whole file or archive entry.
function isMedia(buffer) {
  const head = buffer.subarray(0, mediaHeadBytes);
  const verdict = mediaVerdict(head, buffer.length <= mediaHeadBytes);
  if (verdict !== null) return verdict;
  return isBinaryBody(buffer, signatureLength(head));
}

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

// The allowed real word, letters only: no character of any kind inside it,
// visible or not (Seam<soft hyphen>stress and Seam<U+3164>stress are flagged).
const realWordRx = /\b[Ss]eamstress(?:es)?\b/g;

// Characters a reader never sees (soft hyphen, zero-width space and joiners,
// word joiner, byte-order mark, variation selectors: Unicode's default
// ignorable code points).
const ignorable = String.raw`\p{Default_Ignorable_Code_Point}`;

// Text as shown: invisible characters removed, and in HTML the named
// references to them (&shy; also without its ';', as HTML reads it).
const invisibleRx = new RegExp(
  String.raw`${ignorable}|&(?:shy;?|zwn?j;|lrm;|rlm;|ZeroWidthSpace;|Negative(?:VeryThin|Thin|Medium|Thick)Space;|NoBreak;|af;|ApplyFunction;|it;|InvisibleTimes;|ic;|InvisibleComma;)`,
  'gu'
);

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

// The findings of one top-level file (its archive entries included). At most
// maxListedPerFile are kept; the rest are only counted, so a crafted file with
// millions of matching lines costs no memory per match.
const maxListedPerFile = 50;
// The CLI prints at most this many entries.
const maxPrinted = 200;

class FileFindings {
  constructor() {
    this.listed = [];
    this.unlisted = 0;
  }

  get count() {
    return this.listed.length + this.unlisted;
  }

  get full() {
    return this.listed.length >= maxListedPerFile;
  }

  // `snippet` is a string, or a function that builds it (called only when the
  // finding is listed).
  add(file, line, snippet) {
    if (this.full) {
      this.unlisted++;
      return;
    }
    this.listed.push({ file, line, snippet: typeof snippet === 'function' ? snippet() : snippet });
  }

  // Appends the listed findings, and one line-0 entry counting the rest, to
  // the run's violations. Returns the number of findings.
  flushTo(violations, rel) {
    violations.push(...this.listed);
    if (this.unlisted > 0) {
      violations.push({
        file: rel,
        line: 0,
        snippet: `${this.unlisted} more finding(s) in this file are not listed (at most ${maxListedPerFile} are listed per file)`,
      });
    }
    return this.count;
  }
}

function report(findings, file, snippet) {
  findings.add(file, 0, snippet);
}

// Long lines (minified files, XML) show the text around the first match.
function snippetOf(text) {
  const line = text.trim();
  const at = line.length > 120 ? Math.max(0, line.search(bannedRx) - 40) : 0;
  return line.slice(at, at + 120);
}

// Searches text line by line (lines end at \n; a \r before it is part of the
// line and trimmed from the snippet). Only the lines a match falls on are
// sliced, so clean text costs one regex pass and no per-line strings.
function scanText(rel, source, findings) {
  const anyMatch = /stress|weather/gi;
  let match = anyMatch.exec(source);
  let line = 1;
  let lineStart = 0;
  while (match) {
    let lineEnd = source.indexOf('\n', lineStart);
    while (lineEnd !== -1 && lineEnd < match.index) {
      line++;
      lineStart = lineEnd + 1;
      lineEnd = source.indexOf('\n', lineStart);
    }
    if (lineEnd === -1) lineEnd = source.length;
    const text = source.slice(lineStart, lineEnd);
    if (bannedRx.test(text.replace(realWordRx, ''))) {
      findings.add(rel, line, () => snippetOf(text));
    }
    if (lineEnd === source.length) break;
    line++;
    lineStart = lineEnd + 1;
    anyMatch.lastIndex = lineStart;
    match = anyMatch.exec(source);
  }
}

// Thrown when a top-level file's archive limits are used up: the whole file is
// reported and the rest of it is never searched.
class ArchiveLimitError extends Error {}

// Bytes that may hold text in any encoding (zip extra fields, image metadata)
// as searchable text: Latin-1, NUL bytes removed, so ASCII words written as
// UTF-8, Latin-1 or UTF-16 all read as words.
const binaryText = (bytes) => bytes.toString('latin1').replaceAll('\u0000', '');

// Whether a zip extra field holds a ZIP64 record (header 0x0001). An entry
// with one has a data descriptor with 8-byte sizes.
function hasZip64Extra(extra) {
  for (let p = 0; p + 4 <= extra.length; p += 4 + extra.readUInt16LE(p + 2)) {
    if (extra.readUInt16LE(p) === 0x0001) return true;
  }
  return false;
}

// The end of an entry's stored data, with the data descriptor that follows it
// when flag bit 3 is set: CRC and 4-byte sizes (12 bytes), or 8-byte sizes
// when the local header carries a ZIP64 extra field (20 bytes), plus 4 for the
// optional signature.
function storedDataEnd(buffer, flags, dataEnd, zip64) {
  if (!(flags & 8)) return dataEnd;
  const signed = dataEnd + 4 <= buffer.length && buffer.readUInt32LE(dataEnd) === 0x08074b50;
  return dataEnd + (signed ? 4 : 0) + (zip64 ? 20 : 12);
}

// The ZIP64 end record (version 1, 56 bytes) and its 20-byte locator, which sit
// between the central directory and the end record. Returns the record's
// offset and values, or null when there is no locator. A locator that points
// elsewhere, or a record with extensible data, is an error.
function readZip64End(buffer, end) {
  if (end < 20 || buffer.readUInt32LE(end - 20) !== 0x07064b50) return null;
  const at = Number(buffer.readBigUInt64LE(end - 12));
  if (at + 56 > end - 20 || buffer.readUInt32LE(at) !== 0x06064b50) {
    throw new Error('the zip64 locator does not point at a zip64 end record');
  }
  if (buffer.readBigUInt64LE(at + 4) !== 44n || at + 56 !== end - 20) {
    throw new Error(
      'the zip64 end record does not end at its locator (extensible data is not read)'
    );
  }
  return {
    at,
    onDisk: Number(buffer.readBigUInt64LE(at + 24)),
    count: Number(buffer.readBigUInt64LE(at + 32)),
    size: Number(buffer.readBigUInt64LE(at + 40)),
    start: Number(buffer.readBigUInt64LE(at + 48)),
  };
}

// The entries of a zip container as metadata only (nothing is inflated here),
// and its comment, or an Error when the container itself cannot be read. The
// container is unreadable when entries' stored data ranges overlap (several
// directory records sharing one compressed body, the zip-bomb pattern), when
// the directory disagrees with the end record (entry count, size, or position
// right before the end record or its ZIP64 end record), when a ZIP64 end
// record disagrees with the end record, when data follows the end record, and
// when bytes before the directory lie outside every listed entry (a local entry
// no directory record lists, which would never be searched). Each entry keeps
// the text of its headers: its name, its comment and extra field, and its
// local header's name and extra field when they differ. The directory's record
// count is added to the top-level file's `budget` before the records are read;
// past the limit an ArchiveLimitError is thrown (`rel` names the archive).
function listZipEntries(buffer, rel, budget) {
  let end = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('no end-of-central-directory record');
  let count = buffer.readUInt16LE(end + 10);
  let directorySize = buffer.readUInt32LE(end + 12);
  let directoryStart = buffer.readUInt32LE(end + 16);
  if (buffer.readUInt16LE(end + 8) !== count) {
    throw new Error('entry counts in the end record differ');
  }
  const commentLength = buffer.readUInt16LE(end + 20);
  if (end + 22 + commentLength !== buffer.length) throw new Error('data after the end record');
  let directoryEnd = end;
  const zip64 = readZip64End(buffer, end);
  if (zip64) {
    // A field the end record saturates (0xFFFF, 0xFFFFFFFF) is read from the
    // ZIP64 record; any other field must agree with it.
    const agreed = (field, saturated, value) => {
      if (field !== saturated && field !== value) {
        throw new Error('the zip64 end record disagrees with the end record');
      }
      return value;
    };
    if (zip64.onDisk !== zip64.count)
      throw new Error('entry counts in the zip64 end record differ');
    count = agreed(count, 0xffff, zip64.count);
    directorySize = agreed(directorySize, 0xffffffff, zip64.size);
    directoryStart = agreed(directoryStart, 0xffffffff, zip64.start);
    directoryEnd = zip64.at;
  } else if (count === 0xffff || directorySize === 0xffffffff || directoryStart === 0xffffffff) {
    throw new Error('the end record defers to a zip64 end record that is missing');
  }
  if (directoryStart + directorySize !== directoryEnd) {
    throw new Error('central directory does not end at the end record');
  }
  // Every directory record, folders included, counts toward the entry limit,
  // and the count is checked before any record is listed, so a directory of
  // millions of records is never held in memory.
  budget.entries += count;
  if (budget.entries > maxArchiveEntries) {
    throw new ArchiveLimitError(
      `archive passes the ${maxArchiveEntries}-entry limit at ${rel}; its contents are never searched`
    );
  }
  let at = directoryStart;
  const entries = [];
  const ranges = [];
  let allRead = true;
  for (let n = 0; n < count; n++) {
    if (buffer.readUInt32LE(at) !== 0x02014b50) throw new Error('corrupt central directory');
    const flags = buffer.readUInt16LE(at + 8);
    const method = buffer.readUInt16LE(at + 10);
    const size = buffer.readUInt32LE(at + 20);
    const nameEnd = at + 46 + buffer.readUInt16LE(at + 28);
    const extraEnd = nameEnd + buffer.readUInt16LE(at + 30);
    const commentEnd = extraEnd + buffer.readUInt16LE(at + 32);
    const local = buffer.readUInt32LE(at + 42);
    const nameBytes = buffer.subarray(at + 46, nameEnd);
    const name = nameBytes.toString('utf8');
    const extra = buffer.subarray(nameEnd, extraEnd);
    at = commentEnd;
    // Views into the archive, decoded only while the entry is searched, so
    // the headers of all entries are never held as text at once.
    const header = {
      comment: buffer.subarray(extraEnd, commentEnd),
      extra,
      localName: null,
      localExtra: null,
    };
    // A folder entry holds nothing; its headers are still searched.
    const entry = { name, method, folder: name.endsWith('/'), header, error: null, body: null };
    try {
      if (flags & 1) throw new Error('encrypted');
      if (size === 0xffffffff || local === 0xffffffff) {
        throw new Error('zip64 sizes and offsets in the central directory are not read');
      }
      if (buffer.readUInt32LE(local) !== 0x04034b50) throw new Error('corrupt local header');
      const localNameEnd = local + 30 + buffer.readUInt16LE(local + 26);
      const start = localNameEnd + buffer.readUInt16LE(local + 28);
      const localName = buffer.subarray(local + 30, localNameEnd);
      const localExtra = buffer.subarray(localNameEnd, start);
      if (!localName.equals(nameBytes)) header.localName = localName;
      if (!localExtra.equals(extra)) header.localExtra = localExtra;
      entry.body = buffer.subarray(start, start + size);
      if (entry.body.length !== size) throw new Error('truncated');
      ranges.push([local, storedDataEnd(buffer, flags, start + size, hasZip64Extra(localExtra))]);
    } catch (err) {
      entry.error = err.message;
      allRead = false;
    }
    entries.push(entry);
  }
  if (at !== directoryEnd) {
    throw new Error(
      `the end record lists ${count} entries but the central directory holds more or fewer`
    );
  }
  ranges.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i][0] < ranges[i - 1][1]) {
      throw new Error('entries overlap (shared compressed data, a zip-bomb pattern)');
    }
  }
  // Every byte before the directory belongs to a listed entry. Checked only
  // when every entry was located; an entry that was not is reported itself.
  if (allRead) {
    let covered = 0;
    for (const [from, to] of ranges) {
      if (from !== covered) break;
      covered = to;
    }
    if (covered !== directoryStart) {
      throw new Error('bytes before the central directory lie outside every listed entry');
    }
  }
  const comment = buffer.toString('utf8', end + 22, end + 22 + commentLength);
  return { entries, comment };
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
function scanArchive(rel, buffer, findings, depth, budget) {
  let entries;
  let comment;
  try {
    ({ entries, comment } = listZipEntries(buffer, rel, budget));
  } catch (err) {
    if (err instanceof ArchiveLimitError) throw err;
    report(
      findings,
      rel,
      `archive could not be read (${err.message}); its contents are never searched`
    );
    return false;
  }
  scanText(`${rel}!/(archive comment)`, comment, findings);
  for (const entry of entries) {
    const label = `${rel}!/${entry.name}`;
    // A player who opens the archive sees its entry names; tools show the
    // comments and the Unicode names kept in extra fields.
    const { header } = entry;
    scanText(`${label} (entry name)`, entry.name, findings);
    scanText(`${label} (entry comment)`, header.comment.toString('utf8'), findings);
    scanText(`${label} (extra field)`, binaryText(header.extra), findings);
    if (header.localName !== null) {
      scanText(`${label} (local header name)`, header.localName.toString('utf8'), findings);
    }
    if (header.localExtra !== null) {
      scanText(`${label} (local extra field)`, binaryText(header.localExtra), findings);
    }
    if (entry.folder) continue;
    let data;
    try {
      if (entry.error) throw new Error(entry.error);
      data = inflateEntry(entry, budget, label);
    } catch (err) {
      if (err instanceof ArchiveLimitError) throw err;
      report(findings, label, `archive entry could not be read (${err.message})`);
      continue;
    }
    scanBuffer(label, entry.name, data, findings, depth + 1, budget);
  }
  return true;
}

// Text metadata in images. AI art tools write their prompts there (PNG text
// chunks, EXIF, XMP), so it is searched; pixel data never is. Each format is
// read in one forward pass over its chunks or segments, and a chunk that is
// malformed or runs past the end of the file ends the pass. Compressed text is
// inflated within the top-level file's archive limits (16 MB per chunk, 64 MB
// per file, archive entries included), and at most maxMetadataInflations
// compressed chunks are inflated per file; each limit is reported when hit.
const maxMetadataInflations = 4096;
const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const isPng = (h) => startsWith(h, pngSignature);
const isJpeg = (h) => startsWith(h, [0xff, 0xd8, 0xff]);
const isWebp = (h) => startsWith(h, latin1('RIFF')) && startsWith(h, latin1('WEBP'), 8);
const hasImageMetadata = (h) => isPng(h) || isJpeg(h) || isWebp(h);

// The inflated bytes of one zlib-compressed metadata chunk, within the limits.
function inflateMetadata(body, budget, label) {
  budget.inflations++;
  if (budget.inflations > maxMetadataInflations) {
    throw new ArchiveLimitError(
      `file has more than ${maxMetadataInflations} compressed image metadata chunks at ${label}; the rest is never searched`
    );
  }
  const remaining = maxArchiveBytes - budget.bytes;
  const limit = Math.min(maxEntryBytes, remaining);
  const overFile = (cause) =>
    new ArchiveLimitError(
      `file passes the ${maxArchiveBytes / 1048576} MB inflated limit at ${label}; the rest is never searched`,
      { cause }
    );
  if (limit <= 0) throw overFile();
  let data;
  try {
    data = inflateSync(body, { maxOutputLength: limit });
  } catch (err) {
    if (err.code !== 'ERR_BUFFER_TOO_LARGE') throw err;
    if (limit === remaining) throw overFile(err);
    throw new Error(`it passes the ${maxEntryBytes / 1048576} MB inflated limit`, { cause: err });
  }
  budget.bytes += data.length;
  return data;
}

// The compressed text of a zTXt chunk (keyword, NUL, method, text) or of a
// compressed iTXt chunk (keyword, NUL, flag 1, method, language, NUL,
// translated keyword, NUL, text), or null.
function compressedPngText(type, data) {
  const keywordEnd = data.indexOf(0);
  if (keywordEnd < 0) return null;
  if (type === 'zTXt') return data.subarray(keywordEnd + 2);
  if (type !== 'iTXt' || data[keywordEnd + 1] !== 1) return null;
  const languageEnd = data.indexOf(0, keywordEnd + 3);
  const translatedEnd = languageEnd < 0 ? -1 : data.indexOf(0, languageEnd + 1);
  return translatedEnd < 0 ? null : data.subarray(translatedEnd + 1);
}

// PNG: every ancillary chunk (a lowercase first letter: tEXt, zTXt, iTXt,
// eXIf, private chunks such as a C2PA caBX) except APNG frame data (fdAT) is
// searched, compressed text also inflated; the critical chunks (IHDR, PLTE,
// IDAT) are not. The pass ends at IEND.
function scanPngMetadata(rel, buffer, findings, budget) {
  let p = pngSignature.length;
  while (p + 12 <= buffer.length) {
    const type = buffer.toString('latin1', p + 4, p + 8);
    const end = p + 8 + buffer.readUInt32BE(p);
    if (!/^[A-Za-z]{4}$/.test(type) || end + 4 > buffer.length || type === 'IEND') return;
    if (type.charCodeAt(0) >= 97 && type !== 'fdAT') {
      const label = `${rel}!/(PNG ${type} chunk)`;
      const data = buffer.subarray(p + 8, end);
      scanText(label, binaryText(data), findings);
      const compressed = compressedPngText(type, data);
      if (compressed) {
        try {
          const text = binaryText(inflateMetadata(compressed, budget, label));
          scanText(`${rel}!/(PNG ${type} chunk, inflated)`, text, findings);
        } catch (err) {
          if (err instanceof ArchiveLimitError) throw err;
          report(findings, label, `compressed image metadata could not be read (${err.message})`);
        }
      }
    }
    p = end + 4; // the CRC
  }
}

// The next JPEG marker after entropy-coded data, where 0xFF is followed by a
// stuffed 0x00, a restart marker or another 0xFF fill byte.
function nextJpegMarker(buffer, from) {
  let p = from;
  for (;;) {
    const at = buffer.indexOf(0xff, p);
    if (at < 0 || at + 1 >= buffer.length) return buffer.length;
    const next = buffer[at + 1];
    if (next === 0 || (next >= 0xd0 && next <= 0xd7)) p = at + 2;
    else if (next === 0xff) p = at + 1;
    else return at;
  }
}

// JPEG: the APPn segments (JFIF, EXIF, XMP, ICC, Photoshop IPTC, C2PA) and COM
// segments, ahead of the scan or after it, are searched; the coding tables and
// the entropy-coded scan data are not. The pass ends at EOI.
function scanJpegMetadata(rel, buffer, findings) {
  let p = 2;
  while (p + 2 <= buffer.length) {
    if (buffer[p] !== 0xff) return;
    const marker = buffer[p + 1];
    if (marker === 0xff) {
      p++; // a fill byte
      continue;
    }
    if (marker === 0xd9) return;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      p += 2; // a marker without a segment
      continue;
    }
    if (p + 4 > buffer.length) return;
    const end = p + 2 + buffer.readUInt16BE(p + 2);
    if (end < p + 4 || end > buffer.length) return;
    const segment =
      marker === 0xfe ? 'COM' : marker >= 0xe0 && marker <= 0xef ? `APP${marker - 0xe0}` : null;
    if (segment) {
      scanText(
        `${rel}!/(JPEG ${segment} segment)`,
        binaryText(buffer.subarray(p + 4, end)),
        findings
      );
    }
    p = marker === 0xda ? nextJpegMarker(buffer, end) : end;
  }
}

// WebP: every chunk except the image data (VP8, VP8L, ALPH, ANMF frames) is
// searched: EXIF, XMP, ICCP and unknown chunks.
const webpImageChunks = new Set(['VP8 ', 'VP8L', 'ALPH', 'ANMF']);

function scanWebpMetadata(rel, buffer, findings) {
  let p = 12;
  while (p + 8 <= buffer.length) {
    const id = buffer.toString('latin1', p, p + 4);
    const size = buffer.readUInt32LE(p + 4);
    const end = p + 8 + size;
    if (!/^[\x20-\x7e]{4}$/.test(id) || end > buffer.length) return;
    if (!webpImageChunks.has(id)) {
      scanText(
        `${rel}!/(WebP ${id.trimEnd()} chunk)`,
        binaryText(buffer.subarray(p + 8, end)),
        findings
      );
    }
    p = end + (size & 1); // chunks are padded to an even size
  }
}

// Searches the text metadata of a PNG, JPEG or WebP image (by its signature,
// whatever its name). `budget` is null for a top-level image.
function scanImageMetadata(rel, buffer, findings, budget) {
  const scan = (fileBudget) => {
    if (isPng(buffer)) scanPngMetadata(rel, buffer, findings, fileBudget);
    else if (isJpeg(buffer)) scanJpegMetadata(rel, buffer, findings);
    else if (isWebp(buffer)) scanWebpMetadata(rel, buffer, findings);
  };
  if (budget) {
    scan(budget);
    return;
  }
  try {
    scan({ bytes: 0, entries: 0, inflations: 0 });
  } catch (err) {
    if (!(err instanceof ArchiveLimitError)) throw err;
    report(findings, rel, err.message);
  }
}

// Builds a derived text in one preallocated UTF-16 buffer. Every derived text
// is at most as long as its source (a reference, tag or CDATA marker is
// replaced by fewer code units), so the buffer is the source's length and no
// per-match strings or arrays are made: memory stays at a small multiple of
// the entry whatever its content.
class TextWriter {
  constructor(capacity) {
    this.units = new Uint16Array(capacity);
    this.length = 0;
  }

  unit(code) {
    this.units[this.length++] = code;
  }

  // Copies source[from, to), optionally without line breaks and with
  // character references decoded (`lenient`: HTML rules, where a numeric
  // reference needs no ';').
  copy(source, from, to, { decode = false, dropLineBreaks = false, lenient = false } = {}) {
    const units = this.units;
    let n = this.length;
    for (let i = from; i < to; i++) {
      const c = source.charCodeAt(i);
      if (c > 38) {
        units[n++] = c;
        continue;
      }
      if (dropLineBreaks && (c === 10 || c === 13)) continue;
      if (decode && c === 38) {
        const after = parseXmlReference(source, i, to, lenient);
        if (after > 0) {
          const code = referenceCode;
          if (code > 0xffff) {
            units[n++] = 0xd800 + ((code - 0x10000) >> 10);
            units[n++] = 0xdc00 + ((code - 0x10000) & 0x3ff);
          } else {
            units[n++] = code;
          }
          i = after - 1;
          continue;
        }
      }
      units[n++] = c;
    }
    this.length = n;
  }

  toString() {
    return Buffer.from(this.units.buffer, 0, this.length * 2).toString('utf16le');
  }
}

// XML character references (&#97; &#x61;) and the five named entities. Parses
// the reference starting at source[at] (an '&') within source[at, to): any
// number of leading zeros (XML and HTML allow them), then at most 6 hex or 7
// decimal digits. Returns the index after its ';' and leaves the code point in
// referenceCode, or returns -1 (the '&' stays as it is). When `lenient`, a
// numeric reference without its ';' is decoded too, as HTML does
// (We&#97ther), and the index after its digits is returned. Each character is
// read once, so the work is linear.
let referenceCode = 0;

// Whether source[p, to) starts with `name`, by char codes (no allocation).
function hasNameAt(source, p, to, name) {
  if (p + name.length > to) return false;
  for (let i = 0; i < name.length; i++) {
    if (source.charCodeAt(p + i) !== name.charCodeAt(i)) return false;
  }
  return true;
}

// The five named entities (amp, apos, lt, gt, quot): the index after the ';'
// of the one at source[p], leaving its character in referenceCode, or -1.
function parseNamedEntity(source, p, to) {
  switch (source.charCodeAt(p)) {
    case 108: // lt;
    case 103: // gt;
      if (p + 3 > to || source.charCodeAt(p + 1) !== 116 || source.charCodeAt(p + 2) !== 59) {
        return -1;
      }
      referenceCode = source.charCodeAt(p) === 108 ? 60 : 62;
      return p + 3;
    case 97: // amp; apos;
      if (hasNameAt(source, p, to, 'amp;')) {
        referenceCode = 38;
        return p + 4;
      }
      if (hasNameAt(source, p, to, 'apos;')) {
        referenceCode = 39;
        return p + 5;
      }
      return -1;
    case 113: // quot;
      if (!hasNameAt(source, p, to, 'quot;')) return -1;
      referenceCode = 34;
      return p + 5;
    default:
      return -1;
  }
}

function digitValue(c, hex) {
  if (c >= 48 && c <= 57) return c - 48;
  if (!hex) return -1;
  if (c >= 65 && c <= 70) return c - 55;
  if (c >= 97 && c <= 102) return c - 87;
  return -1;
}

function parseXmlReference(source, at, to, lenient = false) {
  let p = at + 1;
  if (source.charCodeAt(p) !== 35) return parseNamedEntity(source, p, to);
  p++;
  const hex = source.charCodeAt(p) === 120 || source.charCodeAt(p) === 88;
  if (hex) p++;
  const digitsStart = p;
  while (p < to && source.charCodeAt(p) === 48) p++;
  const significantStart = p;
  const maxDigits = hex ? 6 : 7;
  let code = 0;
  while (p < to && p - significantStart < maxDigits) {
    const digit = digitValue(source.charCodeAt(p), hex);
    if (digit < 0) break;
    code = code * (hex ? 16 : 10) + digit;
    p++;
  }
  if (p === digitsStart || code > 0x10ffff) return -1;
  referenceCode = code;
  if (p < to && source.charCodeAt(p) === 59) return p + 1;
  // Without its ';': HTML only, and only when no further digit follows.
  if (!lenient || (p < to && digitValue(source.charCodeAt(p), hex) >= 0)) return -1;
  return p;
}

// A numeric reference whose digits are not followed by ';' (or another digit):
// the only place the lenient (HTML) decoding differs from the strict one. It
// may match where neither decodes (a code point past U+10FFFF); that only
// costs a second search.
const looseReferenceRx = /&#(?:[xX][0-9A-Fa-f]+(?![0-9A-Fa-f;])|[0-9]+(?![0-9;]))/;

function decodeXmlReferences(text, lenient = false) {
  if (!text.includes('&')) return text;
  const out = new TextWriter(text.length);
  out.copy(text, 0, text.length, { decode: true, lenient });
  return out.toString();
}

// Office XML as plain text: tags removed, character references decoded, CDATA
// text kept, and the runs of a paragraph joined, so a word split across runs is
// one word again. One pass, linear in the input (a '<' that never closes cannot
// make it backtrack). In Office Open XML (Word, Excel, PowerPoint), text
// outside a text element is not content, and readers differ on which edge
// whitespace of a text element is shown, so the text is read twice and a word
// found in either reading is a finding (fail closed):
// - trimmed (the default): every text gap is trimmed except right after an
//   opening tag that sets xml:space="preserve" itself, so runs a reader may
//   show joined are joined;
// - kept: whitespace inside an element's own text (the gap ends at its
//   closing tag, a comment, a processing instruction or CDATA) is also kept
//   in DrawingML's a:t and under xml:space="preserve" inherited from an
//   ancestor, so a space a reader may show keeps the words apart (Seam stress
//   is not the allowed Seamstress).
// In ODF and other XML, whitespace between elements is real text (ODF shows
// it as a space), so only a gap that is whitespace with a line break
// (pretty-printing) is dropped. Line breaks inside text are removed. The end
// of a paragraph, heading, shared string, row or cell, and a tab, break or
// space element, become a new line, so separate blocks are never joined into
// a false word.
const blockEndTags = new Set([
  'w:p',
  'a:p',
  'text:p',
  'text:h',
  'si',
  'row',
  'c',
  'w:tc',
  'a:tc',
  'table:table-cell',
]);
const breakTags = new Set([
  'w:tab',
  'w:br',
  'w:cr',
  'a:br',
  'text:tab',
  'text:line-break',
  'text:s',
]);
const isTagNameEnd = (c) => c === 32 || c === 9 || c === 10 || c === 13 || c === 47 || c === 62;

// True for whitespace only, with at least one line break.
function isFormattingGap(source, from, to) {
  let lineBreak = false;
  for (let i = from; i < to; i++) {
    const c = source.charCodeAt(i);
    if (c === 10 || c === 13) lineBreak = true;
    else if (c !== 32 && c !== 9) return false;
  }
  return lineBreak;
}

const isXmlSpace = (c) => c === 32 || c === 9 || c === 10 || c === 13;
const preserveSpaceRx = /\sxml:space\s*=\s*(["'])preserve\1/;
const xmlSpaceRx = /\sxml:space\s*=\s*(["'])(preserve|default)\1/;
// Text Word never shows as the document's text: field codes and deleted text.
const unshownTextTags = new Set(['w:instrText', 'w:delText', 'w:delInstrText']);
const hiddenRunTags = new Set(['w:vanish', 'w:specVanish']);
const offValueRx = /\sw:val\s*=\s*(["'])(?:false|0|off)\1/;
// Parts where shownText differs from the joined text.
const hidesTextRx = /<w:(?:vanish|specVanish|instrText|delText|delInstrText)\b/;

// Readable and grouped readings (Equoria-9bi5e). Text a reader may not see
// (hidden, white, 1-point or squeezed text, a character style, moved-away
// text, a text box, an ODF comment or hidden-text field) can sit between the
// shown letters of a word (Wea<white>zz</white>ther shows as Weather). The
// check does not work out what a reader sees; it searches three more
// readings, each in addition to the others, so they only add findings:
// - readable: text that may be unreadable is left out, judged by simple
//   rules that fail closed (any character style, since styles.xml is not
//   read; a light colour; text under 4 points; text squeezed under half its
//   width; a PowerPoint run with no fill or a light, background or mostly
//   transparent one; an ODF style the part does not define or that hides,
//   whitens or shrinks its text; a hidden paragraph mark joins the next
//   paragraph; every attribute is read whole, trimmed, numbers as numbers,
//   and a size or colour that cannot be read counts as hiding);
// - strict ODF: the readable reading that also leaves out text an ODF
//   relative size (style:font-size-rel) shrinks by 8 points or more, and
//   the text outside readable spans of an ODF paragraph whose style
//   (defined in the part) hides it. It is a reading of its own because it leaves out more:
//   letters the readable reading joins may sit in such text;
// - colour shown (Equoria-mdfje): the readable, strict ODF and sized ODF
//   readings (and the readable reading of each mc:AlternateContent
//   alternative) once more with every colour rule switched off (light,
//   background, tinted, faded, picture-filled and unreadable colours show
//   their text; size, squeezing, hiding, styles and no fill still hide it),
//   since light text is what a reader sees on a dark page
//   (<white>Wea</white><tiny>zz</tiny>ther shows as Weather there). They run
//   after every other reading, only in a part where a colour rule may apply;
// - grouped: the text of each paragraph is searched once per run formatting
//   (Word, PowerPoint and Excel run properties without those that cannot
//   hide text, attributes in a fixed order, interned one property at a
//   time and at most maxRunFormatProps per run; the ODF styles a text lies
//   in), so letters shown in one formatting are found whatever hides the text
//   between them. Hiding turned off (w:vanish w:val="false") counts only in
//   a paragraph that names a paragraph style (which may hide the runs around
//   it); elsewhere it shows a run as any run is shown.
// Not covered (styles and themes are not resolved): shown letters in two
// different character styles or ODF styles the part does not define, text
// hidden by shading behind it when the shown letters are formatted two
// ways, a paragraph mark a paragraph style hides, runs hidden by the default
// style around runs that turn hiding off, an ODF paragraph hidden by a style
// the part does not define, and theme colours a custom theme makes light.
// Runs (a PowerPoint field such as a slide number is one too) and the
// property elements that hold their formatting.
const runTags = new Set(['w:r', 'a:r', 'a:fld', 'r']);
const runPropTags = new Set(['w:rPr', 'a:rPr', 'rPr']);
const hidingToggleTags = new Set(['w:vanish', 'w:specVanish', 'w:webHidden']);
// Run properties that change how text looks but never hide it: left out of a
// run's formatting in the grouped reading, with everything inside them. Word,
// then PowerPoint (links, underline, effects, extensions), then Excel (font
// family, character set and theme font scheme). A font name counts: a font
// may draw nothing.
const harmlessRunProps = new Set([
  'w:b',
  'w:bCs',
  'w:i',
  'w:iCs',
  'w:u',
  'w:strike',
  'w:dstrike',
  'w:caps',
  'w:smallCaps',
  'w:lang',
  'w:noProof',
  'w:rtl',
  'w:cs',
  'w:kern',
  'a:hlinkClick',
  'a:hlinkMouseOver',
  'a:rtl',
  'a:extLst',
  'a:uLnTx',
  'a:uLn',
  'a:uFillTx',
  'a:uFill',
  'a:effectLst',
  'b',
  'i',
  'strike',
  'condense',
  'extend',
  'outline',
  'shadow',
  'u',
  'vertAlign',
  'family',
  'charset',
  'scheme',
]);
// Attributes of run properties that never hide text (PowerPoint writes
// lang, dirty and err differently from run to run): left out of a run's
// formatting in the grouped reading.
const harmlessFormatAttributes = new Set([
  'lang',
  'altLang',
  'dirty',
  'err',
  'noProof',
  'smtClean',
  'smtId',
  'bmk',
  'kumimoji',
  'normalizeH',
  'b',
  'i',
  'u',
  'strike',
  'kern',
  'cap',
  'w:hint',
  'pitchFamily',
  'charset',
  'panose',
]);
// Elements whose text a reader does not see inline: moved-away and deleted
// text, text boxes, ODF comments, notes and hidden-text fields.
const unshownContainerTags = new Set([
  'w:moveFrom',
  'w:del',
  'w:txbxContent',
  'office:annotation',
  'text:note-body',
  'text:hidden-text',
  'text:hidden-paragraph',
]);
// ODF elements inside a paragraph that may carry a text style.
const odfInlineTags = new Set(['text:span', 'text:a', 'text:meta', 'text:ruby', 'text:ruby-base']);
const minReadablePoints = 4;
// Grouped reading: the most formatting properties counted in one run. Real
// runs carry a few dozen; a run with more becomes a group of its own and the
// file is reported, so no run can make the reading's memory grow with it.
const maxRunFormatProps = 256;
// Grouped reading: the most differently formatted text pieces (a change of
// formatting starts a new piece) in one paragraph, and the most distinct
// formattings in one part, that a real document has any need for (real
// documents stay far below both). Past either the file is reported. Past the
// paragraph cap no more of its pieces are kept: each of its groups' text is
// judged as it comes (see GroupWords), so the memory a paragraph needs stops
// growing at the cap, and every word the whole grouped text shows is still
// found in up to maxParagraphSegments of its groups. Past the part cap the
// reading goes on exactly as below it (typed arrays, no string or object per
// formatting).
const maxParagraphSegments = 65536;
const maxFormatIds = 262144;
// Attribute values, quoted either way; linear (a value cannot pass a quote).
const attrRx = (name) => new RegExp(String.raw`\s${name}\s*=\s*(?:"([^"]*)"|'([^']*)')`);
const attrValue = (attrs, rx) => {
  const m = rx.exec(attrs);
  return m ? (m[1] ?? m[2]) : null;
};
const styleNameRx = attrRx('[A-Za-z]+:style-name');
const classNamesRx = /\s[A-Za-z]+:class-names\s*=/;
const odfStyleNameRx = attrRx('style:name');
const odfParentRx = attrRx('style:parent-style-name');
// ODF text properties that may hide, whiten, shrink or squeeze text.
const odfFontSizeNames = new Set([
  'fo:font-size',
  'style:font-size-asian',
  'style:font-size-complex',
]);
const odfFontSizeRelNames = new Set([
  'style:font-size-rel',
  'style:font-size-rel-asian',
  'style:font-size-rel-complex',
]);
const lightThemeColors = new Set(['background1', 'background2', 'light1', 'light2']);
const pointsPerUnit = { pt: 1, px: 0.75, pc: 12, in: 72, cm: 72 / 2.54, mm: 72 / 25.4 };
// Strict reading: a relative ODF font size at or below this many points (from
// the usual 12 points down to 4) may make the text unreadable; a smaller
// reduction leaves it readable.
const maxReadableShrinkPoints = -8;
// Fills of PowerPoint text (the colours inside them are the text's colour).
const textFillTags = new Set(['a:solidFill', 'a:gradFill', 'a:pattFill']);
// PowerPoint colours and colour changes judged inside a text fill.
const drawingColorTags = new Set([
  'a:srgbClr',
  'a:sysClr',
  'a:schemeClr',
  'a:prstClr',
  'a:scrgbClr',
  'a:hslClr',
  'a:alpha',
  'a:alphaMod',
  'a:tint',
  'a:lumOff',
]);
// Every scheme colour DrawingML names; any other value cannot be read.
const schemeColors = new Set([
  'bg1',
  'tx1',
  'bg2',
  'tx2',
  'accent1',
  'accent2',
  'accent3',
  'accent4',
  'accent5',
  'accent6',
  'hlink',
  'folHlink',
  'phClr',
  'dk1',
  'lt1',
  'dk2',
  'lt2',
]);
const lightSchemeColors = new Set(['bg1', 'bg2', 'lt1', 'lt2']);
const lightSystemColors = new Set([
  'window',
  'btnHighlight',
  '3dLight',
  'highlightText',
  'menu',
  'infoBk',
]);
const lightPresetColorRx =
  /white|ivory|snow|azure|honeydew|linen|lace|cornsilk|beige|chiffon|mintCream|lavenderBlush|seaShell|lightYellow|lightCyan|silver|gainsboro|lightGr[ae]y|ltGr[ae]y/i;
// Excel's default palette: white, silver and the palest tints.
const lightIndexedColors = new Set([1, 9, 22, 26, 27, 41, 42, 65]);
// Longest size or number value parsed; a longer one fails closed.
const maxSizeLength = 64;

// A value with the XML whitespace around it removed (number, colour and
// enumerated attribute values are read collapsed).
function trimXml(value) {
  let from = 0;
  let to = value.length;
  while (from < to && isXmlSpace(value.charCodeAt(from))) from++;
  while (to > from && isXmlSpace(value.charCodeAt(to - 1))) to--;
  return value.slice(from, to);
}

// A decimal number (an integer, a decimal or one with an exponent, leading
// zeros allowed), or NaN when the trimmed value is not one or is longer than
// any real value. NaN fails closed: it counts as hiding.
function readNumber(value) {
  const text = trimXml(value);
  if (text.length > maxSizeLength) return NaN;
  return /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(text)
    ? Number(text)
    : NaN;
}

// A DrawingML percentage in thousandths of a percent ("50000", or "50%" in
// the strict schema), or NaN.
function readDrawingPercent(value) {
  const text = trimXml(value);
  return text.endsWith('%') ? readNumber(text.slice(0, -1)) * 1000 : readNumber(text);
}

// A non-negative integer (leading zeros allowed), or NaN.
function readIndex(value) {
  const n = readNumber(value);
  return Number.isInteger(n) && n >= 0 ? n : NaN;
}

// A colour a reader may not see on a light page: each of red, green and blue
// at least 0xC0.
function isLightHex(hex) {
  if (!/^[0-9A-Fa-f]{6}$/.test(hex)) return false;
  for (let i = 0; i < 6; i += 2) {
    if (parseInt(hex.slice(i, i + 2), 16) < 0xc0) return false;
  }
  return true;
}

// A six-digit hex colour (trimmed) that is light, or that cannot be read.
function hexHides(value) {
  const hex = trimXml(value);
  return !/^[0-9A-Fa-f]{6}$/.test(hex) || isLightHex(hex);
}

// A number under `limit`; a value that is not a number fails closed.
const isUnder = (n, limit) => !(n >= limit);
// A number at least `limit`; a value that is not a number fails closed.
const isAtLeast = (n, limit) => !(n < limit);

// Every value a tag gives attribute `name` (a malformed tag may repeat one;
// each is judged, so a decoy cannot shadow another).
function attributeValues(attrs, name) {
  const values = [];
  for (const [key, value] of readAttributes(attrs)) if (key === name) values.push(value);
  return values;
}
// Whether any value of attribute `name` hides; a missing one does not.
const anyValueHides = (attrs, name, hides) => attributeValues(attrs, name).some(hides);
// Whether any value of attribute `name` hides; a missing one fails closed.
function requiredValueHides(attrs, name, hides) {
  const values = attributeValues(attrs, name);
  return values.length === 0 || values.some(hides);
}

// Whether a property inside a Word run may make its text unreadable; with
// `colorShows` a colour never does.
function wordPropHides(tagName, attrs, colorShows) {
  switch (tagName) {
    case 'w:vanish':
    case 'w:specVanish':
    case 'w:webHidden':
      return !offValueRx.test(attrs);
    case 'w:rStyle':
    case 'w:fitText':
      return true;
    case 'w:color':
      return (
        !colorShows &&
        (anyValueHides(attrs, 'w:themeColor', (v) => lightThemeColors.has(trimXml(v))) ||
          attributeValues(attrs, 'w:themeTint').length > 0 ||
          anyValueHides(attrs, 'w:val', (v) => trimXml(v) !== 'auto' && hexHides(v)))
      );
    case 'w:sz':
    case 'w:szCs':
      // Half-points.
      return requiredValueHides(attrs, 'w:val', (v) =>
        isUnder(readNumber(v), minReadablePoints * 2)
      );
    case 'w:w':
      // A percentage, written "50" (or "50%" in the strict schema).
      return requiredValueHides(attrs, 'w:val', (v) =>
        isUnder(readNumber(trimXml(v).replace(/%$/, '')), 50)
      );
    default:
      return false;
  }
}

// Whether a PowerPoint colour, or a change to it, inside the text's fill may
// make the text unreadable: a light or background colour, a pale tint or a
// mostly transparent one. A colour or amount that cannot be read fails
// closed.
function drawingColorHides(tagName, attrs) {
  if (!drawingColorTags.has(tagName)) return false;
  switch (tagName) {
    case 'a:srgbClr':
      return requiredValueHides(attrs, 'val', hexHides);
    case 'a:sysClr':
      return (
        requiredValueHides(attrs, 'val', (v) => {
          const name = trimXml(v);
          return lightSystemColors.has(name) || !/^[0-9A-Za-z]+$/.test(name);
        }) || anyValueHides(attrs, 'lastClr', hexHides)
      );
    case 'a:schemeClr':
      return requiredValueHides(attrs, 'val', (v) => {
        const name = trimXml(v);
        return lightSchemeColors.has(name) || !schemeColors.has(name);
      });
    case 'a:prstClr':
      return requiredValueHides(attrs, 'val', (v) => {
        const name = trimXml(v);
        return lightPresetColorRx.test(name) || !/^[A-Za-z]+$/.test(name);
      });
    case 'a:scrgbClr':
      return ['r', 'g', 'b'].every((channel) =>
        requiredValueHides(attrs, channel, (v) => isAtLeast(readDrawingPercent(v), 50000))
      );
    case 'a:hslClr':
      return requiredValueHides(attrs, 'lum', (v) => isAtLeast(readDrawingPercent(v), 75000));
    case 'a:lumOff':
      return requiredValueHides(attrs, 'val', (v) => isAtLeast(readDrawingPercent(v), 75000));
    default:
      // a:alpha, a:alphaMod, a:tint.
      return requiredValueHides(attrs, 'val', (v) => isUnder(readDrawingPercent(v), 25000));
  }
}

// Whether an Excel run colour may be unreadable on a light page: a light RGB
// colour (ARGB), the light theme colours 0 and 2, a light palette colour, or
// a strong tint towards white. A value that cannot be read fails closed.
function sheetColorHides(attrs) {
  return (
    anyValueHides(attrs, 'rgb', (v) => {
      const rgb = trimXml(v);
      return hexHides(rgb.length === 8 ? rgb.slice(2) : rgb);
    }) ||
    anyValueHides(attrs, 'theme', (v) => {
      const theme = readIndex(v);
      return !(theme >= 0) || theme === 0 || theme === 2;
    }) ||
    anyValueHides(attrs, 'indexed', (v) => {
      const index = readIndex(v);
      return !(index >= 0) || lightIndexedColors.has(index);
    }) ||
    anyValueHides(attrs, 'tint', (v) => isAtLeast(readNumber(v), 0.75))
  );
}

// Whether a PowerPoint or Excel run property may make the run's text
// unreadable. `level` is its depth below the run properties (1 for a child)
// and `fill` the child it lies in. With `colorShows` a colour (a fill's
// colour and its changes, a picture fill, an Excel colour) never does; no
// fill (a:noFill) still hides, as nothing is drawn on any page.
function runPropChildHides(tagName, attrs, level, fill, colorShows) {
  if (level === 1) {
    switch (tagName) {
      case 'a:noFill':
        return true;
      case 'a:blipFill':
        return !colorShows;
      case 'sz':
        return requiredValueHides(attrs, 'val', (v) => isUnder(readNumber(v), minReadablePoints));
      case 'color':
        return !colorShows && sheetColorHides(attrs);
      default:
        return false;
    }
  }
  return !colorShows && textFillTags.has(fill) && drawingColorHides(tagName, attrs);
}

// The attributes of a tag as [name, value] pairs, read in one pass (a
// malformed attribute is skipped), so no input can make it backtrack.
function readAttributes(attrs) {
  const pairs = [];
  const n = attrs.length;
  let i = 0;
  while (i < n) {
    while (i < n && (isXmlSpace(attrs.charCodeAt(i)) || attrs.charCodeAt(i) === 47)) i++;
    const nameStart = i;
    while (i < n) {
      const c = attrs.charCodeAt(i);
      if (isXmlSpace(c) || c === 61 || c === 47) break;
      i++;
    }
    const name = attrs.slice(nameStart, i);
    while (i < n && isXmlSpace(attrs.charCodeAt(i))) i++;
    if (i >= n || attrs.charCodeAt(i) !== 61) continue;
    i++;
    while (i < n && isXmlSpace(attrs.charCodeAt(i))) i++;
    const quote = attrs.charCodeAt(i);
    if (quote !== 34 && quote !== 39) continue;
    const end = attrs.indexOf(quote === 34 ? '"' : "'", i + 1);
    if (end < 0) break;
    if (name !== '') pairs.push([name, attrs.slice(i + 1, end)]);
    i = end + 1;
  }
  return pairs;
}

// Grouped: a run property as it counts towards the run's formatting: its
// depth below the run properties, its name and the attributes that may
// matter, in a fixed order, so differences a reader cannot see (attribute
// order, spacing, quotes, lang, dirty) do not split one formatting in two.
// The property element itself (level 0) counts only through its attributes.
function formatToken(tagName, attrs, level) {
  const pairs = readAttributes(attrs)
    .filter(([name]) => !harmlessFormatAttributes.has(name))
    .map(([name, value]) => `${name}=${value}`)
    .sort();
  if (level === 0 && pairs.length === 0) return '';
  return `<${level}${tagName}${pairs.length > 0 ? ` ${pairs.join(' ')}` : ''}>`;
}

// An ODF length or percentage: a number and a unit, or null when the value is
// not one (or is longer than any real size). The value is trimmed first and
// the pattern's parts match disjoint characters, so it cannot backtrack.
function parseOdfLength(value) {
  const text = value.trim();
  if (text.length > maxSizeLength) return null;
  const m = /^(-?[0-9.]+)\s*([a-z%]*)$/i.exec(text);
  return m ? { n: parseFloat(m[1]), unit: m[2].toLowerCase() } : null;
}

// An ODF length or percentage under `points` (or `percent`); a value that is
// not one, or has no known unit, fails closed.
function odfSizeUnder(value, points, percent) {
  const size = parseOdfLength(value);
  if (size === null) return true;
  if (size.unit === '%') return !(size.n >= percent);
  const per = pointsPerUnit[size.unit];
  return per === undefined || !(size.n * per >= points);
}

// A relative ODF font size (style:font-size-rel) that may shrink the text
// past reading: a reduction of 8 points or more (the usual 12 points down to
// 4), or a value that is not a length (fails closed). A smaller reduction
// leaves the text readable.
function odfRelativeSizeShrinks(value) {
  const size = parseOdfLength(value.trim().replace(/^\+/, ''));
  if (size === null) return true;
  const per = pointsPerUnit[size.unit];
  return per === undefined || !(size.n * per > maxReadableShrinkPoints);
}

// Whether ODF text properties hide, whiten, shrink or squeeze the text;
// `strict` also judges relative sizes (style:font-size-rel); with
// `colorShows` a colour never hides. Every attribute is read whole (a value
// inside another attribute is not one), and a colour that cannot be read
// fails closed.
function odfTextPropsHide(attrs, strict, colorShows) {
  for (const [name, value] of readAttributes(attrs)) {
    if (name === 'text:display') {
      if (value !== 'true') return true;
    } else if (name === 'fo:color' && !colorShows) {
      const color = trimXml(value);
      if (!color.startsWith('#') || hexHides(color.slice(1))) return true;
    } else if (odfFontSizeNames.has(name)) {
      if (odfSizeUnder(value, minReadablePoints, 50)) return true;
    } else if (odfFontSizeRelNames.has(name)) {
      if (strict && odfRelativeSizeShrinks(value)) return true;
    } else if (name === 'style:text-scale') {
      if (odfSizeUnder(value, 0, 50)) return true;
    } else if (name === 'style:text-position') {
      // "super 1%": raised or lowered text at a relative height.
      const height = value.trim().split(/\s+/)[1];
      if (height !== undefined && odfSizeUnder(height, 0, 50)) return true;
    }
  }
  return false;
}

// Sized ODF reading: a style's font size, for western, Asian and complex
// text, as `base * m + b` points (m, b pairs; m = 0 when the size is
// absolute), where `base` is the size the style starts from: its parent's,
// when the parent is defined earlier in the part, otherwise the size around
// the text (identity). A size that cannot be read is NaN (unknown); the
// readable rules already hide such text.
const odfSizeScripts = new Map([
  ['fo:font-size', [0, false]],
  ['style:font-size-asian', [1, false]],
  ['style:font-size-complex', [2, false]],
  ['style:font-size-rel', [0, true]],
  ['style:font-size-rel-asian', [1, true]],
  ['style:font-size-rel-complex', [2, true]],
]);
const identityOdfSize = Float64Array.of(1, 0, 1, 0, 1, 0);
const unknownOdfSize = Float64Array.of(NaN, NaN, NaN);

// Applies ODF text properties' sizes, in attribute order, to `size`: an
// absolute size replaces it, a percentage scales it and a relative size adds
// to it.
function applyOdfSizes(size, attrs) {
  for (const [name, value] of readAttributes(attrs)) {
    const script = odfSizeScripts.get(name);
    if (script === undefined) continue;
    const at = script[0] * 2;
    const length = parseOdfLength(script[1] ? value.trim().replace(/^\+/, '') : value);
    const per = length === null ? undefined : pointsPerUnit[length.unit];
    if (length !== null && !script[1] && length.unit === '%') {
      size[at] *= length.n / 100;
      size[at + 1] *= length.n / 100;
    } else if (per === undefined) {
      size[at] = NaN;
      size[at + 1] = NaN;
    } else if (script[1]) {
      size[at + 1] += length.n * per;
    } else {
      size[at] = 0;
      size[at + 1] = length.n * per;
    }
  }
}

// A style's sizes in points on `base` (sizes, NaN where unknown).
function odfSizesOn(size, base) {
  const sizes = new Float64Array(3);
  for (let s = 0; s < 3; s++) {
    const m = size[s * 2];
    sizes[s] = m === 0 ? size[s * 2 + 1] : m * base[s] + size[s * 2 + 1];
  }
  return sizes;
}

// Whether a known size is too small to read.
const odfSizesTooSmall = (sizes) =>
  sizes[0] < minReadablePoints || sizes[1] < minReadablePoints || sizes[2] < minReadablePoints;

// Alternative content (Equoria-8gl14). Office Open XML offers alternatives in
// an mc:AlternateContent: mc:Choice elements and an mc:Fallback. A reader
// shows only one of them: Word the first Choice whose namespaces it
// understands, an older reader the Fallback (nothing when there is none). The
// alternatives it does not show can sit between the shown letters of a word
// (Wea<fallback>zz</fallback>ther shows as Weather in Word). Every reading
// above searches all the alternatives' text; each is also searched with every
// mc:AlternateContent shown its own alternative (the first Choice, the second,
// and so on, or the Fallback), including groups of one paragraph shown
// differently: see alternativeSets for which combinations are read and how
// their number is bounded. These readings only add findings. Elements are matched by local name, whatever
// prefix the markup-compatibility namespace is bound to.
// The most Choices in one mc:AlternateContent read one by one (real parts
// have one); past it the file is reported, and the first ones and the
// Fallback are still read.
const maxAlternativeChoices = 4;
const localNameOf = (tagName) => tagName.slice(tagName.indexOf(':') + 1);

// The most Choices directly inside one mc:AlternateContent of the part, and
// how many mc:AlternateContent it holds, found by walking its tags as
// officeXmlText does.
function countAlternatives(source) {
  const alternateDepths = [];
  const choiceCounts = [];
  let most = 0;
  let groups = 0;
  let depth = 0;
  let at = 0;
  while (at < source.length) {
    const open = source.indexOf('<', at);
    if (open < 0) break;
    if (source.startsWith('<![CDATA[', open)) {
      const cdataEnd = source.indexOf(']]>', open + 9);
      if (cdataEnd < 0) break;
      at = cdataEnd + 3;
      continue;
    }
    const close = source.indexOf('>', open + 1);
    if (close < 0) break;
    at = close + 1;
    const marker = source.charCodeAt(open + 1);
    if (marker === 33 || marker === 63) continue;
    const closing = marker === 47;
    let nameEnd = open + (closing ? 2 : 1);
    const nameStart = nameEnd;
    while (nameEnd < close && !isTagNameEnd(source.charCodeAt(nameEnd))) nameEnd++;
    const local = localNameOf(source.slice(nameStart, nameEnd));
    const empty = !closing && source.charCodeAt(close - 1) === 47;
    if (closing) {
      if (alternateDepths.length > 0 && alternateDepths[alternateDepths.length - 1] === depth) {
        alternateDepths.pop();
        choiceCounts.pop();
      }
      depth--;
      continue;
    }
    const level = empty ? depth + 1 : ++depth;
    const top = alternateDepths.length - 1;
    if (local === 'Choice' && top >= 0 && level === alternateDepths[top] + 1) {
      choiceCounts[top]++;
      if (choiceCounts[top] > most) most = choiceCounts[top];
    }
    if (!empty && local === 'AlternateContent') {
      alternateDepths.push(level);
      choiceCounts.push(0);
      groups++;
    }
  }
  return { most, groups };
}

// The alternatives to show, one set per reading, for a part whose
// mc:AlternateContent have at most `choices` Choices (the most read one by one
// is maxAlternativeChoices) and of which there are `groups`. A reader shows
// each group one alternative of its own, so a word can be split across groups
// shown differently, and showing every group the same way is not enough. Each
// set holds one alternative per position of a window of consecutive groups,
// repeating along the part (see officeXmlText), and the sets together hold
// every combination of the window's alternatives, so any run of that many
// consecutive groups shown Choice or Fallback in any way is read once. The
// window is 3 groups when the groups have a Choice and a Fallback (8 sets),
// otherwise 2 groups (the alternatives squared, at most 25 sets), and no more
// than the part has groups; a part with
// one group, or whose groups have no Choice, needs only one alternative at a
// time, as before. The number of readings is a constant, so the work stays
// linear in the size of the part; a run of more consecutive groups, shown in
// a way no window holds, is not read (cost, not coverage, bounds it).
function alternativeSets(choices, groups) {
  const read = Math.min(choices, maxAlternativeChoices);
  const options = [...Array.from({ length: read }, (_, i) => i), Infinity];
  if (groups < 2) return options;
  const window = Math.min(groups, options.length === 2 ? 3 : 2);
  // The groups all shown the same way come first, as one number each, and
  // the caller reads the mixed ones after every other reading, so a word the
  // readings that existed before is reported where it always was (a search
  // stops at the first reading that finds a word, and the line a finding gets
  // depends on the reading).
  const sets = [...options];
  for (let n = 0; n < options.length ** window; n++) {
    const set = Array.from(
      { length: window },
      (_, k) => options[Math.floor(n / options.length ** k) % options.length]
    );
    if (set.some((option) => option !== set[0])) sets.push(set);
  }
  return sets;
}

// Parts where the readable or grouped reading may differ from the joined one.
const formattedRx =
  /<(?:w:r|w:pPr|w:moveFrom|w:del|w:txbxContent|a:r|a:fld|r|office:annotation)[\s/>]|<text:/;
// Parts where a colour rule of the readable reading may hide text (Word
// w:color, a PowerPoint fill's colour or colour change or a picture fill, an
// Excel colour, ODF fo:color): elsewhere the colour-shown reading is the
// readable one.
const colorRuleRx = new RegExp(
  `<(?:w:color|color|a:blipFill|${[...drawingColorTags].join('|')})[\\s/>]|fo:color`
);

// Office Open XML parts declare a schemas.openxmlformats.org namespace
// (purl.oclc.org/ooxml in the strict form); Word reads nothing as
// WordprocessingML without it.
const isOfficeOpenXml = (source) =>
  source.includes('schemas.openxmlformats.org') || source.includes('purl.oclc.org/ooxml');
// XML whitespace at the edge of a text gap (after '>', before '<', or at either
// end), the only place the trimmed and kept readings can differ.
const edgeSpaceRx = /[ \t\r\n]<|>[ \t\r\n]|^[ \t\r\n]|[ \t\r\n]$/;

// Grouped reading past a paragraph's piece cap (Equoria-wg8tu). A line of the
// grouped text is a paragraph's groups, each group's pieces joined, a space
// between groups; scanText reports it when, without the real words of
// realWordRx, it shows a word of bannedRx. A word never crosses the space
// between groups, so past the cap each group's text is followed on its own,
// in its last wordTail characters, and judged as it comes the way scanText
// would judge it: a stress or weather (any case) is a finding unless it is
// the stress of a whole seamstress or seamstresses. The judgement needs at
// most five characters before a stress and three after it, so 13 suffice.
const wordTail = 13;
const isWordCode = (c) =>
  (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
// Whether w has `word` (lower case ASCII letters) at i in any case, as the
// non-Unicode /i of bannedRx matches it: c | 32 is a lower case letter only
// for that letter and its capital.
function hasWordAt(w, i, word) {
  if (i + word.length > w.length) return false;
  for (let k = 0; k < word.length; k++) {
    if ((w.charCodeAt(i + k) | 32) !== word.charCodeAt(k)) return false;
  }
  return true;
}
// The stress at w[i]: 1 when it is a finding, 0 when it is the stress of a
// whole seamstress or seamstresses (\b[Ss]eamstress(?:es)?\b), -1 when that
// waits on characters after w. `started`: characters of the group's text come
// before w (then i >= 5, so the character before the seamstress is in w).
function stressVerdict(w, i, started, final) {
  if (!w.startsWith('stress', i) || i < 4 || !w.startsWith('eam', i - 3)) return 1;
  const s = w.charCodeAt(i - 4);
  if (s !== 83 && s !== 115) return 1;
  if (i > 4 ? isWordCode(w.charCodeAt(i - 5)) : started) return 1;
  const n = i + 6;
  if (n === w.length) return final ? 0 : -1;
  const c = w.charCodeAt(n);
  if (!isWordCode(c)) return 0;
  if (c !== 101) return 1;
  if (n + 1 === w.length) return final ? 1 : -1;
  if (w.charCodeAt(n + 1) !== 115) return 1;
  if (n + 2 === w.length) return final ? 0 : -1;
  return isWordCode(w.charCodeAt(n + 2)) ? 1 : 0;
}
// Records in `found` each line of w that has a word scanText would report, as
// line * 2, + 1 for a stress (0 for a weather), once per line: `line` is the
// line w starts on, and each line break in w starts the next. The lines only
// grow, so a line already recorded (a word judged again, or a second word on
// it) is left out. w is a group's text from its start, or (`started`) from
// some character after it: then a word starting in w's first five characters
// was judged before, with the characters before it. A stress whose judgement
// waits on later characters is judged again with them, or, when `final` (the
// group's text ends with w), now.
function groupWordsIn(w, started, final, line, found) {
  const from = started ? 5 : 0;
  for (let i = 0; i + 6 <= w.length; i++) {
    if (w.charCodeAt(i) === 10) {
      line++;
      continue;
    }
    if (i < from) continue;
    let stress;
    if (hasWordAt(w, i, 'weather')) stress = 0;
    else if (hasWordAt(w, i, 'stress') && stressVerdict(w, i, started, final) === 1) stress = 1;
    else continue;
    if (found.length === 0 || Math.floor(found[found.length - 1] / 2) < line) {
      found.push(line * 2 + stress);
    }
  }
}
// The line breaks in w[from, to).
function lineBreaksIn(w, from, to) {
  let breaks = 0;
  for (let i = from; i < to; i++) if (w.charCodeAt(i) === 10) breaks++;
  return breaks;
}
// One group's text past the cap, followed as it comes: its last characters,
// and the same without invisible characters (invisibleRx), as the grouped
// text is also searched, each with the lines that show a word (see
// groupWordsIn). Invisible characters are removed from each piece's text as
// it comes, so text that may still become one with the characters after it
// waits, unread, until they settle it: an '&' that may begin an invisible
// reference (&shy;), and a high surrogate, the first half of a character
// above U+FFFF (U+E0001), whose second half may begin the next piece.
class GroupWords {
  constructor() {
    this.text = '';
    this.textStarted = false;
    // The line breaks in the group's text before this.text (and before
    // this.shown below: no line break is invisible, or ever waits).
    this.textLine = 0;
    this.shown = '';
    this.shownStarted = false;
    this.shownLine = 0;
    this.pending = '';
    this.found = [];
    this.shownFound = [];
  }

  // Adds a piece of the group's text (`final`: none follows).
  add(piece, final) {
    const text = this.text + piece;
    groupWordsIn(text, this.textStarted, final, this.textLine, this.found);
    if (text.length > wordTail) {
      this.textLine += lineBreaksIn(text, 0, text.length - wordTail);
      this.text = text.slice(-wordTail);
      this.textStarted = true;
    } else {
      this.text = text;
    }
    let rest = this.pending + piece;
    this.pending = '';
    if (!final) {
      const last = rest.charCodeAt(rest.length - 1);
      if (last >= 0xd800 && last <= 0xdbff) {
        this.pending = rest.slice(-1);
        rest = rest.slice(0, -1);
      } else {
        const amp = rest.lastIndexOf('&');
        if (amp >= 0 && rest.length - amp <= 24 && /^&[A-Za-z]*$/.test(rest.slice(amp))) {
          this.pending = rest.slice(amp);
          rest = rest.slice(0, amp);
        }
      }
    }
    const shown = this.shown + rest.replace(invisibleRx, '');
    groupWordsIn(shown, this.shownStarted, final, this.shownLine, this.shownFound);
    if (shown.length > wordTail) {
      this.shownLine += lineBreaksIn(shown, 0, shown.length - wordTail);
      this.shown = shown.slice(-wordTail);
      this.shownStarted = true;
    } else {
      this.shown = shown;
    }
  }

  // The line breaks in the group's text (all of it once it has ended).
  get lineBreaks() {
    return this.textLine + lineBreaksIn(this.text, 0, this.text.length);
  }
}

// `shownOnly` leaves out the text of runs Word hides (w:vanish, w:specVanish)
// and of field codes and deleted text, which Word does not show between the
// runs around them (Wea<hidden>zz</hidden>ther shows as Weather). The text
// with them is searched too, so this only adds findings. `kept` selects the
// kept reading (see above); the default is the trimmed one. `readable` and
// `grouped` select the readable and grouped readings (see above).
// `onLimit` is called with the reason when the grouped reading meets a run
// with more formatting properties than it counts (see maxRunFormatProps), a
// paragraph with more pieces (maxParagraphSegments) or a part with more
// formattings (maxFormatIds) than a real document needs; past the last two
// the reading is unchanged. `odfSizes` (with `readable`)
// selects the sized ODF reading, which also leaves out text whose size,
// worked out from a base size defined in the part, is too small to read.
// `alternative` (with any of the above) shows only one alternative of every
// mc:AlternateContent: the Choice with that index (from 0), or, past its
// Choices, the Fallback (see maxAlternativeChoices); -1 shows them all. An
// array shows each mc:AlternateContent its own alternative: the n-th one
// shown (in document order, not counting those inside an alternative left
// out) takes the alternative at index n modulo the array's length.
function officeXmlText(
  source,
  {
    kept = false,
    shownOnly = false,
    readable = false,
    grouped = false,
    strictOdf = false,
    odfSizes = false,
    colorShows = false,
    onLimit = null,
    alternative = -1,
    stats = null,
  } = {}
) {
  // Grouped: one separator per extra formatting group, each after a text gap
  // that ends at a tag, so the text never outgrows the entry (+1 for a gap at
  // the end).
  const out = new TextWriter(source.length + 1);
  const asText = { decode: true, dropLineBreaks: true };
  const openXml = isOfficeOpenXml(source);
  // Trimmed reading: the last tag opened an element that sets
  // xml:space="preserve" itself (a CDATA section leaves it as it was).
  let preserve = false;
  // Kept reading: the element the next text gap lies in, when the last tag
  // opened it (null after a closing or empty tag; a comment, processing
  // instruction or CDATA section inside the element leaves it as it was).
  let enclosing = null;
  // Office Open XML: element depth, and the xml:space values set by open
  // elements (depth * 2 + 1 for preserve, + 0 for default), which their
  // descendants inherit.
  let depth = 0;
  const spaces = [];
  // shownOnly: the current run is hidden.
  let hiddenRun = false;
  // Readable and grouped: the depth of the open run (0 outside a run) and of
  // its open property element, and the depth of the open w:pPr.
  let runDepth = 0;
  let propsDepth = 0;
  let pPrDepth = 0;
  // Readable: the current run may be unreadable; the depth of the outermost
  // open element whose text is not shown inline (0 when none); the current
  // paragraph's mark is hidden; the ODF style being defined (and its depth),
  // the styles defined so far and those that hide their text.
  let unreadableRun = false;
  let unshownFrom = 0;
  let markHidden = false;
  // Grouped: the current paragraph names a paragraph style.
  let paraStyled = false;
  let styleName = null;
  let styleDepth = 0;
  const definedStyles = new Set();
  const hidingStyles = new Set();
  // Strict ODF: styles whose own text properties, or a parent's defined
  // earlier in the part, hide their text (an undefined parent does not
  // count: almost every paragraph style inherits from one in styles.xml);
  // and, for each open paragraph or styled span that changes it, its depth
  // and whether its unstyled text is hidden by its paragraph's style.
  const ownHidingStyles = new Set();
  const paraHideDepths = [];
  const paraHides = [];
  const paraHidden = () => paraHides.length > 0 && paraHides[paraHides.length - 1];
  // Sized ODF: each defined style's size (see odfSizeScripts), and, for each
  // open paragraph or shown styled span, its depth and its text's sizes.
  const styleSizes = new Map();
  const sizeDepths = [];
  const sizeValues = [];
  const sizeAround = () =>
    sizeValues.length > 0 ? sizeValues[sizeValues.length - 1] : unknownOdfSize;
  // Readable: the child of the run properties the current property lies in
  // (PowerPoint text fills); grouped: the depth of an open harmless property,
  // whose contents do not count towards the run's formatting (0 when none).
  let propChild = null;
  let harmlessFrom = 0;
  // Alternative: for each open mc:AlternateContent, its depth, the Choices
  // met in it so far and the depth of its open shown alternative (0 when
  // none: its own text, between alternatives, is not shown); and the depth of
  // the outermost open alternative left out (0 when none).
  const alternateDepths = [];
  const alternateChoices = [];
  const alternateShown = [];
  const alternateOwn = [];
  let alternateOrdinal = 0;
  const alternativeOn = Array.isArray(alternative) || alternative >= 0;
  let alternateHiddenFrom = 0;
  const alternateOmitted = () =>
    alternateHiddenFrom > 0 ||
    (alternateShown.length > 0 && alternateShown[alternateShown.length - 1] === 0);
  // Grouped: the current run's formatting as an interned id (0 for none),
  // advanced one property at a time so every key stays one property long;
  // the properties counted in the run; a counter bumped when the formatting
  // changes; the runs that reached the limit (each its own group); for each
  // open element, its depth and the id of the formatting context it sets (0
  // for a paragraph, the parent's id for an element that sets none); and the
  // current paragraph's text segments.
  let runFormat = 0;
  let runFormatCount = 0;
  let runFormatVersion = 0;
  let runsOverLimit = 0;
  const contextDepths = [];
  const contextIds = [];
  let cachedContext = -1;
  let cachedVersion = -1;
  let cachedGroup = 0;
  // Grouped: the paragraph's pieces of text (start and end in `out`, and
  // group; a piece that follows another of its group extends it); while they
  // are rewritten, the pieces in group order and where each group's pieces
  // begin in it. The arrays grow as pieces come. And, for each id, its
  // group's place (from 1) in the paragraph being rewritten (0 otherwise).
  let segmentSlots = 0;
  let segmentStarts = null;
  let segmentEnds = null;
  let segmentGroups = null;
  let sortedSegments = null;
  let groupFirsts = null;
  let groupPlaces = new Int32Array(1024);
  let segmentCount = 0;
  const growSegments = () => {
    const slots = Math.max(64, segmentSlots * 2);
    const grow = (old) => {
      const next = new Int32Array(slots);
      if (old !== null) next.set(old);
      return next;
    };
    segmentStarts = grow(segmentStarts);
    segmentEnds = grow(segmentEnds);
    segmentGroups = grow(segmentGroups);
    sortedSegments = new Int32Array(slots);
    groupFirsts = new Int32Array(slots + 1);
    segmentSlots = slots;
    if (stats !== null && slots > stats.pieceSlots) stats.pieceSlots = slots;
  };
  // Grouped: formattings interned as ids, counted from 1 in the order first
  // met. Each id stands for a pair: a run's formatting so far and its next
  // property, a context and a run's formatting (a group), or a parent context
  // and an element's tag, style and classes; equal pairs of a kind get the
  // same id. Properties and element keys are interned as token numbers; the
  // pairs live in an open-addressing table of typed arrays (a, kind and b
  // packed as b * 3 + kind, then the id; an id of 0 marks a free slot), about
  // 16 bytes a pair rather than a string key each. A part has fewer ids than
  // characters, so b * 3 + 2 stays well inside an Int32.
  const pairOfRun = 0;
  const pairOfGroup = 1;
  const pairOfContext = 2;
  const tokenIds = new Map();
  let lastFormatId = 0;
  let pairMask = -1;
  let pairKeys = null;
  let pairIds = null;
  const tokenId = (token) => {
    let id = tokenIds.get(token);
    if (id === undefined) {
      id = tokenIds.size + 1;
      tokenIds.set(token, id);
    }
    return id;
  };
  // A fresh id. Past maxFormatIds the file is reported (once); ids still
  // come exactly as below it.
  const newFormatId = () => {
    lastFormatId++;
    if (lastFormatId === maxFormatIds + 1 && onLimit !== null) {
      onLimit(
        `the part has more than ${maxFormatIds} distinct run formattings; words split across its runs cannot be judged, so simplify its formatting`
      );
    }
    return lastFormatId;
  };
  // The slot of pair (a, key), or the free slot where it belongs.
  const pairSlot = (a, key) => {
    let h = Math.imul(a, 0x9e3779b1) ^ key;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    let slot = (h ^ (h >>> 16)) & pairMask;
    while (pairIds[slot] !== 0 && (pairKeys[slot * 2] !== a || pairKeys[slot * 2 + 1] !== key)) {
      slot = (slot + 1) & pairMask;
    }
    return slot;
  };
  // Doubles the table (kept at most three quarters full).
  const growPairs = () => {
    const oldKeys = pairKeys;
    const oldIds = pairIds;
    const slots = oldIds === null ? 1024 : oldIds.length * 2;
    pairMask = slots - 1;
    pairKeys = new Int32Array(slots * 2);
    pairIds = new Int32Array(slots);
    if (oldIds === null) return;
    for (let i = 0; i < oldIds.length; i++) {
      if (oldIds[i] === 0) continue;
      const slot = pairSlot(oldKeys[i * 2], oldKeys[i * 2 + 1]);
      pairKeys[slot * 2] = oldKeys[i * 2];
      pairKeys[slot * 2 + 1] = oldKeys[i * 2 + 1];
      pairIds[slot] = oldIds[i];
    }
  };
  const formatId = (a, kind, b) => {
    if (pairIds === null || (lastFormatId + 1) * 4 > pairIds.length * 3) growPairs();
    const key = b * 3 + kind;
    const slot = pairSlot(a, key);
    if (pairIds[slot] === 0) {
      pairKeys[slot * 2] = a;
      pairKeys[slot * 2 + 1] = key;
      pairIds[slot] = newFormatId();
    }
    return pairIds[slot];
  };
  const currentGroup = () => {
    const context = contextIds.length > 0 ? contextIds[contextIds.length - 1] : 0;
    if (context !== cachedContext || runFormatVersion !== cachedVersion) {
      cachedContext = context;
      cachedVersion = runFormatVersion;
      // Outside any context the run's own id is its group: no other group
      // has that id (each id stands for one pair).
      if (runFormat === 0) cachedGroup = context;
      else if (context === 0) cachedGroup = runFormat;
      else cachedGroup = formatId(context, pairOfGroup, runFormat);
    }
    return cachedGroup;
  };
  // Grouped: a run starts or ends with no formatting.
  const resetRunFormat = () => {
    if (runFormat !== 0) runFormatVersion++;
    runFormat = 0;
    runFormatCount = 0;
  };
  // Grouped: one more property of the run's formatting. Past the limit the
  // run becomes a group of its own (never joined to another run) and the
  // file is reported, so the reading fails closed in bounded memory.
  const addRunFormat = (token) => {
    runFormatCount++;
    if (runFormatCount <= maxRunFormatProps) {
      runFormat = formatId(runFormat, pairOfRun, tokenId(token));
      runFormatVersion++;
    } else if (runFormatCount === maxRunFormatProps + 1) {
      // A formatting no other run has.
      runsOverLimit++;
      runFormat = newFormatId();
      runFormatVersion++;
      if (runsOverLimit === 1 && onLimit !== null) {
        onLimit(
          `a run carries more than ${maxRunFormatProps} formatting properties; words split across its runs cannot be judged, so simplify its formatting`
        );
      }
    }
  };
  // Grouped, past the cap: the current paragraph's groups (by id, at most
  // maxParagraphSegments of them, in order of first appearance) and their
  // text so far (see GroupWords), and where the paragraph's text starts.
  let groupWords = null;
  let cappedFrom = 0;
  const pieceText = (from, to) =>
    Buffer.from(out.units.buffer, from * 2, (to - from) * 2).toString('utf16le');
  // Past the cap: a piece of a group's text, judged with the group's text
  // before it.
  const judgePiece = (group, from, to) => {
    let words = groupWords.get(group);
    if (words === undefined) {
      // A group past the most followed is not judged (the cap is reported).
      if (groupWords.size >= maxParagraphSegments) return;
      words = new GroupWords();
      groupWords.set(group, words);
    }
    words.add(pieceText(from, to), false);
  };
  // Grouped: text written since `from` belongs to the current group. A
  // paragraph with more pieces than maxParagraphSegments is reported (once),
  // and no more of its pieces are kept: they stay in document order until
  // the paragraph ends (see endCapped), and each group's text is judged as it
  // comes instead (see GroupWords), the pieces kept so far first.
  const addSegment = (from) => {
    if (!grouped || out.length === from) return;
    const group = currentGroup();
    if (groupWords !== null) {
      judgePiece(group, from, out.length);
      return;
    }
    const last = segmentCount - 1;
    if (last >= 0 && segmentGroups[last] === group && segmentEnds[last] === from) {
      segmentEnds[last] = out.length;
      return;
    }
    if (segmentCount === maxParagraphSegments) {
      if (onLimit !== null) {
        onLimit(
          `a paragraph has more than ${maxParagraphSegments} differently formatted text pieces; words split across them cannot be judged, so simplify its formatting`
        );
      }
      groupWords = new Map();
      cappedFrom = segmentStarts[0];
      for (let i = 0; i < segmentCount; i++) {
        judgePiece(segmentGroups[i], segmentStarts[i], segmentEnds[i]);
      }
      segmentCount = 0;
      judgePiece(group, from, out.length);
      return;
    }
    if (segmentCount === segmentSlots) growSegments();
    segmentStarts[segmentCount] = from;
    segmentEnds[segmentCount] = out.length;
    segmentGroups[segmentCount] = group;
    segmentCount++;
  };
  // Grouped, past the cap, at the paragraph's end: each group's text ends, so
  // a word waiting on what follows it is judged. The paragraph's text is then
  // rewritten as the lines its grouped text has (its line breaks, the same
  // number in any order), each holding only the word the grouped text shows
  // on it, if any: a group's lines follow the line breaks of the groups
  // before it. A word only the text without invisible characters shows is
  // written with a soft hyphen after its first letter, so only that search
  // reports it (the text with them is searched first, and then only while it
  // shows no word anywhere). So every line the grouped text is reported on is
  // reported. What is written is never longer than the text it replaces: a
  // line holds the letters of its word, and, when only the text without
  // invisible characters shows it, an invisible character more.
  const endCapped = () => {
    const textLines = [];
    const shownLines = [];
    const take = (lines, found, first) => {
      for (const code of found) {
        const line = first + Math.floor(code / 2);
        if (lines.length === 0 || Math.floor(lines[lines.length - 1] / 2) < line) {
          lines.push(line * 2 + (code % 2));
        }
      }
    };
    let first = 0;
    for (const words of groupWords.values()) {
      words.add('', true);
      take(textLines, words.found, first);
      take(shownLines, words.shownFound, first);
      first += words.lineBreaks;
    }
    const units = out.units;
    let breaks = 0;
    for (let i = cappedFrom; i < out.length; i++) if (units[i] === 10) breaks++;
    let at = cappedFrom;
    const write = (code, hidden) => {
      const word = code % 2 === 1 ? 'stress' : 'weather';
      units[at++] = word.charCodeAt(0);
      if (hidden) units[at++] = 0xad;
      for (let k = 1; k < word.length; k++) units[at++] = word.charCodeAt(k);
    };
    let t = 0;
    let s = 0;
    for (let line = 0; ; line++) {
      const textWord = t < textLines.length && Math.floor(textLines[t] / 2) === line;
      const shownWord = s < shownLines.length && Math.floor(shownLines[s] / 2) === line;
      if (textWord) write(textLines[t], false);
      else if (shownWord) write(shownLines[s], true);
      if (textWord) t++;
      if (shownWord) s++;
      if (line === breaks) break;
      units[at++] = 10;
    }
    out.length = at;
    groupWords = null;
  };
  // Grouped: rewrites the paragraph's text one group after another (in the
  // order each first appears), a space between groups. The pieces are put in
  // order by counting, and the text is copied once.
  const flushGroups = () => {
    if (groupWords !== null) {
      endCapped();
      return;
    }
    const count = segmentCount;
    segmentCount = 0;
    if (count === 0) return;
    // groupPlaces is all 0 between rewrites, so a larger one needs no copy.
    if (groupPlaces.length <= lastFormatId) {
      groupPlaces = new Int32Array(Math.max(groupPlaces.length * 2, lastFormatId + 1));
    }
    // Each piece's group becomes its group's place (from 0), in order of
    // first appearance; sortedSegments lists each group's id meanwhile, so
    // the places can be cleared.
    let groups = 0;
    for (let i = 0; i < count; i++) {
      const group = segmentGroups[i];
      let place = groupPlaces[group];
      if (place === 0) {
        place = ++groups;
        groupPlaces[group] = place;
        sortedSegments[place - 1] = group;
      }
      segmentGroups[i] = place - 1;
    }
    for (let g = 0; g < groups; g++) groupPlaces[sortedSegments[g]] = 0;
    if (groups === 1) return;
    const segmentOrder = segmentGroups;
    groupFirsts.fill(0, 0, groups + 1);
    for (let i = 0; i < count; i++) groupFirsts[segmentOrder[i] + 1]++;
    for (let g = 0; g < groups; g++) groupFirsts[g + 1] += groupFirsts[g];
    for (let i = 0; i < count; i++) sortedSegments[groupFirsts[segmentOrder[i]]++] = i;
    const start = segmentStarts[0];
    const copy = out.units.slice(start, out.length);
    const units = out.units;
    let at = start;
    for (let j = 0; j < count; j++) {
      const i = sortedSegments[j];
      if (j > 0 && segmentOrder[i] !== segmentOrder[sortedSegments[j - 1]]) units[at++] = 32;
      for (let k = segmentStarts[i] - start, end = segmentEnds[i] - start; k < end; k++) {
        units[at++] = copy[k];
      }
    }
    out.length = at;
  };
  const omitted = () =>
    (shownOnly && (hiddenRun || unshownTextTags.has(enclosing))) ||
    (readable &&
      (unreadableRun || unshownFrom > 0 || unshownTextTags.has(enclosing) || paraHidden())) ||
    (alternativeOn && alternateOmitted());
  let at = 0;
  while (at < source.length) {
    const open = source.indexOf('<', at);
    const textEnd = open < 0 ? source.length : open;
    const mark = out.length;
    if (omitted()) {
      // Not shown: left out.
    } else if (openXml) {
      let keep = preserve;
      if (kept) {
        // Kept reading: whitespace in an element's own text (the gap ends at
        // its closing tag, a comment, a processing instruction or CDATA, never
        // at a child element) is kept in DrawingML a:t, and under
        // xml:space="preserve" set on the element or an ancestor. Whitespace
        // between elements is never content.
        const next = open < 0 ? 47 : source.charCodeAt(open + 1);
        const ownText = enclosing !== null && (next === 47 || next === 33 || next === 63);
        keep =
          ownText &&
          (enclosing === 'a:t' || (spaces.length > 0 && (spaces[spaces.length - 1] & 1) === 1));
      }
      let from = at;
      let to = textEnd;
      if (!keep) {
        while (from < to && isXmlSpace(source.charCodeAt(from))) from++;
        while (to > from && isXmlSpace(source.charCodeAt(to - 1))) to--;
      }
      out.copy(source, from, to, asText);
    } else if (!isFormattingGap(source, at, textEnd)) {
      out.copy(source, at, textEnd, asText);
    }
    addSegment(mark);
    if (open < 0) break;
    if (source.startsWith('<![CDATA[', open)) {
      const cdataEnd = source.indexOf(']]>', open + 9);
      // CDATA text is literal: kept without decoding. An unclosed CDATA
      // section runs to the end.
      const textStop = cdataEnd < 0 ? source.length : cdataEnd;
      if (!omitted()) {
        const cdataMark = out.length;
        out.copy(source, open + 9, textStop, { dropLineBreaks: true });
        addSegment(cdataMark);
      }
      if (cdataEnd < 0) break;
      at = cdataEnd + 3;
      continue;
    }
    const close = source.indexOf('>', open + 1);
    if (close < 0) {
      // An unclosed '<': the rest is searched as text.
      const restMark = out.length;
      out.copy(source, open, source.length, asText);
      addSegment(restMark);
      break;
    }
    at = close + 1;
    const marker = source.charCodeAt(open + 1);
    const closing = marker === 47;
    let nameEnd = open + (closing ? 2 : 1);
    const nameStart = nameEnd;
    while (nameEnd < close && !isTagNameEnd(source.charCodeAt(nameEnd))) nameEnd++;
    const tagName = source.slice(nameStart, nameEnd);
    const empty = !closing && source.charCodeAt(close - 1) === 47;
    if ((closing && blockEndTags.has(tagName)) || (empty && breakTags.has(tagName))) {
      // Readable: a break in unshown text, and the end of a paragraph whose
      // mark is hidden, join the text around them, as Word shows it.
      // Alternative: so do a break and a block end in an alternative left
      // out.
      const joined =
        (readable &&
          (unreadableRun ||
            unshownFrom > 0 ||
            (closing && tagName === 'w:p' && markHidden) ||
            (empty && paraHidden()))) ||
        (alternativeOn && alternateOmitted());
      if (!joined) {
        flushGroups();
        out.unit(10);
      }
    }
    // Trimmed reading: every tag sets `preserve`, as the check always has.
    preserve = openXml && !closing && !empty && preserveSpaceRx.test(source.slice(nameEnd, close));
    // A comment, declaration or processing instruction opens no element and
    // leaves the element the text lies in as it was.
    if (marker === 33 || marker === 63) continue;
    if (shownOnly) {
      if (tagName === 'w:r' && !empty) hiddenRun = false;
      else if (!closing && hiddenRunTags.has(tagName)) {
        hiddenRun = !offValueRx.test(source.slice(nameEnd, close));
      }
    }
    if (closing) {
      if (spaces.length > 0 && spaces[spaces.length - 1] >> 1 === depth) spaces.pop();
      depth--;
      enclosing = null;
    } else if (empty) {
      enclosing = null;
    } else {
      depth++;
      enclosing = tagName;
      if (openXml) {
        const space = xmlSpaceRx.exec(source.slice(nameEnd, close));
        if (space) spaces.push(depth * 2 + (space[2] === 'preserve' ? 1 : 0));
      }
    }
    // The depth of the element this tag opens, closes or is.
    const level = closing || empty ? depth + 1 : depth;
    if (alternativeOn) {
      const top = alternateDepths.length - 1;
      if (closing) {
        if (level === alternateHiddenFrom) alternateHiddenFrom = 0;
        if (top >= 0 && alternateShown[top] === level) alternateShown[top] = 0;
        if (top >= 0 && alternateDepths[top] === level) {
          alternateDepths.pop();
          alternateChoices.pop();
          alternateShown.pop();
          alternateOwn.pop();
        }
      } else {
        const local = localNameOf(tagName);
        if (top >= 0 && level === alternateDepths[top] + 1) {
          // A child of the open mc:AlternateContent: the alternative this
          // reading shows, or one it leaves out (any other child too).
          let shown = false;
          if (local === 'Choice') {
            shown = alternateChoices[top] === alternateOwn[top];
            alternateChoices[top]++;
          } else if (local === 'Fallback') {
            shown = alternateOwn[top] >= alternateChoices[top];
          }
          if (!empty) {
            if (shown) alternateShown[top] = level;
            else if (alternateHiddenFrom === 0) alternateHiddenFrom = level;
          }
        }
        if (!empty && local === 'AlternateContent') {
          // The alternative this group shows: its own when each shows one
          // of its own, counting only the groups a reader shows.
          alternateOwn.push(
            Array.isArray(alternative)
              ? alternative[(alternateOmitted() ? 0 : alternateOrdinal++) % alternative.length]
              : alternative
          );
          alternateDepths.push(level);
          alternateChoices.push(0);
          alternateShown.push(0);
        }
      }
    }
    if (!readable && !grouped) continue;
    if (closing) {
      if (level === runDepth) {
        runDepth = 0;
        unreadableRun = false;
        resetRunFormat();
      }
      if (level === propsDepth) propsDepth = 0;
      if (level === harmlessFrom) harmlessFrom = 0;
      if (level === pPrDepth) pPrDepth = 0;
      if (paraHideDepths.length > 0 && paraHideDepths[paraHideDepths.length - 1] === level) {
        paraHideDepths.pop();
        paraHides.pop();
      }
      if (level === styleDepth) {
        styleDepth = 0;
        styleName = null;
      }
      if (level === unshownFrom) unshownFrom = 0;
      if (sizeDepths.length > 0 && sizeDepths[sizeDepths.length - 1] === level) {
        sizeDepths.pop();
        sizeValues.pop();
      }
      if (contextDepths.length > 0 && contextDepths[contextDepths.length - 1] === level) {
        contextDepths.pop();
        contextIds.pop();
      }
      continue;
    }
    const attrs = source.slice(nameEnd, close);
    if (readable) {
      if (tagName === 'style:style') {
        // An ODF style hides when its text properties do, or when its parent
        // style hides or is not defined before it.
        const name = attrValue(attrs, odfStyleNameRx);
        if (name !== null) {
          definedStyles.add(name);
          const parent = attrValue(attrs, odfParentRx);
          if (parent !== null && (hidingStyles.has(parent) || !definedStyles.has(parent))) {
            hidingStyles.add(name);
          }
          if (parent !== null && ownHidingStyles.has(parent)) ownHidingStyles.add(name);
          if (odfSizes) {
            const inherited = parent !== null ? styleSizes.get(parent) : undefined;
            styleSizes.set(name, (inherited ?? identityOdfSize).slice());
          }
          if (!empty) {
            styleName = name;
            styleDepth = level;
          }
        }
      } else if (
        tagName === 'style:text-properties' &&
        styleName !== null &&
        odfTextPropsHide(attrs, strictOdf, colorShows)
      ) {
        hidingStyles.add(styleName);
        ownHidingStyles.add(styleName);
      }
      if (odfSizes && tagName === 'style:text-properties' && styleName !== null) {
        // Sized: a style whose size, worked out from its parents in the
        // part, is too small to read hides its text like a tiny size does.
        const size = styleSizes.get(styleName);
        if (size !== undefined) {
          applyOdfSizes(size, attrs);
          if (odfSizesTooSmall(odfSizesOn(size, unknownOdfSize))) {
            hidingStyles.add(styleName);
            ownHidingStyles.add(styleName);
          }
        }
      }
    }
    if (runDepth > 0 && level > runDepth) {
      if (propsDepth > 0 && level > propsDepth) {
        const below = level - propsDepth;
        if (below === 1) propChild = tagName;
        // Hiding turned off (w:vanish w:val="false") shows the run; it
        // matters only where a paragraph style may hide the other runs.
        const shownToggle = hidingToggleTags.has(tagName) && offValueRx.test(attrs);
        if (grouped && harmlessFrom === 0) {
          if (harmlessRunProps.has(tagName)) {
            if (!empty) harmlessFrom = level;
          } else if (!(shownToggle && !paraStyled)) {
            addRunFormat(formatToken(tagName, attrs, below));
          }
        }
        if (readable && runPropChildHides(tagName, attrs, below, propChild, colorShows)) {
          unreadableRun = true;
        }
      } else if (runPropTags.has(tagName)) {
        // PowerPoint keeps run formatting in attributes of a:rPr, the size
        // in hundredths of a point.
        if (grouped && tagName !== 'w:rPr') {
          const token = formatToken(tagName, attrs, 0);
          if (token !== '') addRunFormat(token);
        }
        if (readable && tagName === 'a:rPr') {
          if (anyValueHides(attrs, 'sz', (v) => isUnder(readNumber(v), minReadablePoints * 100))) {
            unreadableRun = true;
          }
        }
        if (!empty) {
          propsDepth = level;
          propChild = null;
          harmlessFrom = 0;
        }
      }
      if (readable && wordPropHides(tagName, attrs, colorShows)) unreadableRun = true;
    } else if (pPrDepth > 0 && level > pPrDepth) {
      if (readable && hiddenRunTags.has(tagName) && !offValueRx.test(attrs)) markHidden = true;
      if (tagName === 'w:pStyle') paraStyled = true;
    }
    if (empty) continue;
    if (runTags.has(tagName)) {
      runDepth = level;
      propsDepth = 0;
      unreadableRun = false;
      resetRunFormat();
    } else if (tagName === 'w:pPr') {
      pPrDepth = level;
    } else if (tagName === 'w:p') {
      markHidden = false;
      paraStyled = false;
    }
    // A styled ODF element inside a paragraph (its style may hide its text),
    // and an element whose text is not shown inline.
    const unshownTag = unshownContainerTags.has(tagName);
    const styled =
      odfInlineTags.has(tagName) && (styleNameRx.test(attrs) || classNamesRx.test(attrs));
    if (readable && unshownFrom === 0) {
      if (unshownTag) unshownFrom = level;
      else if (styled) {
        const name = attrValue(attrs, styleNameRx);
        if (
          classNamesRx.test(attrs) ||
          name === null ||
          hidingStyles.has(name) ||
          !definedStyles.has(name)
        ) {
          unshownFrom = level;
        } else {
          // Sized: the span's text size, on the size around it.
          const sizes = odfSizes
            ? odfSizesOn(styleSizes.get(name) ?? identityOdfSize, sizeAround())
            : null;
          if (sizes !== null && odfSizesTooSmall(sizes)) {
            unshownFrom = level;
          } else {
            if (paraHidden()) {
              // A readable span in a hidden paragraph shows its text (its
              // style may turn display back on).
              paraHideDepths.push(level);
              paraHides.push(false);
            }
            if (sizes !== null) {
              sizeDepths.push(level);
              sizeValues.push(sizes);
            }
          }
        }
      }
    }
    if (odfSizes && (tagName === 'text:p' || tagName === 'text:h')) {
      // Sized: a paragraph's text starts at its style's size when that is
      // known in the part (a paragraph does not take the size around it). A
      // self-closing paragraph never gets here (empty tags stop above), so
      // every entry pushed is popped at its closing tag.
      const name = attrValue(attrs, styleNameRx);
      const size = name !== null ? styleSizes.get(name) : undefined;
      sizeDepths.push(level);
      sizeValues.push(size !== undefined ? odfSizesOn(size, unknownOdfSize) : unknownOdfSize);
    }
    if (strictOdf && (tagName === 'text:p' || tagName === 'text:h') && !paraHidden()) {
      // An ODF paragraph whose style hides its text: text outside a readable
      // span is left out (a paragraph inside it stays hidden).
      const name = attrValue(attrs, styleNameRx);
      if (name !== null && ownHidingStyles.has(name)) {
        paraHideDepths.push(level);
        paraHides.push(true);
      }
    }
    if (grouped) {
      const parent = contextIds.length > 0 ? contextIds[contextIds.length - 1] : 0;
      let id = parent;
      if (blockEndTags.has(tagName)) id = 0;
      else if (unshownTag) id = formatId(parent, pairOfContext, tokenId(tagName));
      else if (styled) {
        const name = attrValue(attrs, styleNameRx) ?? '';
        const key = `${tagName} ${name} ${classNamesRx.test(attrs) ? attrs : ''}`;
        id = formatId(parent, pairOfContext, tokenId(key));
      }
      contextDepths.push(level);
      contextIds.push(id);
    }
  }
  flushGroups();
  return out.toString();
}

// Classifies one file's (or archive entry's) bytes and searches them. Returns
// true when the content was read as text. `budget` carries the archive limits
// of the top-level file being searched.
function scanBuffer(rel, name, buffer, findings, depth, budget = null) {
  const ext = extOf(name);
  if (mediaExtensions.has(ext) && isMedia(buffer)) {
    scanImageMetadata(rel, buffer, findings, budget);
    return false;
  }
  if (archiveExtensions.has(ext) && startsWith(buffer, latin1('PK'))) {
    if (depth >= maxArchiveDepth) {
      report(
        findings,
        rel,
        `archive nested more than ${maxArchiveDepth} levels deep; its contents are never searched`
      );
      return false;
    }
    if (budget) return scanArchive(rel, buffer, findings, depth, budget);
    try {
      return scanArchive(rel, buffer, findings, depth, { bytes: 0, entries: 0, inflations: 0 });
    } catch (err) {
      if (!(err instanceof ArchiveLimitError)) throw err;
      report(findings, rel, err.message);
      return false;
    }
  }
  if (buffer.includes(0)) {
    // Binary content in a file that is not media: reported, and its text is
    // still searched; it does not count as a file scanned as text.
    report(
      findings,
      rel,
      'binary content (NUL byte) in a file that is not a recognised image, font, audio, video or archive file; save it as UTF-8 text'
    );
    scanText(rel, buffer.toString('utf8').replaceAll('\u0000', ''), findings);
    return false;
  }
  const declaredText = ext === '' || textExtensions.has(ext);
  if (!declaredText && !isUtf8(buffer)) {
    report(
      findings,
      rel,
      'content is neither UTF-8 text nor a recognised image, font, audio, video or archive file'
    );
    scanText(rel, buffer.toString('utf8'), findings);
    return false;
  }
  const source = buffer.toString('utf8');
  const before = findings.count;
  // The texts searched, in order; each derived text is searched only while
  // nothing was found, so one mention is reported once.
  let passes;
  // Whether a reading's limit was reported (see onLimit below). A limit is
  // not a word: it never ends the passes, so it never stands in for a word a
  // later search (the same reading without invisible characters, or a later
  // reading) finds.
  let limitReported = false;
  const wordFound = () => findings.count - (limitReported ? 1 : 0) !== before;
  if (depth > 0 && (ext === '.xml' || ext === '.rels' || /^\s*</.test(source.slice(0, 1024)))) {
    // Office XML hides words behind character references (We&#97;ther, also in
    // attributes such as alt text), splits them across runs
    // (<w:t>Wea</w:t>...<w:t>ther</w:t>) and hides runs between their halves.
    // A package part may have any name, so any entry that starts with '<'
    // counts. References are decoded strictly, as XML reads them, and, since
    // the entry may be HTML or SVG, also as HTML reads them (a numeric
    // reference needs no ';'); each reading can show a word the other does
    // not. Words hidden in hidden runs, field codes or deleted text are
    // searched in both joined readings without them.
    // Each pass is [text, whether it is also searched without invisible
    // characters]; the decoded text keeps every invisible character of the
    // source, so the source itself is not stripped.
    const hides = hidesTextRx.test(source);
    // The readings differ only in Office Open XML, and only where whitespace
    // touches a tag or the ends of the entry (the edges of a text gap).
    const kept = isOfficeOpenXml(source) && edgeSpaceRx.test(source);
    // The readable and grouped readings differ from the joined ones only
    // where runs, paragraph properties, unshown containers or ODF text
    // elements are.
    const formatted = formattedRx.test(source);
    // The strict ODF reading applies only where ODF text elements are (ODF
    // is never Office Open XML, so it has no kept form).
    const odfText = source.includes('<text:');
    // The sized ODF reading differs from the strict one only where a size is
    // set.
    const odfSized = odfText && source.includes('font-size');
    // A run, paragraph or part with more formatting than the grouped reading
    // allows is reported (once per entry, the first reason), so the reading
    // fails closed.
    const onLimit = (message) => {
      if (limitReported) return;
      limitReported = true;
      report(findings, rel, message);
    };
    passes = [
      [() => source, false],
      [() => decodeXmlReferences(source), true],
      [() => (looseReferenceRx.test(source) ? decodeXmlReferences(source, true) : null), true],
      [() => officeXmlText(source), true],
      [() => (kept ? officeXmlText(source, { kept: true }) : null), true],
      [() => (hides ? officeXmlText(source, { shownOnly: true }) : null), true],
      [() => (hides && kept ? officeXmlText(source, { kept: true, shownOnly: true }) : null), true],
      [() => (formatted ? officeXmlText(source, { readable: true }) : null), true],
      [
        () => (formatted && kept ? officeXmlText(source, { kept: true, readable: true }) : null),
        true,
      ],
      [() => (formatted ? officeXmlText(source, { grouped: true, onLimit }) : null), true],
      [
        () =>
          formatted && kept ? officeXmlText(source, { kept: true, grouped: true, onLimit }) : null,
        true,
      ],
      [() => (odfText ? officeXmlText(source, { readable: true, strictOdf: true }) : null), true],
      [
        () =>
          odfSized
            ? officeXmlText(source, { readable: true, strictOdf: true, odfSizes: true })
            : null,
        true,
      ],
    ];
    // Alternative content: the Office Open XML readings above once per
    // alternative a reader may show (see maxAlternativeChoices), after them.
    const { most: choices, groups } = source.includes('AlternateContent')
      ? countAlternatives(source)
      : { most: 0, groups: 0 };
    const sets = choices > 0 ? alternativeSets(choices, groups) : [];
    const pushAlternativeReadings = (alternative) => {
      const read = (options) => officeXmlText(source, { ...options, alternative });
      passes.push(
        [() => read({}), true],
        [() => (kept ? read({ kept: true }) : null), true],
        [() => (hides ? read({ shownOnly: true }) : null), true],
        [() => (hides && kept ? read({ kept: true, shownOnly: true }) : null), true],
        [() => (formatted ? read({ readable: true }) : null), true],
        [() => (formatted && kept ? read({ kept: true, readable: true }) : null), true],
        [() => (formatted ? read({ grouped: true, onLimit }) : null), true],
        [() => (formatted && kept ? read({ kept: true, grouped: true, onLimit }) : null), true]
      );
    };
    const pushAlternativeColorReadings = (alternative) => {
      const shown = (options) => officeXmlText(source, { ...options, colorShows: true });
      passes.push(
        [() => shown({ readable: true, alternative }), true],
        [() => (kept ? shown({ kept: true, readable: true, alternative }) : null), true]
      );
    };
    if (choices > 0) {
      if (choices > maxAlternativeChoices) {
        // Reported once the readings above have run (as the grouped
        // reading's limits are), and it never ends the search.
        passes.push([
          () => {
            onLimit(
              `an mc:AlternateContent has more than ${maxAlternativeChoices} Choices; words split across the alternatives past them cannot be judged, so simplify it`
            );
            return null;
          },
          false,
        ]);
      }
      for (const alternative of sets) {
        if (Array.isArray(alternative)) continue;
        pushAlternativeReadings(alternative);
      }
    }
    // Colour shown (Equoria-mdfje): every reading above that judges colour,
    // once more with colour never hiding, after them, where a colour rule
    // may apply.
    if (formatted && colorRuleRx.test(source)) {
      const shown = (options) => officeXmlText(source, { ...options, colorShows: true });
      passes.push(
        [() => shown({ readable: true }), true],
        [() => (kept ? shown({ kept: true, readable: true }) : null), true],
        [() => (odfText ? shown({ readable: true, strictOdf: true }) : null), true],
        [() => (odfSized ? shown({ readable: true, strictOdf: true, odfSizes: true }) : null), true]
      );
      // The alternatives read above (none when the part has no Choice).
      for (const alternative of sets) {
        if (!Array.isArray(alternative)) pushAlternativeColorReadings(alternative);
      }
    }
    // Groups shown differently (see alternativeSets), last, so every finding
    // of the readings above is reported as it was, on the same line.
    for (const alternative of sets) {
      if (!Array.isArray(alternative)) continue;
      pushAlternativeReadings(alternative);
      if (formatted && colorRuleRx.test(source)) pushAlternativeColorReadings(alternative);
    }
  } else {
    // Browsers (svg, html), JSX, Markdown and HTML built in code show a
    // character reference as its character (We&#97;ther), and HTML needs no
    // ';' after a numeric one, so every other text is also searched decoded.
    const references = source.includes('&');
    passes = [
      [() => source, !references],
      [() => (references ? decodeXmlReferences(source, true) : null), true],
    ];
  }
  for (const [pass, strip] of passes) {
    if (wordFound()) break;
    const text = pass();
    if (text === null) continue;
    scanText(rel, text, findings);
    // Invisible characters (a soft hyphen, a zero-width space) hide a word
    // from the search but not from the reader: the text is also searched
    // without them.
    if (strip && !wordFound()) {
      const shown = text.replace(invisibleRx, '');
      if (shown.length !== text.length) scanText(rel, shown, findings);
    }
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

// Searches one file on disk. Real media is recognised from its first bytes, so
// a large image is never read in full. Returns whether the file was read as
// text and its findings.
function scanFile(file, rel) {
  const name = path.basename(file);
  const findings = new FileFindings();
  try {
    if (mediaExtensions.has(extOf(name))) {
      const head = readHead(file, mediaHeadBytes + 1);
      const complete = head.length <= mediaHeadBytes;
      if (mediaVerdict(head.subarray(0, mediaHeadBytes), complete) === true) {
        // Fonts, audio and video are never read past their head; an image is
        // read whole for its text metadata.
        if (hasImageMetadata(head)) scanImageMetadata(rel, fs.readFileSync(file), findings, null);
        return { text: false, findings };
      }
    }
    const text = scanBuffer(rel, name, fs.readFileSync(file), findings, 0);
    return { text, findings };
  } catch (err) {
    if (err.code === 'ENOENT') return { text: false, findings }; // a concurrent run removed it
    // Any other failure (a file that cannot be read, content that exhausts a
    // search) is reported for this file, so the gate fails closed and the
    // rest of the scan still reports.
    report(findings, rel, `could not be searched (${err.message}); fix or remove the file`);
    return { text: false, findings };
  }
}

// Test seam (Equoria-wg8tu): the grouped reading of one XML part, the most
// pieces of one paragraph it made room for at once, and the limits it
// reported.
export function groupedReadingProbe(source, { kept = false } = {}) {
  const limits = [];
  const stats = { pieceSlots: 0 };
  const text = officeXmlText(source, {
    kept,
    grouped: true,
    onLimit: (message) => limits.push(message),
    stats,
  });
  return { text, pieceSlots: stats.pieceSlots, limits };
}

/**
 * Scan the production game tree under `repoRoot`. Parameterised on the root so a
 * test can plant a mention in a temporary copy.
 *
 * @param {string} repoRoot
 * `violations` lists at most 50 findings per file plus a line-0 entry counting
 * that file's unlisted findings; `findingCount` counts every finding.
 *
 * @param {string} repoRoot
 * @returns {{violations: {file: string, line: number, snippet: string}[], findingCount: number, filesScanned: number, missing: string[], mode: 'git' | 'walk'}}
 */
export function scanWeatherAndStressDetailed(repoRoot) {
  const violations = [];
  const pathFindings = new FileFindings();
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
    if (rel === prismaSchemaGlob) {
      const schemaFiles = listPrismaSchemaFiles(path.join(repoRoot, 'packages/database/prisma'));
      if (schemaFiles.length === 0) missing.push(rel);
      else schemaFiles.forEach((file) => files.add(file));
      continue;
    }
    const full = path.join(repoRoot, rel);
    if (fs.existsSync(full)) files.add(full);
    else missing.push(rel);
  }
  // Submodules and symlinks are listed one per path, never capped.
  for (const rel of fromGit?.unreadable ?? []) {
    pathFindings.listed.push({
      file: rel,
      line: 0,
      snippet: 'submodule or nested repository inside a scan root is never scanned',
    });
  }
  for (const link of findSymlinks(repoRoot, roots)) {
    pathFindings.listed.push({
      file: toRel(repoRoot, link),
      line: 0,
      snippet: 'symlink or junction inside a scan root is never scanned',
    });
  }
  let findingCount = pathFindings.flushTo(violations, '');
  let filesScanned = 0;
  for (const file of files) {
    const rel = toRel(repoRoot, file);
    const { text, findings } = scanFile(file, rel);
    if (text) filesScanned++;
    findingCount += findings.flushTo(violations, rel);
  }
  return { violations, findingCount, filesScanned, missing, mode };
}

/** Violations only; see scanWeatherAndStressDetailed for completeness data. */
export function scanWeatherAndStress(repoRoot) {
  return scanWeatherAndStressDetailed(repoRoot).violations;
}

function main() {
  const { violations, findingCount, filesScanned, missing } =
    scanWeatherAndStressDetailed(defaultRepoRoot);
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
    `[no-weather-or-stress] FAIL — ${findingCount} finding(s): mentions of weather or stress, or files it could not read.\n` +
      '  Owner rulings 2026-10-16 and 2026-10-26, directive 2026-12-07: Equoria has no weather and\n' +
      '  no stress, anywhere. Remove the mention. A comment that cites the ruling should say\n' +
      '  "that measure does not exist" instead of naming it. Tests that assert absence belong in\n' +
      '  __tests__/ or *.test.* files. A line-0 entry is a file the check could not read as text,\n' +
      `  or a count of a file's unlisted findings (at most ${maxListedPerFile} are listed per file).\n\n`
  );
  const lines = violations.slice(0, maxPrinted).map((v) => `  ${v.file}:${v.line}  ${v.snippet}\n`);
  if (violations.length > maxPrinted) {
    lines.push(`  ... and ${violations.length - maxPrinted} more entries, not printed\n`);
  }
  process.stderr.write(lines.join(''));
  process.exit(1);
}

function isMainScript() {
  if (!process.argv[1]) return false;
  const here = fileURLToPath(import.meta.url);
  try {
    return fs.realpathSync.native(process.argv[1]) === fs.realpathSync.native(here);
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(here);
  }
}

if (isMainScript()) {
  main();
}

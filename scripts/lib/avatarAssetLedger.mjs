// Append-only content ledger for avatar art (Equoria-e31ko.1; design draft A-15a).
//
// A player's stored avatar names a layer by an opaque file id. If the bytes behind an
// id could change silently, one player with a forever-cached old file and another
// fetching replaced bytes would see different art for the same avatar. The ledger maps
// every published file to the SHA-256 of its bytes; the check fails when a file's bytes
// differ, an entry or file disappears, or (against the base revision) an existing entry
// changed or vanished. New entries may only be added.
//
// Base revision: AVATAR_LEDGER_BASE when set (the doctrine workflow passes the push's
// previous head, or the pull request's base), else `git merge-base HEAD origin/master`.
// A base that cannot be read fails closed. When the base has no ledger yet (the bootstrap),
// every commit in base..HEAD is read too: a file or entry that held other bytes in any of them
// fails, so the bootstrap cannot publish one content and swap in another.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const ledgerRelPath = 'scripts/doctrine-checks/avatar-asset-ledger.json';
export const assetFamilyRelPath = 'frontend/public/images/avatar/';

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');

/** Runs git with every inherited GIT_* variable removed (a hook's repo must not leak in). */
function git(cwd, args) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))
  );
  const res = spawnSync('git', args, { cwd, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return {
    status: res.status,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
    error: res.error,
  };
}

/** Raw git output as a Buffer (a blob's bytes must not pass through a text decoding). */
function gitBytes(cwd, args) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))
  );
  const res = spawnSync('git', args, { cwd, env, maxBuffer: 256 * 1024 * 1024 });
  return { status: res.status, stdout: res.stdout };
}

/** Every file under the tier folders, keyed `tier/name` -> { tier, sha256 }. */
export function listPublishedFiles(assetRoot) {
  const published = new Map();
  if (!fs.existsSync(assetRoot)) {
    return published;
  }
  for (const tier of fs.readdirSync(assetRoot, { withFileTypes: true })) {
    if (!tier.isDirectory()) {
      continue;
    }
    for (const file of fs.readdirSync(path.join(assetRoot, tier.name), { withFileTypes: true })) {
      if (file.isFile()) {
        const bytes = fs.readFileSync(path.join(assetRoot, tier.name, file.name));
        published.set(`${tier.name}/${file.name}`, { tier: tier.name, sha256: sha256(bytes) });
      }
    }
  }
  return published;
}

/** @returns {{ok: true, files: Record<string,{sha256:string,tier:string}>}|{ok: false, why: string}} */
export function parseLedger(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, why: 'does not parse as JSON' };
  }
  const files = parsed && typeof parsed === 'object' ? parsed.files : null;
  if (parsed?.version !== 1 || !files || typeof files !== 'object' || Array.isArray(files)) {
    return { ok: false, why: 'is not a version 1 ledger with a files object' };
  }
  for (const [key, entry] of Object.entries(files)) {
    if (
      !entry ||
      !/^[0-9a-f]{64}$/.test(entry.sha256) ||
      typeof entry.tier !== 'string' ||
      !key.startsWith(`${entry.tier}/`)
    ) {
      return { ok: false, why: `entry ${key} is malformed` };
    }
  }
  return { ok: true, files };
}

export function ledgerText(files) {
  const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)));
  return `${JSON.stringify({ version: 1, files: sorted }, null, 2)}\n`;
}

/**
 * Entries for files on disk that the ledger lacks. Never changes or removes an entry.
 * @returns {Record<string,{sha256:string,tier:string}>} the new full file map
 */
export function appendMissingEntries(files, published) {
  const next = { ...files };
  for (const [key, entry] of published) {
    if (!Object.hasOwn(next, key)) {
      next[key] = { sha256: entry.sha256, tier: entry.tier };
    }
  }
  return next;
}

/**
 * The base revision's view of the ledger.
 * @returns {{state: 'ledger', files: object}|{state: 'bootstrap'}|{state: 'fail', why: string}}
 */
export function readLedgerBase({ repoRoot, baseRef, headRef = 'HEAD' }) {
  const resolved = baseRef ? git(repoRoot, ['rev-parse', '--verify', `${baseRef}^{commit}`]) : null;
  if (!resolved || resolved.status !== 0) {
    return {
      state: 'fail',
      why: `the base revision ${baseRef ?? '(none)'} cannot be read; fetch it (git fetch origin master, or full history in CI)`,
    };
  }
  const base = resolved.stdout.trim();
  const ledgerTree = git(repoRoot, ['ls-tree', base, '--', ledgerRelPath]);
  const familyTree = git(repoRoot, [
    'ls-tree',
    '-r',
    '--name-only',
    base,
    '--',
    assetFamilyRelPath,
  ]);
  if (ledgerTree.status !== 0 || familyTree.status !== 0) {
    return { state: 'fail', why: `the base revision ${base} tree cannot be listed` };
  }
  if (ledgerTree.stdout.trim() !== '') {
    const shown = git(repoRoot, ['show', `${base}:${ledgerRelPath}`]);
    if (shown.status !== 0) {
      return {
        state: 'fail',
        why: `the base ledger's contents cannot be read at ${base}; fetch the blobs (git fetch origin master)`,
      };
    }
    const parsed = parseLedger(shown.stdout);
    return parsed.ok
      ? { state: 'ledger', files: parsed.files }
      : { state: 'fail', why: `the base ledger ${parsed.why}` };
  }
  if (familyTree.stdout.trim() !== '') {
    return { state: 'fail', why: 'the base has avatar asset files but no ledger' };
  }
  const shallow = git(repoRoot, ['rev-parse', '--is-shallow-repository']);
  if (shallow.status !== 0 || shallow.stdout.trim() !== 'false') {
    return {
      state: 'fail',
      why: 'the repository is shallow, so it cannot prove the ledger never existed; fetch full history',
    };
  }
  const history = git(repoRoot, [
    'rev-list',
    '--full-history',
    '-1',
    base,
    '--',
    ledgerRelPath,
    assetFamilyRelPath,
  ]);
  if (history.status !== 0) {
    return { state: 'fail', why: 'history of the ledger and asset folder cannot be read' };
  }
  if (history.stdout.trim() !== '') {
    return {
      state: 'fail',
      why: 'the ledger or asset folder existed in an earlier commit and is gone at the base; the bootstrap does not reopen',
    };
  }
  const branch = readBranchHistory({ repoRoot, base, headRef });
  if (branch.state === 'fail') {
    return branch;
  }
  return branch.seen.size === 0
    ? { state: 'bootstrap' }
    : { state: 'bootstrap', seen: branch.seen };
}

/**
 * The bytes and ledger entries every commit in base..head published, so a bootstrap pull
 * request cannot publish content A in one commit and swap in B in a later one (neither is
 * reachable from the base). Fails closed when a commit's tree or blob cannot be read.
 * @returns {{state: 'fail', why: string}|{state: 'ok', seen: Map<string, {tier: string, sha256: string}[]>}}
 */
function readBranchHistory({ repoRoot, base, headRef }) {
  const seen = new Map();
  const note = (key, entry) => {
    seen.set(key, [...(seen.get(key) ?? []), entry]);
  };
  const commits = git(repoRoot, [
    'rev-list',
    '--full-history',
    '--reverse',
    `${base}..${headRef}`,
    '--',
    ledgerRelPath,
    assetFamilyRelPath,
  ]);
  if (commits.status !== 0) {
    return { state: 'fail', why: `the commits between ${base} and ${headRef} cannot be listed` };
  }
  for (const commit of commits.stdout.split('\n').filter(Boolean)) {
    const unreadable = (what) => ({
      state: 'fail',
      why: `${what} at branch commit ${commit} cannot be read; fetch full history and blobs`,
    });
    const tree = git(repoRoot, ['ls-tree', '-r', commit, '--', assetFamilyRelPath]);
    if (tree.status !== 0) {
      return unreadable('the asset folder');
    }
    for (const line of tree.stdout.split('\n').filter(Boolean)) {
      const match = /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(line);
      const key = match ? match[2].slice(assetFamilyRelPath.length) : null;
      if (!match || !/^[^/]+\/[^/]+$/.test(key)) {
        continue;
      }
      const blob = gitBytes(repoRoot, ['cat-file', 'blob', match[1]]);
      if (blob.status !== 0 || !blob.stdout) {
        return unreadable(`the asset ${key}`);
      }
      note(key, { tier: key.split('/')[0], sha256: sha256(blob.stdout) });
    }
    const ledgerHere = git(repoRoot, ['ls-tree', commit, '--', ledgerRelPath]);
    if (ledgerHere.status !== 0) {
      return unreadable('the ledger tree');
    }
    if (ledgerHere.stdout.trim() !== '') {
      const shown = git(repoRoot, ['show', `${commit}:${ledgerRelPath}`]);
      const parsed = shown.status === 0 ? parseLedger(shown.stdout) : null;
      if (!parsed?.ok) {
        return unreadable('the ledger');
      }
      for (const [key, entry] of Object.entries(parsed.files)) {
        note(key, { tier: entry.tier, sha256: entry.sha256 });
      }
    }
  }
  return { state: 'ok', seen };
}

/** The base revision to compare with, or null when none can be named. */
export function resolveBaseRef({ repoRoot, env = process.env }) {
  const given = (env.AVATAR_LEDGER_BASE ?? '').trim();
  if (given !== '' && !/^0+$/.test(given)) {
    return given;
  }
  const mergeBase = git(repoRoot, ['merge-base', 'HEAD', 'origin/master']);
  return mergeBase.status === 0 ? mergeBase.stdout.trim() : null;
}

/**
 * @param {object} args
 * @param {string|null} args.text the current ledger file's text, null when it is missing
 * @param {Map<string,{tier:string,sha256:string}>} args.published files on disk
 * @param {{state: string, files?: object, why?: string}} args.base from readLedgerBase
 * @returns {string[]} violations
 */
export function checkLedger({ text, published, base }) {
  const violations = [];
  if (text === null) {
    return [
      'ledger: scripts/doctrine-checks/avatar-asset-ledger.json is missing (a missing ledger is never read as empty)',
    ];
  }
  const parsed = parseLedger(text);
  if (!parsed.ok) {
    return [`ledger: the ledger ${parsed.why}`];
  }
  const files = parsed.files;
  for (const [key, entry] of published) {
    if (!Object.hasOwn(files, key)) {
      violations.push(`ledger: ${key} has no ledger entry`);
    } else if (files[key].sha256 !== entry.sha256 || files[key].tier !== entry.tier) {
      violations.push(`ledger: ${key} bytes do not match their ledger hash`);
    }
  }
  for (const key of Object.keys(files)) {
    if (!published.has(key)) {
      violations.push(
        `ledger: ${key} is in the ledger but its file is missing (published files are never deleted)`
      );
    }
  }
  if (base.state === 'fail') {
    violations.push(`ledger: ${base.why}`);
  } else if (base.state === 'bootstrap' && base.seen) {
    for (const [key, entries] of base.seen) {
      const final = files[key];
      if (!final || entries.some((e) => e.sha256 !== final.sha256 || e.tier !== final.tier)) {
        violations.push(
          `ledger: ${key} held different content in an earlier commit of this branch (published bytes never change)`
        );
      }
    }
  } else if (base.state === 'ledger') {
    for (const [key, entry] of Object.entries(base.files)) {
      if (!Object.hasOwn(files, key)) {
        violations.push(`ledger: base entry ${key} disappeared`);
      } else if (files[key].sha256 !== entry.sha256 || files[key].tier !== entry.tier) {
        violations.push(`ledger: base entry ${key} changed (entries are append-only)`);
      }
    }
  }
  return violations;
}

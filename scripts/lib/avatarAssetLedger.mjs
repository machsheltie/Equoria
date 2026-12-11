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
// A base that cannot be read fails closed.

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
export function readLedgerBase({ repoRoot, baseRef }) {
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
  const history = git(repoRoot, ['rev-list', '-1', base, '--', ledgerRelPath, assetFamilyRelPath]);
  if (history.status !== 0) {
    return { state: 'fail', why: 'history of the ledger and asset folder cannot be read' };
  }
  if (history.stdout.trim() !== '') {
    return {
      state: 'fail',
      why: 'the ledger or asset folder existed in an earlier commit and is gone at the base; the bootstrap does not reopen',
    };
  }
  return { state: 'bootstrap' };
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

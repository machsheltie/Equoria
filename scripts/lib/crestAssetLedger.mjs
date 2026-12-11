// Append-only content ledger for crest art (Equoria-e31ko.2; design draft CA-15a).
//
// A player's stored crest names a layer by an opaque catalog id, and the manifest maps
// it to an opaque file id. If the bytes behind a file id could change silently, one
// player with a forever-cached old file and another fetching replaced bytes would see
// different art for the same crest. The ledger maps every published file to the SHA-256
// of its bytes; the check fails when a file's bytes differ, an entry or file disappears,
// or (against the base revision) an existing entry changed or vanished. New entries may
// only be added.
//
// Shares the domain-neutral parse/serialize/list helpers with the avatar ledger
// (scripts/lib/avatarAssetLedger.mjs) and differs only in its paths, its base variable,
// its bootstrap rule and its history queries (every path-limited rev-list uses
// --full-history, so a merge that hides a deletion or a swap cannot make history look
// empty). Every history read fails closed: an unreadable base, tree, blob or log is a
// violation, never an empty answer.
//
// Base revision: CREST_LEDGER_BASE (or the avatar's AVATAR_LEDGER_BASE, which the doctrine
// workflow already sets to the push's previous head or the pull request's base) when set,
// else `git merge-base HEAD origin/master`.

import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  appendMissingEntries,
  ledgerText,
  listPublishedFiles,
  parseLedger,
} from './avatarAssetLedger.mjs';

export { appendMissingEntries, ledgerText, listPublishedFiles, parseLedger };

export const ledgerRelPath = 'scripts/doctrine-checks/crest-asset-ledger.json';
export const assetFamilyRelPath = 'frontend/public/images/crest/';

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');
const cleanEnv = () =>
  Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));

/** Runs git with every inherited GIT_* variable removed (a hook's repo must not leak in). */
function git(cwd, args) {
  const res = spawnSync('git', args, {
    cwd,
    env: cleanEnv(),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return { status: res.error ? -1 : res.status, stdout: res.stdout ?? '' };
}

/** Raw git output as a Buffer (a blob's bytes must not pass through a text decoding). */
function gitBytes(cwd, args) {
  const res = spawnSync('git', args, { cwd, env: cleanEnv(), maxBuffer: 256 * 1024 * 1024 });
  return { status: res.error ? -1 : res.status, stdout: res.stdout };
}

/**
 * The base revision's view of the ledger.
 * @returns {{state: 'ledger', files: object}|{state: 'bootstrap', seen?: Map}|{state: 'fail', why: string}}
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
    return { state: 'fail', why: 'the base has crest asset files but no ledger' };
  }
  const shallow = git(repoRoot, ['rev-parse', '--is-shallow-repository']);
  if (shallow.status !== 0 || shallow.stdout.trim() !== 'false') {
    return {
      state: 'fail',
      why: 'the repository is shallow, so it cannot prove the ledger never existed; fetch full history',
    };
  }
  // --full-history: without it git simplifies merges and can hide a path's earlier life.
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
 * The bytes and ledger entries every commit in base..head published, so a bootstrap branch
 * cannot publish content A in one commit and swap in B in a later one.
 */
function readBranchHistory({ repoRoot, base, headRef }) {
  const seen = new Map();
  const note = (key, entry) => seen.set(key, [...(seen.get(key) ?? []), entry]);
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
  for (const name of ['CREST_LEDGER_BASE', 'AVATAR_LEDGER_BASE']) {
    const given = (env[name] ?? '').trim();
    if (given !== '' && !/^0+$/.test(given)) {
      return given;
    }
  }
  const mergeBase = git(repoRoot, ['merge-base', 'HEAD', 'origin/master']);
  return mergeBase.status === 0 ? mergeBase.stdout.trim() : null;
}

/**
 * @param {object} args
 * @param {string|null} args.text the current ledger file's text, null when it is missing
 * @param {Map<string,{tier:string,sha256:string}>} args.published files on disk
 * @param {{state: string, files?: object, why?: string}} args.base from readLedgerBase
 * @param {boolean} [args.manifestNamesFiles] a released layer exists, so a ledger is owed
 * @returns {string[]} violations
 */
export function checkLedger({ text, published, base, manifestNamesFiles = false }) {
  const violations = [];
  if (base.state === 'fail') {
    violations.push(`ledger: ${base.why}`);
  }
  if (text === null) {
    // A missing ledger is never read as empty once anything is, or ever was, published:
    // the base has one, a file is on disk, or a released layer names files.
    if (base.state === 'ledger' || published.size > 0 || manifestNamesFiles) {
      violations.push(
        `ledger: ${ledgerRelPath} is missing (a missing ledger is never read as empty)`
      );
    }
    return violations;
  }
  const parsed = parseLedger(text);
  if (!parsed.ok) {
    return [...violations, `ledger: the ledger ${parsed.why}`];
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
  if (base.state === 'bootstrap' && base.seen) {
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

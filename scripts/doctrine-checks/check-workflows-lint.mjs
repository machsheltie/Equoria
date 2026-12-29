#!/usr/bin/env node
// Doctrine: every file in .github/workflows/ is a well-formed GitHub Actions
// workflow (Equoria-axyem.6; owner ruling Q-DESK-532 A, 2026-12-08: a small
// Node check replaces actionlint, no new tool).
//
// A workflow edit is not compiled, imported or covered by any test, and its
// only execution environment is GitHub on master. This check gives it a local
// signal before push. For every *.yml / *.yaml file it fails on:
//   - YAML errors (syntax, duplicate keys, more than one document) and a file
//     that is not a mapping;
//   - unknown top-level keys, a missing `on` or `jobs`, an invalid job id;
//   - unknown keys at job, strategy and step level; a job without `runs-on`
//     or without a non-empty `steps` list (unless it calls a reusable
//     workflow with `uses`, which may not declare either);
//   - a step without exactly one of `run` / `uses`, a repeated step id;
//   - `needs` naming a missing job or the job itself, a `needs` cycle, and a
//     `needs.<job>` expression for a job the reading job does not need;
//   - `${{ }}` expression syntax errors: unterminated `${{`, empty
//     expressions, bad tokens (double quotes, a lone `=`), unbalanced
//     parentheses or brackets, dangling operators, unknown functions and
//     unknown contexts. Job and step `if:` values are expressions even
//     without `${{ }}`.
//
// It does not run the workflow, so it cannot see a step that references a
// file which no longer exists: docs/devops-cicd.md describes the dispatch-
// on-a-branch procedure for that.
//
// Fails closed: a missing workflow directory, a directory with no workflow
// files, or an unreadable file exits 2; a violation exits 1.
//
// Optional argv[2]: an alternate repository root (how planted violations are
// proven without editing the tree). Production callers pass no argument.
//
// Run: `node scripts/doctrine-checks/check-workflows-lint.mjs`
// Auto-runs via `scripts/doctrine-checks/run-all.sh`.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { isMainScript } from '../preflight/isMainScript.mjs';

const topLevelKeys = new Set([
  'name',
  'run-name',
  'on',
  'permissions',
  'env',
  'defaults',
  'concurrency',
  'jobs',
]);
const jobKeys = new Set([
  'name',
  'permissions',
  'needs',
  'if',
  'runs-on',
  'snapshot',
  'environment',
  'concurrency',
  'outputs',
  'env',
  'defaults',
  'steps',
  'timeout-minutes',
  'strategy',
  'continue-on-error',
  'container',
  'services',
]);
const callJobKeys = new Set([
  'name',
  'uses',
  'with',
  'secrets',
  'needs',
  'if',
  'permissions',
  'strategy',
  'concurrency',
]);
const stepKeys = new Set([
  'id',
  'if',
  'name',
  'uses',
  'run',
  'working-directory',
  'shell',
  'with',
  'env',
  'continue-on-error',
  'timeout-minutes',
]);
const strategyKeys = new Set(['matrix', 'fail-fast', 'max-parallel']);
// Contexts and functions are case-insensitive in Actions; compared lower-case.
const knownContexts = new Set([
  'github',
  'env',
  'vars',
  'job',
  'jobs',
  'steps',
  'runner',
  'secrets',
  'strategy',
  'matrix',
  'needs',
  'inputs',
]);
const knownFunctions = new Set([
  'contains',
  'startswith',
  'endswith',
  'format',
  'join',
  'tojson',
  'fromjson',
  'hashfiles',
  'success',
  'always',
  'cancelled',
  'failure',
  'case',
]);
const literalNames = new Set(['true', 'false', 'null']);
const jobIdPattern = /^[A-Za-z_][A-Za-z0-9_-]*$/;

const isMapping = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// ── Expression tokenizer and parser ─────────────────────────────────────────

function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === "'") {
      let j = i + 1;
      for (;;) {
        if (j >= src.length) throw new Error('unterminated string literal');
        if (src[j] === "'") {
          if (src[j + 1] === "'") {
            j += 2;
            continue;
          }
          break;
        }
        j++;
      }
      tokens.push({ type: 'str' });
      i = j + 1;
      continue;
    }
    const prev = tokens[tokens.length - 1];
    const valueBefore =
      prev &&
      (prev.type === 'num' ||
        prev.type === 'str' ||
        prev.type === 'ident' ||
        prev.value === ')' ||
        prev.value === ']');
    const num = /^(0x[0-9a-fA-F]+|(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?)/.exec(
      src.slice(c === '-' && !valueBefore ? i + 1 : i)
    );
    if (num && (/[0-9]/.test(c) || (c === '.' && !valueBefore) || (c === '-' && !valueBefore))) {
      const len = num[0].length + (c === '-' ? 1 : 0);
      tokens.push({ type: 'num' });
      i += len;
      continue;
    }
    const ident = /^[A-Za-z_][A-Za-z0-9_-]*/.exec(src.slice(i));
    if (ident) {
      tokens.push({ type: 'ident', value: ident[0] });
      i += ident[0].length;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (['==', '!=', '<=', '>=', '&&', '||'].includes(two)) {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }
    if ('()[].,!<>*'.includes(c)) {
      tokens.push({ type: 'op', value: c });
      i++;
      continue;
    }
    throw new Error(`unexpected character '${c}'`);
  }
  return tokens;
}

/**
 * Parse one expression (the text between `${{` and `}}`, or a bare `if:`).
 * Returns { errors: string[], needsRefs: string[] } — needsRefs are the job
 * ids read through `needs.<id>`.
 */
export function checkExpression(src) {
  const needsRefs = [];
  if (src.trim() === '') return { errors: ['empty expression'], needsRefs };
  let tokens;
  try {
    tokens = tokenize(src);
  } catch (error) {
    return { errors: [error.message], needsRefs };
  }
  let pos = 0;
  const peek = () => tokens[pos];
  const isOp = (v) => peek() && peek().type === 'op' && peek().value === v;
  const fail = (what) => {
    throw new Error(
      peek()
        ? `unexpected ${peek().value === undefined ? (peek().type === 'str' ? 'string' : 'number') : `'${peek().value}'`} ${what}`
        : `unexpected end of expression ${what}`.trim()
    );
  };
  const expect = (v) => {
    if (!isOp(v)) fail(`(expected '${v}')`);
    pos++;
  };

  function primary() {
    const t = peek();
    if (!t) fail('');
    if (t.type === 'num' || t.type === 'str') {
      pos++;
      return;
    }
    if (isOp('(')) {
      pos++;
      orExpr();
      expect(')');
      return;
    }
    if (t.type !== 'ident') fail('');
    pos++;
    const lower = t.value.toLowerCase();
    if (isOp('(')) {
      if (!knownFunctions.has(lower)) throw new Error(`unknown function "${t.value}"`);
      pos++;
      if (!isOp(')')) {
        orExpr();
        while (isOp(',')) {
          pos++;
          orExpr();
        }
      }
      expect(')');
      return;
    }
    if (literalNames.has(t.value)) return;
    if (!knownContexts.has(lower)) throw new Error(`unknown context "${t.value}"`);
    if (lower === 'needs' && isOp('.') && tokens[pos + 1] && tokens[pos + 1].type === 'ident') {
      needsRefs.push(tokens[pos + 1].value);
    }
  }
  function postfix() {
    primary();
    for (;;) {
      if (isOp('.')) {
        pos++;
        const t = peek();
        if (t && (t.type === 'ident' || (t.type === 'op' && t.value === '*'))) {
          pos++;
          continue;
        }
        fail("after '.'");
      } else if (isOp('[')) {
        pos++;
        if (isOp('*')) pos++;
        else orExpr();
        expect(']');
      } else return;
    }
  }
  function unary() {
    if (isOp('!')) {
      pos++;
      unary();
      return;
    }
    postfix();
  }
  function binary(next, ops) {
    return () => {
      next();
      while (peek() && peek().type === 'op' && ops.includes(peek().value)) {
        pos++;
        next();
      }
    };
  }
  const comparison = binary(unary, ['<', '<=', '>', '>=']);
  const equality = binary(comparison, ['==', '!=']);
  const andExpr = binary(equality, ['&&']);
  const orExpr = binary(andExpr, ['||']);

  try {
    orExpr();
    if (pos < tokens.length) fail('after a complete expression');
  } catch (error) {
    return { errors: [error.message], needsRefs };
  }
  return { errors: [], needsRefs };
}

/** Split a string into its `${{ … }}` bodies; throws on an unterminated one. */
function embeddedExpressions(text) {
  const bodies = [];
  let from = 0;
  for (;;) {
    const start = text.indexOf('${{', from);
    if (start === -1) return bodies;
    let j = start + 3;
    let inString = false;
    for (;;) {
      if (j >= text.length) throw new Error('unterminated ${{ (no closing }})');
      if (text[j] === "'") inString = !inString;
      else if (!inString && text.startsWith('}}', j)) break;
      j++;
    }
    bodies.push(text.slice(start + 3, j));
    from = j + 2;
  }
}

// ── Workflow structure ──────────────────────────────────────────────────────

/**
 * Check one workflow's text. Returns [{ file, message }] (empty when clean).
 */
export function checkWorkflowText(text, file) {
  const violations = [];
  const report = (message) => violations.push({ file, message });

  let doc;
  try {
    doc = yaml.load(text, { filename: file });
  } catch (error) {
    report(`YAML error: ${error.message.split('\n')[0]}`);
    return violations;
  }
  if (!isMapping(doc)) {
    report('the file is not a YAML mapping (a workflow needs `on` and `jobs` keys)');
    return violations;
  }

  // Every string under `node` is scanned for ${{ }}; `if` keys at job and
  // step level are expressions even without the wrapper.
  const scanStrings = (node, where, onNeeds, bareIf = false) => {
    if (typeof node === 'string') {
      let bodies;
      try {
        bodies = embeddedExpressions(node);
      } catch (error) {
        report(`${where}: ${error.message}`);
        return;
      }
      if (bareIf && bodies.length === 0) bodies = [node];
      for (const body of bodies) {
        const { errors, needsRefs } = checkExpression(body);
        for (const message of errors) report(`${where}: ${message} in \`${body.trim()}\``);
        if (onNeeds) needsRefs.forEach(onNeeds);
      }
    } else if (Array.isArray(node)) {
      node.forEach((item, idx) => scanStrings(item, `${where}[${idx}]`, onNeeds));
    } else if (isMapping(node)) {
      for (const [key, value] of Object.entries(node))
        scanStrings(value, `${where}.${key}`, onNeeds);
    }
  };

  for (const key of Object.keys(doc)) {
    if (!topLevelKeys.has(key)) report(`unknown top-level key "${key}"`);
  }
  if (!('on' in doc)) report('"on" is missing (a workflow needs a trigger)');
  for (const key of ['name', 'run-name', 'on', 'permissions', 'env', 'defaults', 'concurrency']) {
    if (key in doc) scanStrings(doc[key], key, null);
  }
  if (!('jobs' in doc)) {
    report('"jobs" is missing');
    return violations;
  }
  if (!isMapping(doc.jobs) || Object.keys(doc.jobs).length === 0) {
    report('"jobs" must be a non-empty mapping');
    return violations;
  }

  const jobIds = new Set(Object.keys(doc.jobs));
  const needsGraph = new Map();

  for (const [jobId, job] of Object.entries(doc.jobs)) {
    const where = `jobs.${jobId}`;
    if (!jobIdPattern.test(jobId))
      report(
        `job id "${jobId}" is invalid (letters, digits, - and _, starting with a letter or _)`
      );
    if (!isMapping(job)) {
      report(`${where}: a job must be a mapping`);
      continue;
    }

    // needs
    let needs = [];
    if ('needs' in job) {
      const raw = typeof job.needs === 'string' ? [job.needs] : job.needs;
      if (!Array.isArray(raw) || raw.some((n) => typeof n !== 'string')) {
        report(`${where}: "needs" must be a job id or a list of job ids`);
      } else {
        needs = raw;
        for (const n of raw) {
          if (n === jobId) report(`${where}: needs itself`);
          else if (!jobIds.has(n))
            report(`${where}: needs "${n}", which is not a job in this workflow`);
        }
      }
    }
    needsGraph.set(
      jobId,
      needs.filter((n) => n !== jobId && jobIds.has(n))
    );
    const needsSet = new Set(needs);
    const seenNeedsRefs = new Set();
    const onNeeds = (ref) => {
      if (!needsSet.has(ref) && !seenNeedsRefs.has(ref)) {
        seenNeedsRefs.add(ref);
        report(`${where}: expression reads needs.${ref}, but "${ref}" is not in this job's needs`);
      }
    };

    const callsWorkflow = 'uses' in job;
    for (const key of Object.keys(job)) {
      if (callsWorkflow && !callJobKeys.has(key)) {
        report(`${where}: unknown key "${key}" for a job that calls a reusable workflow`);
      } else if (!callsWorkflow && !jobKeys.has(key)) {
        report(`${where}: unknown key "${key}"`);
      }
    }

    if ('strategy' in job) {
      if (isMapping(job.strategy)) {
        for (const key of Object.keys(job.strategy)) {
          if (!strategyKeys.has(key)) report(`${where}.strategy: unknown key "${key}"`);
        }
      } else if (typeof job.strategy !== 'string') {
        report(`${where}.strategy: must be a mapping`);
      }
    }

    for (const [key, value] of Object.entries(job)) {
      if (key === 'steps' || key === 'needs') continue;
      scanStrings(value, `${where}.${key}`, onNeeds, key === 'if');
    }

    if (callsWorkflow) {
      if (typeof job.uses !== 'string' || job.uses.trim() === '')
        report(`${where}: "uses" must name a workflow`);
      continue;
    }
    if (!('runs-on' in job)) report(`${where}: "runs-on" is missing`);
    if (!('steps' in job)) {
      report(`${where}: "steps" is missing`);
      continue;
    }
    if (!Array.isArray(job.steps) || job.steps.length === 0) {
      report(`${where}: "steps" must be a non-empty list`);
      continue;
    }

    const stepIds = new Set();
    job.steps.forEach((step, idx) => {
      const stepWhere = `${where}.steps[${idx}]`;
      if (!isMapping(step)) {
        report(`${stepWhere}: a step must be a mapping`);
        return;
      }
      for (const key of Object.keys(step)) {
        if (!stepKeys.has(key)) report(`${stepWhere}: unknown key "${key}"`);
      }
      if ('run' in step === 'uses' in step) {
        report(`${stepWhere}: a step needs exactly one of "run" or "uses"`);
      } else if ('run' in step && typeof step.run !== 'string') {
        report(`${stepWhere}: "run" must be a string`);
      } else if ('uses' in step && (typeof step.uses !== 'string' || step.uses.trim() === '')) {
        report(`${stepWhere}: "uses" must name an action`);
      }
      if ('id' in step) {
        if (stepIds.has(String(step.id)))
          report(`${stepWhere}: step id "${step.id}" is already used in this job`);
        stepIds.add(String(step.id));
      }
      for (const [key, value] of Object.entries(step)) {
        scanStrings(value, `${stepWhere}.${key}`, onNeeds, key === 'if');
      }
    });
  }

  // needs cycles (self-needs already reported above)
  const state = new Map();
  const stack = [];
  const visit = (id) => {
    state.set(id, 'open');
    stack.push(id);
    for (const next of needsGraph.get(id) ?? []) {
      if (state.get(next) === 'open') {
        report(`needs cycle: ${[...stack.slice(stack.indexOf(next)), next].join(' -> ')}`);
      } else if (!state.has(next)) {
        visit(next);
      }
    }
    stack.pop();
    state.set(id, 'done');
  };
  for (const id of needsGraph.keys()) if (!state.has(id)) visit(id);

  return violations;
}

/**
 * Check every workflow under <root>/.github/workflows. Throws (fail closed)
 * when the directory is missing or holds no workflow files.
 */
export function scanWorkflows(root) {
  const dir = path.join(root, '.github', 'workflows');
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new Error(`no .github/workflows directory under ${root}`);
  }
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
    .sort();
  if (files.length === 0)
    throw new Error(`no workflow files in ${dir}; a vacuous pass is not a pass`);
  const violations = [];
  for (const f of files) {
    const rel = `.github/workflows/${f}`;
    violations.push(...checkWorkflowText(fs.readFileSync(path.join(dir, f), 'utf8'), rel));
  }
  return violations;
}

function main() {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const root = process.argv[2] ? path.resolve(process.argv[2]) : repoRoot;
  let violations;
  try {
    violations = scanWorkflows(root);
  } catch (error) {
    console.error(`check-workflows-lint: ${error.message}`);
    process.exit(2);
  }
  if (violations.length > 0) {
    console.error(`check-workflows-lint: ${violations.length} problem(s) in workflow files:`);
    for (const v of violations) console.error(`  ${v.file}: ${v.message}`);
    console.error(
      'Fix the workflow. See docs/devops-cicd.md, "Verifying a workflow change before it reaches master".'
    );
    process.exit(1);
  }
}

if (isMainScript(import.meta.url)) {
  main();
}

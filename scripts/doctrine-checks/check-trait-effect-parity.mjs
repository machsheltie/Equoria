#!/usr/bin/env node
// Doctrine: every trait effect the game has is an approved roster trait's effect with a live
// production consumer, applied in one place, proven by an integration test (Equoria-suky9).
//
// The source of truth is backend/modules/traits/rules/traitEffectMatrix.mjs, one row per
// roster trait (backend/modules/traits/rules/epigeneticTraits.mjs). This check holds the
// matrix and the backend code to each other, both ways:
//
//   T1  The matrix has exactly the roster: a row for a name off the roster, or a roster
//       trait without a row, fails.
//   T2  A row is 'active' with at least one effect, or 'informational' with none and a
//       reason. A trait whose player description is set must be 'active' (a described
//       trait advertises an effect, so it needs a consumer).
//   T3  Each effect is complete: a unique camelCase id, a known game loop and state gate,
//       boundary, formula, cap, stacking, summary, at least one owner authority, exactly
//       one appliedBy file (applied once) and at least one test.
//   T4  The consumer file exists, defines the consumer function, and names the trait
//       (or, for a reveal-ladder effect, its traitRevealSettings entry names it).
//   T5  An effect gated on an active trait reads the one active-trait gate
//       (isTraitActive / activeTraitKeys, or the familiarity rules' activeTraits set) in its
//       consumer file; a shared consumer, handed the active trait list, in its appliedBy file.
//   T6  The production files that call the consumer function are exactly appliedBy plus
//       previewBy: no call means the effect is not live; an undeclared caller would apply
//       the modifier a second time.
//   T7  Every listed test exists, at least one is an integration test, and one names the
//       trait.
//   T8  Reverse scan of backend production code: every trait named in an effect gate
//       (isTraitActive(x, 'name'), activeTraits.has('name'), a ...TraitKey = 'name'
//       constant, a rule's trait: / byTrait: 'name', or a discipline's beneficial /
//       detrimental list) must be a roster trait, and the file must be registered for that
//       trait in the matrix. A ghost name or an unregistered consumer fails.
//   T9  Every trait the reveal settings give a rule (curiousBoost, braveDesensitization,
//       groomCareSwitchOff, activeTraitSwitchOff) is on the roster and has a matrix effect
//       that names that setting.
//
// SCOPE: backend production .mjs/.js files; tests (__tests__, tests/), node_modules and
// generated caches are skipped. No database, no network; import-safe (main() only runs when
// this file is executed directly).

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const loops = new Set([
  'riddenShowScoring',
  'staffFamiliarity',
  'weeklyTraining',
  'foalTraitReveal',
]);
const stateGates = new Set(['active', 'carried']);
const camelCase = /^[a-z][a-zA-Z0-9]*$/;
const skippedDirs = new Set([
  'node_modules',
  '__tests__',
  'tests',
  'coverage',
  '.jest-cache',
  '.jest-cache-performance',
]);
const settingsFile = 'backend/modules/traits/config/traitRevealSettings.mjs';
const activeGateToken =
  /\bisTraitActive\(|\bactiveTraitKeys\(|\bactiveTraits\.has\(|\bactiveTraitSet\(/;

/** Repo-relative posix paths and text of the backend production source files. */
export function collectProductionFiles(repoRoot) {
  const files = new Map();
  const walk = (rel) => {
    for (const name of readdirSync(path.join(repoRoot, rel))) {
      const childRel = `${rel}/${name}`;
      const full = path.join(repoRoot, childRel);
      if (statSync(full).isDirectory()) {
        if (!skippedDirs.has(name)) {
          walk(childRel);
        }
      } else if (/\.(mjs|js)$/.test(name) && !/\.test\.(mjs|js)$/.test(name)) {
        files.set(childRel, readFileSync(full, 'utf8'));
      }
    }
  };
  walk('backend');
  return files;
}

/** Load the matrix, roster and reveal settings from the repository. */
export async function loadParityInputs(repoRoot) {
  const load = (rel) => import(pathToFileURL(path.join(repoRoot, rel)).href);
  const [matrixModule, rosterModule, settingsModule] = await Promise.all([
    load('backend/modules/traits/rules/traitEffectMatrix.mjs'),
    load('backend/modules/traits/rules/epigeneticTraits.mjs'),
    load(settingsFile),
  ]);
  const rosterIds = [...rosterModule.traitRosterIds];
  return {
    matrix: matrixModule.traitEffectMatrix,
    shared: matrixModule.sharedTraitConsumers,
    rosterIds,
    describedTraits: rosterIds.filter((id) => rosterModule.playerTraitDefinition(id)?.description),
    revealSettings: settingsModule.traitRevealSettings,
    files: collectProductionFiles(repoRoot),
    testExists: (rel) => existsSync(path.join(repoRoot, rel)),
    readTest: (rel) => readFileSync(path.join(repoRoot, rel), 'utf8'),
  };
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Code lines only: comment lines and import/re-export lines dropped. */
function codeLines(text) {
  return text.split('\n').filter((line) => {
    const trimmed = line.trim();
    return !(
      trimmed.startsWith('//') ||
      trimmed.startsWith('*') ||
      trimmed.startsWith('/*') ||
      /^import\b/.test(trimmed) ||
      /^export\s*\{[^}]*\}\s*from\b/.test(trimmed)
    );
  });
}

/** Whether `text` defines a function or const called `fn`. */
function defines(text, fn) {
  return new RegExp(
    `(?:function\\s+${escape(fn)}\\s*\\(|(?:const|let)\\s+${escape(fn)}\\s*=)`
  ).test(text);
}

/** Files whose code calls `fn(` (definitions excluded). */
function callerFiles(files, fn) {
  const call = new RegExp(`(?<![\\w.$])${escape(fn)}\\s*\\(`);
  const definition = new RegExp(`function\\s+${escape(fn)}\\s*\\(`);
  const callers = new Set();
  for (const [rel, text] of files) {
    if (codeLines(text).some((line) => call.test(line.replace(definition, '')))) {
      callers.add(rel);
    }
  }
  return callers;
}

/** The trait names each reveal-settings rule gives an effect to, by setting. */
function settingTraits(settings) {
  const named = [];
  if (settings?.curiousBoost?.trait) {
    named.push({ setting: 'curiousBoost', trait: settings.curiousBoost.trait });
  }
  if (settings?.braveDesensitization?.trait) {
    named.push({ setting: 'braveDesensitization', trait: settings.braveDesensitization.trait });
  }
  for (const trait of Object.keys(settings?.groomCareSwitchOff ?? {})) {
    named.push({ setting: 'groomCareSwitchOff', trait });
  }
  for (const [switched, rule] of Object.entries(settings?.activeTraitSwitchOff ?? {})) {
    named.push({ setting: 'activeTraitSwitchOff', trait: rule?.byTrait, switched });
  }
  return named;
}

/**
 * Trait names an effect gate in `text` refers to.
 *
 * `strict` names are trait names for certain: an isTraitActive / activeTraits.has call or a
 * ...TraitKey constant, and, in a trait-effect file (one that reads the active-trait gate or
 * declares a ...TraitKey), a rule's trait: / byTrait: value or a beneficial / detrimental
 * list entry. `loose` names come from the same rule and list shapes in other files, where
 * the words may be something else (a groom personality list, a coat-genetics "trait"): only
 * roster names among them are checked.
 * @returns {{strict:Set<string>, loose:Set<string>}}
 */
export function gatedTraitNames(text) {
  const strict = new Set();
  const loose = new Set();
  const code = codeLines(text).join('\n');
  const traitEffectFile = activeGateToken.test(code) || /\b[a-zA-Z]*TraitKey\b/.test(code);
  for (const pattern of [
    /\bisTraitActive\([^,()]*,\s*'([A-Za-z]+)'\s*\)/g,
    /\bactiveTraits\.has\(\s*'([A-Za-z]+)'\s*\)/g,
    /\b[a-zA-Z]*TraitKey\s*=\s*'([A-Za-z]+)'/g,
  ]) {
    for (const match of code.matchAll(pattern)) {
      strict.add(match[1]);
    }
  }
  const contextual = traitEffectFile ? strict : loose;
  for (const match of code.matchAll(/\b(?:trait|byTrait):\s*'([A-Za-z]+)'/g)) {
    contextual.add(match[1]);
  }
  for (const match of code.matchAll(/\b(?:beneficial|detrimental):\s*\[([^\]]*)\]/g)) {
    for (const quoted of match[1].matchAll(/'([A-Za-z]+)'/g)) {
      contextual.add(quoted[1]);
    }
  }
  return { strict, loose };
}

/**
 * Every parity problem, as `T<n> <message>` lines. Empty when the matrix and the code agree.
 * @param {object} input - see loadParityInputs
 * @returns {string[]}
 */
export function traitEffectParityProblems({
  matrix,
  shared = [],
  rosterIds,
  describedTraits = [],
  revealSettings = {},
  files,
  testExists,
  readTest,
}) {
  const problems = [];
  const roster = new Set(rosterIds);
  const rowNames = Object.keys(matrix ?? {});

  // T1
  for (const name of rowNames) {
    if (!roster.has(name)) {
      problems.push(`T1 effect row for "${name}", which is not a roster trait`);
    }
  }
  for (const trait of rosterIds) {
    if (!matrix?.[trait]) {
      problems.push(`T1 roster trait "${trait}" has no row in the effect matrix`);
    }
  }

  // T2
  for (const name of rowNames) {
    const row = matrix[name];
    const effects = Array.isArray(row?.effects) ? row.effects : [];
    if (row?.status === 'active' && effects.length === 0) {
      problems.push(`T2 "${name}" is active but lists no effect`);
    } else if (row?.status === 'informational' && (effects.length > 0 || !row.reason)) {
      problems.push(`T2 "${name}" is informational: it needs a reason and no effects`);
    } else if (row?.status !== 'active' && row?.status !== 'informational') {
      problems.push(`T2 "${name}" has unknown status ${JSON.stringify(row?.status)}`);
    }
  }
  for (const trait of describedTraits) {
    if (matrix?.[trait]?.status !== 'active') {
      problems.push(`T2 "${trait}" has a player description but no live effect`);
    }
  }

  // Registered files per trait (consumer, appliedBy and, for settings effects, the settings).
  const registered = new Map();
  const register = (trait, rel) => {
    if (!registered.has(trait)) {
      registered.set(trait, new Set());
    }
    registered.get(trait).add(rel);
  };

  const seenIds = new Set();
  const checkEffect = (owner, effect) => {
    const label = `${owner}.${effect?.id ?? '?'}`;
    // T3
    if (typeof effect?.id !== 'string' || !camelCase.test(effect.id)) {
      problems.push(`T3 ${label}: id must be camelCase`);
    } else if (seenIds.has(effect.id)) {
      problems.push(`T3 ${label}: duplicate effect id`);
    }
    seenIds.add(effect?.id);
    if (!loops.has(effect?.loop)) {
      problems.push(`T3 ${label}: unknown loop ${JSON.stringify(effect?.loop)}`);
    }
    if (!stateGates.has(effect?.stateGate)) {
      problems.push(`T3 ${label}: unknown stateGate ${JSON.stringify(effect?.stateGate)}`);
    }
    const textFields =
      owner === 'shared'
        ? ['boundary', 'formula']
        : ['boundary', 'formula', 'cap', 'stacking', 'summary'];
    for (const field of textFields) {
      if (typeof effect?.[field] !== 'string' || effect[field].trim() === '') {
        problems.push(`T3 ${label}: ${field} is missing`);
      }
    }
    if (
      !Array.isArray(effect?.authority) ||
      !effect.authority.some((a) => typeof a === 'string' && a.trim())
    ) {
      problems.push(`T3 ${label}: no owner authority`);
    }
    const appliedBy = Array.isArray(effect?.appliedBy) ? effect.appliedBy : [];
    if (appliedBy.length !== 1) {
      problems.push(
        `T3 ${label}: appliedBy must name exactly one file (applied once), got ${appliedBy.length}`
      );
    }
    const tests = Array.isArray(effect?.tests) ? effect.tests : [];
    if (tests.length === 0) {
      problems.push(`T3 ${label}: no test listed`);
    }

    // T4
    const { file, fn, setting } = effect?.consumer ?? {};
    const consumerText = files.get(file);
    if (consumerText === undefined) {
      problems.push(`T4 ${label}: consumer file ${file} is not a backend production file`);
    } else if (typeof fn !== 'string' || !defines(consumerText, fn)) {
      problems.push(`T4 ${label}: ${file} does not define ${fn}`);
    } else if (owner !== 'shared') {
      const namedInFile = consumerText.includes(`'${owner}'`);
      const namedInSetting =
        setting &&
        settingTraits(revealSettings).some((s) => s.setting === setting && s.trait === owner);
      if (!namedInFile && !namedInSetting) {
        problems.push(`T4 ${label}: neither ${file} nor a reveal setting names "${owner}"`);
      }
    }

    // T5
    if (effect?.stateGate === 'active') {
      // A trait's own effect asks the gate where it is computed; a shared consumer is handed
      // the active trait list by its one boundary file.
      const gateFiles = owner === 'shared' ? appliedBy : [file];
      if (!gateFiles.some((rel) => activeGateToken.test(files.get(rel) ?? ''))) {
        problems.push(`T5 ${label}: ${gateFiles.join(', ')} never reads the active-trait gate`);
      }
    }

    // T6
    if (consumerText !== undefined && typeof fn === 'string') {
      const declared = new Set([
        ...appliedBy,
        ...(Array.isArray(effect?.previewBy) ? effect.previewBy : []),
      ]);
      const actual = callerFiles(files, fn);
      for (const rel of actual) {
        if (!declared.has(rel)) {
          problems.push(
            `T6 ${label}: ${rel} calls ${fn} but is not declared (a second application?)`
          );
        }
      }
      for (const rel of declared) {
        if (!actual.has(rel)) {
          problems.push(`T6 ${label}: ${rel} is declared but never calls ${fn} (not live)`);
        }
      }
    }

    // T7
    const present = tests.filter((rel) => {
      if (!testExists(rel)) {
        problems.push(`T7 ${label}: test ${rel} does not exist`);
        return false;
      }
      return true;
    });
    if (present.length > 0 && !present.some((rel) => rel.endsWith('.integration.test.mjs'))) {
      problems.push(`T7 ${label}: no integration test listed`);
    }
    if (
      owner !== 'shared' &&
      present.length > 0 &&
      !present.some((rel) => readTest(rel).includes(`'${owner}'`))
    ) {
      problems.push(`T7 ${label}: no listed test names "${owner}"`);
    }

    if (owner !== 'shared') {
      register(owner, file);
      appliedBy.forEach((rel) => register(owner, rel));
      if (setting) {
        register(owner, settingsFile);
      }
    }
  };

  for (const name of rowNames) {
    for (const effect of matrix[name]?.effects ?? []) {
      checkEffect(name, effect);
    }
  }
  for (const effect of shared) {
    checkEffect('shared', effect);
  }

  // T8
  for (const [rel, text] of files) {
    const { strict, loose } = gatedTraitNames(text);
    for (const name of new Set([...strict, ...[...loose].filter((n) => roster.has(n))])) {
      if (!roster.has(name)) {
        problems.push(`T8 ${rel} gives an effect to "${name}", which is not a roster trait`);
      } else if (!registered.get(name)?.has(rel)) {
        problems.push(`T8 ${rel} gives "${name}" an effect the matrix does not register there`);
      }
    }
  }

  // T9
  for (const { setting, trait, switched } of settingTraits(revealSettings)) {
    for (const name of [trait, switched].filter(Boolean)) {
      if (!roster.has(name)) {
        problems.push(`T9 reveal setting ${setting} names "${name}", which is not a roster trait`);
      }
    }
    const effects = matrix?.[trait]?.effects ?? [];
    if (!effects.some((effect) => effect.consumer?.setting === setting)) {
      problems.push(`T9 reveal setting ${setting} gives "${trait}" a rule with no matrix effect`);
    }
  }

  return problems;
}

async function main() {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const problems = traitEffectParityProblems(await loadParityInputs(repoRoot));
  if (problems.length > 0) {
    console.error('\nTrait effect parity (Equoria-suky9): the matrix and the code disagree.');
    for (const problem of problems) {
      console.error(`  ${problem}`);
    }
    console.error(
      '\nFix the code or backend/modules/traits/rules/traitEffectMatrix.mjs; never add an effect the owner has not ruled.'
    );
    process.exit(1);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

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
//   T5  An effect gated on an active trait has the one active-trait gate (isTraitActive /
//       activeTraitKeys, or the familiarity rules' activeTraits set) somewhere in its consumer
//       file; a shared consumer, handed the active trait list, in its appliedBy file. This is
//       a per-FILE presence check only; T10 is what holds each decision to the gate.
//   T6  The production files that call the consumer function are exactly appliedBy plus
//       previewBy: no call means the effect is not live; an undeclared caller would apply
//       the modifier a second time.
//   T7  Every listed test exists, at least one is an integration test, and one names the
//       trait.
//   T8  Reverse scan of backend production code: every trait named in an effect gate
//       (isTraitActive(x, 'name'), activeTraits.has('name'), a ...TraitKey = 'name'
//       constant, a rule's trait: / byTrait: 'name', or a name a beneficial / detrimental
//       list can hold) must be a roster trait, and the file must be registered for that
//       trait in the matrix (consumer, appliedBy or advertisedBy). A ghost name or an
//       unregistered consumer fails. A beneficial / detrimental list is found as a property
//       value, a shorthand property, an assignment (x.beneficial = …) or a push / unshift /
//       concat / splice, and resolved through ternaries (both branches), || and ?? (both
//       sides), && (the right side), parentheses, array literals and spreads, quoted names,
//       Object.freeze(…), .filter(…) / .slice(…), and identifiers bound by a const in the
//       same file or by one exported const elsewhere (a braveTraitKey resolves to 'brave').
//       Anything else (a call result, a let, a parameter, a ['beneficial'] key) cannot be
//       resolved and FAILS unless unresolvedAdvertisementAllowlist names it with a reason.
//   T9  Every trait the reveal settings give a rule (curiousBoost, braveDesensitization,
//       groomCareSwitchOff, activeTraitSwitchOff) is on the roster and has a matrix effect
//       that names that setting.
//   T10 Per decision: no production code reads a horse's raw positive / negative / hidden /
//       dormant trait lists except the functions rawTraitListAllowlist names, each with a
//       reason (the gate itself, the roster, the reveal ladder and its writers, inheritance,
//       display of revealed names, a maintenance backfill). A read is a property access
//       (m.positive, m?.dormant), a quoted key (m['hidden']), a destructured key
//       (const { negative } = m, ({ positive }) => …), a list name passed as an argument or
//       looped over (read(m, 'positive'), ['positive', 'negative']), or a call to a display
//       helper that hands back a raw list (visibleTraitKeys, dormantTraitKeys,
//       hiddenTraitSet). Each read is attributed to its top-level function (or class
//       method); a read in any other function fails, in any file, gate user or not. A read
//       line that also names a roster trait (a quoted name or a ...TraitKey) fails even
//       inside an allowlisted function: a trait decision made on the raw list. An allowlist
//       entry that matches no read is stale and fails. Not seen: a single list name held in
//       a variable and used as a computed key (const key = 'dormant'; m[key]),
//       Object.values / Object.entries over the whole column, and, inside an allowlisted
//       function, a raw list read on one line and tested for a trait on a later line; the
//       integration test inactiveTraitsInertEverywhere is the behavioural backstop there.
//
// Source is read through a small lexer (lexSource): comments are dropped and string,
// template and regex text is blanked, so a permission string like 'traits.hidden.view' or a
// commented-out read is not a read.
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

const regexAfterWord = new Set([
  'return',
  'typeof',
  'case',
  'do',
  'else',
  'in',
  'of',
  'void',
  'yield',
  'await',
  'delete',
  'throw',
  'new',
]);

/**
 * Two same-length views of a source file: `code` with comments blanked, and `blank` with
 * comments AND the text inside string, template and regex literals blanked (quotes, `${`
 * and `}` kept). Line breaks are kept in both, so an index or line number is the same in
 * the file, `code` and `blank`.
 * @param {string} text
 * @returns {{code: string, blank: string}}
 */
export function lexSource(text) {
  const code = [];
  const blank = [];
  const n = text.length;
  const templateDepths = []; // open `${` expressions: brace depth inside each
  let i = 0;
  const space = (ch) => (ch === '\n' ? '\n' : ' ');
  const put = (c, b = c) => {
    code.push(c);
    blank.push(b);
  };
  const regexAllowed = () => {
    let j = code.length - 1;
    while (j >= 0 && /\s/.test(code[j])) {
      j--;
    }
    if (j < 0) {
      return true;
    }
    if (/[\w$]/.test(code[j])) {
      let k = j;
      while (k >= 0 && /[\w$]/.test(code[k])) {
        k--;
      }
      return regexAfterWord.has(code.slice(k + 1, j + 1).join(''));
    }
    return !/[)\]}]/.test(code[j]);
  };
  // Template text up to its closing backtick or the next `${`.
  const templateText = () => {
    while (i < n) {
      const ch = text[i];
      if (ch === '\\') {
        put(ch, ' ');
        if (i + 1 < n) {
          put(text[i + 1], space(text[i + 1]));
        }
        i += 2;
      } else if (ch === '`') {
        put('`');
        i++;
        return;
      } else if (ch === '$' && text[i + 1] === '{') {
        put('$');
        put('{');
        i += 2;
        templateDepths.push(0);
        return;
      } else {
        put(ch, space(ch));
        i++;
      }
    }
  };
  while (i < n) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '/' && next === '/') {
      while (i < n && text[i] !== '\n') {
        put(' ');
        i++;
      }
    } else if (ch === '/' && next === '*') {
      put(' ');
      put(' ');
      i += 2;
      while (i < n && !(text[i] === '*' && text[i + 1] === '/')) {
        put(space(text[i]));
        i++;
      }
      if (i < n) {
        put(' ');
        put(' ');
        i += 2;
      }
    } else if (ch === "'" || ch === '"') {
      put(ch);
      i++;
      while (i < n && text[i] !== ch && text[i] !== '\n') {
        if (text[i] === '\\' && i + 1 < n) {
          put(text[i], ' ');
          put(text[i + 1], space(text[i + 1]));
          i += 2;
        } else {
          put(text[i], ' ');
          i++;
        }
      }
      if (i < n && text[i] === ch) {
        put(ch);
        i++;
      }
    } else if (ch === '`') {
      put('`');
      i++;
      templateText();
    } else if (ch === '/' && regexAllowed()) {
      put('/');
      i++;
      let inClass = false;
      while (i < n && text[i] !== '\n') {
        const c = text[i];
        if (c === '\\' && i + 1 < n) {
          put(c, ' ');
          put(text[i + 1], ' ');
          i += 2;
          continue;
        }
        if (c === '/' && !inClass) {
          break;
        }
        if (c === '[') {
          inClass = true;
        } else if (c === ']') {
          inClass = false;
        }
        put(c, ' ');
        i++;
      }
      if (i < n && text[i] === '/') {
        put('/');
        i++;
      }
    } else if (ch === '}' && templateDepths.length > 0 && templateDepths.at(-1) === 0) {
      templateDepths.pop();
      put('}');
      i++;
      templateText();
    } else {
      if (templateDepths.length > 0 && ch === '{') {
        templateDepths[templateDepths.length - 1]++;
      } else if (templateDepths.length > 0 && ch === '}') {
        templateDepths[templateDepths.length - 1]--;
      }
      put(ch);
      i++;
    }
  }
  return { code: code.join(''), blank: blank.join('') };
}

/** Index of the bracket matching the opener at `open` in blanked text, or -1. */
function matchingBracket(blank, open) {
  let depth = 0;
  for (let i = open; i < blank.length; i++) {
    if ('([{'.includes(blank[i])) {
      depth++;
    } else if (')]}'.includes(blank[i])) {
      depth--;
      if (depth === 0) {
        return i;
      }
    }
  }
  return -1;
}

/** End (exclusive) of the expression starting at `start`: a top-level , ; or closing bracket. */
function expressionEnd(blank, start) {
  let depth = 0;
  for (let i = start; i < blank.length; i++) {
    const c = blank[i];
    if ('([{'.includes(c)) {
      depth++;
    } else if (')]}'.includes(c)) {
      if (depth === 0) {
        return i;
      }
      depth--;
    } else if ((c === ',' || c === ';') && depth === 0) {
      return i;
    }
  }
  return blank.length;
}

/**
 * The name of the top-level declaration each line belongs to (a function, a const, a class
 * method as Class.method), '(module)' for top-level statements. Prettier keeps top-level
 * code at column 0, so a column-0 declaration starts a new owner.
 * @param {string} blank - lexSource(text).blank
 * @returns {string[]} one owner per line (index 0 = line 1)
 */
export function lineOwners(blank) {
  const owners = [];
  let owner = '(module)';
  let className = null;
  for (const line of blank.split('\n')) {
    const declared =
      /^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/.exec(line) ??
      /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/.exec(line);
    const classDeclared = /^(?:export\s+)?(?:default\s+)?class\s+([A-Za-z_$][\w$]*)/.exec(line);
    const method =
      className &&
      /^ {2}(?:static\s+)?(?:async\s+)?(?:get\s+|set\s+)?([A-Za-z_$][\w$]*)\s*\([^)]*\)?\s*\{?/.exec(
        line
      );
    if (classDeclared) {
      className = classDeclared[1];
      owner = className;
    } else if (declared) {
      className = null;
      owner = declared[1];
    } else if (method && !/^ {2}(?:if|for|while|switch|return|catch)\b/.test(line)) {
      owner = `${className}.${method[1]}`;
    } else if (/^[^\s})\]]/.test(line)) {
      className = null;
      owner = '(module)';
    }
    owners.push(owner);
  }
  return owners;
}

const listNames = 'positive|negative|hidden|dormant';
const listKey = new RegExp(`(?:^|,)\\s*(?:${listNames})\\s*(?=[,:=]|$)`);
const quotedList = `(['"])(?:${listNames})\\1`;

/** Each way a line can read a horse's raw trait lists, on lexSource views. */
const rawReadForms = [
  // m.positive, m?.dormant (a spread like ...hidden is an identifier, not a read)
  {
    form: 'property',
    view: 'blank',
    re: new RegExp(`(?:\\?\\.|(?<!\\.)\\.)\\s*(?:${listNames})\\b`, 'g'),
  },
  // m['hidden']
  { form: 'quoted key', view: 'code', re: new RegExp(`\\[\\s*${quotedList}\\s*\\]`, 'g') },
  // const { negative } = m
  {
    form: 'destructuring',
    view: 'blank',
    re: /\b(?:const|let|var)\s*\{([^{}]*)\}\s*=/g,
    keys: true,
  },
  // ({ positive }) => …, function f({ positive }) { … }
  {
    form: 'destructuring',
    view: 'blank',
    re: /\{([^{}]*)\}\s*(?:=\s*\{\s*\}\s*)?\)\s*(?:=>|\{)/g,
    keys: true,
  },
  // read(m, 'positive'), or a list of list names to loop over: ['positive', 'negative']
  {
    form: 'list-name argument',
    view: 'code',
    re: new RegExp(`[(,]\\s*${quotedList}\\s*(?=[,)])`, 'g'),
  },
  {
    form: 'list-name array',
    view: 'code',
    re: new RegExp(`\\[\\s*${quotedList}\\s*,\\s*(['"])(?:${listNames})\\2`, 'g'),
  },
  // the display helpers that hand back a raw list
  {
    form: 'display list helper',
    view: 'blank',
    re: /(?<!function\s+)\b(?:visibleTraitKeys|dormantTraitKeys|hiddenTraitSet)\s*\(/g,
  },
];

/**
 * Every place `text` reads a horse's raw positive / negative / hidden / dormant trait list.
 * @returns {{line:number, owner:string, forms:string[]}[]} one entry per line, line 1-based
 */
export function rawTraitListReads(text) {
  const views = lexSource(text);
  const owners = lineOwners(views.blank);
  const lineStarts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') {
      lineStarts.push(i + 1);
    }
  }
  const lineOf = (index) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= index) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return lo + 1;
  };
  const byLine = new Map();
  for (const { form, view, re, keys } of rawReadForms) {
    for (const match of views[view].matchAll(re)) {
      if (keys && !match[1].split(/(?=,)/).some((part) => listKey.test(part))) {
        continue;
      }
      const line = lineOf(match.index + (match[0].length - match[0].trimStart().length));
      if (!byLine.has(line)) {
        byLine.set(line, new Set());
      }
      byLine.get(line).add(form);
    }
  }
  return [...byLine.entries()]
    .sort(([a], [b]) => a - b)
    .map(([line, forms]) => ({ line, owner: owners[line - 1], forms: [...forms] }));
}

/**
 * Production code that may read the raw trait lists, by file and top-level function, each
 * with its reason. Anything else that reads them fails T10: a trait effect asks the
 * active-trait gate instead. Keep it narrow; an entry that matches no raw read is stale.
 */
const traitsDir = 'backend/modules/traits';
export const rawTraitListAllowlist = Object.freeze([
  {
    file: `${traitsDir}/rules/activeTraitState.mjs`,
    functions: ['activeTraitKeys'],
    reason: 'the active-trait gate itself: the one reader every trait effect asks',
  },
  {
    file: `${traitsDir}/rules/epigeneticTraits.mjs`,
    functions: ['traitDefinitions'],
    reason: "the roster: names each trait's polarity ('positive' / 'negative'); reads no horse",
  },
  {
    file: `${traitsDir}/rules/activeTraitSwitchOff.mjs`,
    functions: ['applyActiveTraitSwitchOff'],
    reason: 'reveal-ladder writer: moves a switched-off trait from its list to dormant',
  },
  {
    file: `${traitsDir}/services/traitRevealEngine.mjs`,
    functions: ['revealSettingsReady', 'traitArrays', 'applyTraitDay', 'evaluateHorseTraitReveal'],
    reason:
      "the reveal engine: checks the settings' per-polarity day counts, normalises the stored lists, reveals and switches traits off by moving them between lists, and writes them back",
  },
  {
    file: `${traitsDir}/services/epigeneticModifiersWrites.mjs`,
    functions: ['appendEpigeneticTraits'],
    reason: 'writer: appends traits to the stored lists',
  },
  {
    file: `${traitsDir}/services/applyEpigeneticTraitsAtBirth.mjs`,
    functions: ['birthStates', 'stateOnParent'],
    reason:
      "inheritance at birth: a parent's carried state sets the foal's starting state (hidden, dormant or active); no effect",
  },
  {
    file: 'backend/modules/horses/services/foalingService.mjs',
    functions: ['collectEpigeneticTraits', 'collectActiveTraits', 'createFoalFromPregnancy'],
    reason:
      "inheritance at foaling: the parents' carried and revealed lists feed the foal's traits",
  },
  {
    file: 'backend/modules/horses/services/foalMilestoneService.mjs',
    functions: ['hasDiscoveredEpigeneticTrait'],
    reason: 'lifecycle milestone: whether any trait has been revealed; no trait-specific effect',
  },
  {
    file: `${traitsDir}/services/publicTraitView.mjs`,
    functions: [
      'hiddenTraitSet',
      'publicTraitModifiers',
      'dormantTraitKeys',
      'visibleTraitKeys',
      'withPublicTraitModifiers',
      'withoutHiddenTraitHistory',
    ],
    reason: 'display: builds the revealed / dormant view a player may see and strips hidden names',
  },
  {
    file: `${traitsDir}/controllers/traitController.mjs`,
    functions: ['getHorseTraits', 'markHorseTraitsSeen'],
    reason: "display: the horse's revealed and dormant traits with their authored names",
  },
  {
    file: 'backend/app/queries/horseVisitQuery.mjs',
    functions: ['getHorseVisit', 'traitDiscoveryOf'],
    reason: "display: a visited horse's revealed traits",
  },
  {
    file: 'backend/modules/marketplace/controllers/horseSearchController.mjs',
    functions: ['toSearchRow'],
    reason: "display: a search row's revealed traits and their labels",
  },
  {
    file: 'backend/modules/breeding/services/predictionHorseView.mjs',
    functions: ['withoutHidden'],
    reason: 'display: removes hidden trait names from a horse handed to the breeding prediction',
  },
  {
    file: 'backend/scripts/backfill-traitless-horse-hidden-traits.mjs',
    functions: ['traitListKeys', 'fillHorse'],
    reason: 'maintenance backfill: gives traitless horses hidden roster traits; no effect',
  },
]);

/**
 * beneficial / detrimental expressions the check cannot resolve to names, by file and the
 * exact expression text (whitespace collapsed), each with its reason. Empty: every live
 * list resolves.
 */
export const unresolvedAdvertisementAllowlist = Object.freeze([]);

const collapse = (s) => s.replace(/\s+/g, ' ').trim();

/**
 * The names a beneficial / detrimental value expression can hold.
 * @param {{code:string, blank:string}} expr - same-length code and blanked slices
 * @param {{file:string, files:Map<string,string>, views:Function, depth:number, seen:Set}} ctx
 * @returns {{names:string[], unresolved:string[]}}
 */
function resolveListExpression(expr, ctx) {
  const out = { names: [], unresolved: [] };
  const add = (r) => {
    out.names.push(...r.names);
    out.unresolved.push(...r.unresolved);
  };
  const lead = expr.blank.length - expr.blank.trimStart().length;
  const trail = expr.blank.length - expr.blank.trimEnd().length;
  const code = expr.code.slice(lead, expr.code.length - trail);
  const blank = expr.blank.slice(lead, expr.blank.length - trail);
  const sub = (from, to) => ({ code: code.slice(from, to), blank: blank.slice(from, to) });
  const fail = () => ({ names: [], unresolved: [collapse(code)] });
  if (blank === '' || blank === 'undefined' || blank === 'null') {
    return out;
  }
  if (ctx.depth > 8) {
    return fail();
  }
  const deeper = { ...ctx, depth: ctx.depth + 1 };
  // ( … )
  if (blank[0] === '(' && matchingBracket(blank, 0) === blank.length - 1) {
    return resolveListExpression(sub(1, blank.length - 1), deeper);
  }
  // Top-level operators: a ? b : c (both branches), a || b / a ?? b (both), a && b (b).
  let depth = 0;
  let question = -1;
  let colon = -1;
  let nested = 0;
  const ors = [];
  const ands = [];
  for (let i = 0; i < blank.length; i++) {
    const c = blank[i];
    if ('([{'.includes(c)) {
      depth++;
    } else if (')]}'.includes(c)) {
      depth--;
    } else if (depth === 0) {
      const two = blank.slice(i, i + 2);
      if (two === '||' || two === '??') {
        ors.push(i);
        i++;
      } else if (two === '&&') {
        ands.push(i);
        i++;
      } else if (two === '?.') {
        i++;
      } else if (c === '?') {
        if (question === -1) {
          question = i;
        } else {
          nested++;
        }
      } else if (c === ':' && question !== -1) {
        if (nested === 0 && colon === -1) {
          colon = i;
        } else {
          nested--;
        }
      }
    }
  }
  if (question !== -1 && colon !== -1) {
    add(resolveListExpression(sub(question + 1, colon), deeper));
    add(resolveListExpression(sub(colon + 1, blank.length), deeper));
    return out;
  }
  if (ors.length > 0) {
    let from = 0;
    for (const at of ors) {
      add(resolveListExpression(sub(from, at), deeper));
      from = at + 2;
    }
    add(resolveListExpression(sub(from, blank.length), deeper));
    return out;
  }
  if (ands.length > 0) {
    return resolveListExpression(sub(ands.at(-1) + 2, blank.length), deeper);
  }
  // [ a, 'b', ...c ]
  if (blank[0] === '[' && matchingBracket(blank, 0) === blank.length - 1) {
    let from = 1;
    while (from < blank.length - 1) {
      const end = expressionEnd(blank, from);
      const element = sub(from, end);
      const trimmed = element.blank.trimStart();
      if (trimmed.startsWith('...')) {
        const at = from + (element.blank.length - trimmed.length) + 3;
        add(resolveListExpression(sub(at, end), deeper));
      } else {
        add(resolveListExpression(element, deeper));
      }
      from = end + 1;
    }
    return out;
  }
  // 'name'
  if (/^(['"`]) *\1$/.test(blank) && !code.includes('${')) {
    return { names: [code.slice(1, -1)], unresolved: [] };
  }
  // Object.freeze( … ), and x.filter( … ) / x.slice( … ), which can only drop names
  const freeze = /^Object\.freeze\s*\(/.exec(blank);
  if (freeze && matchingBracket(blank, freeze[0].length - 1) === blank.length - 1) {
    return resolveListExpression(sub(freeze[0].length, blank.length - 1), deeper);
  }
  const subset = /\.\s*(?:filter|slice)\s*\($/;
  if (blank.endsWith(')')) {
    for (let open = blank.length - 1; open >= 0; open--) {
      if (blank[open] === '(' && matchingBracket(blank, open) === blank.length - 1) {
        const head = blank.slice(0, open + 1);
        const method = subset.exec(head);
        if (method) {
          return resolveListExpression(sub(0, method.index), deeper);
        }
        break;
      }
    }
  }
  // An identifier: every const of that name in this file (all of them, so a same-named
  // const in another function cannot hide one), else the one exported const elsewhere. A
  // let / var, or no single home, cannot be resolved.
  if (/^[A-Za-z_$][\w$]*$/.test(blank)) {
    const key = `${ctx.file}#${blank}`;
    if (ctx.seen.has(key)) {
      return fail();
    }
    const seen = new Set([...ctx.seen, key]);
    const own = ctx.views(ctx.file);
    const declaration = new RegExp(`\\b(const|let|var)\\s+${escape(blank)}\\s*=(?![=>])`, 'g');
    let homes = [...own.blank.matchAll(declaration)].map((at) => ({
      file: ctx.file,
      views: own,
      at,
    }));
    if (homes.some((home) => home.at[1] !== 'const')) {
      return fail();
    }
    if (homes.length === 0) {
      const exported = new RegExp(`\\bexport\\s+const\\s+${escape(blank)}\\s*=(?![=>])`);
      for (const rel of ctx.files.keys()) {
        const views = ctx.views(rel);
        const at = exported.exec(views.blank);
        if (at) {
          homes.push({ file: rel, views, at });
        }
      }
      if (homes.length !== 1) {
        homes = [];
      }
    }
    if (homes.length === 0) {
      return fail();
    }
    for (const home of homes) {
      const start = home.at.index + home.at[0].length;
      const end = expressionEnd(home.views.blank, start);
      add(
        resolveListExpression(
          { code: home.views.code.slice(start, end), blank: home.views.blank.slice(start, end) },
          { ...deeper, file: home.file, seen }
        )
      );
    }
    return out;
  }
  return fail();
}

/**
 * Every beneficial / detrimental list `text` builds (a property value, a shorthand
 * property, an assignment or a push), resolved to the names it can hold.
 * @returns {{property:string, expression:string, names:string[], unresolved:string[]}[]}
 */
export function advertisedLists(rel, files, views) {
  const own = views(rel);
  const lists = [];
  const resolveAt = (property, start, end, text = null) => {
    const expr = text ?? { code: own.code.slice(start, end), blank: own.blank.slice(start, end) };
    const result = resolveListExpression(expr, {
      file: rel,
      files,
      views,
      depth: 0,
      seen: new Set(),
    });
    lists.push({ property, expression: collapse(expr.code), ...result });
  };
  for (const m of own.blank.matchAll(/[{,]\s*(beneficial|detrimental)\s*:/g)) {
    const start = m.index + m[0].length;
    resolveAt(m[1], start, expressionEnd(own.blank, start));
  }
  for (const m of own.blank.matchAll(/[{,]\s*(beneficial|detrimental)\s*(?=[,}])/g)) {
    resolveAt(m[1], 0, 0, { code: m[1], blank: m[1] });
  }
  for (const m of own.blank.matchAll(/\.\s*(beneficial|detrimental)\s*=(?![=>])/g)) {
    const start = m.index + m[0].length;
    resolveAt(m[1], start, expressionEnd(own.blank, start));
  }
  for (const m of own.blank.matchAll(
    /\.\s*(beneficial|detrimental)\s*\.\s*(?:push|unshift|concat|splice)\s*\(/g
  )) {
    const open = m.index + m[0].length - 1;
    const close = matchingBracket(own.blank, open);
    if (close === -1) {
      lists.push({ property: m[1], expression: m[0], names: [], unresolved: [m[0]] });
      continue;
    }
    resolveAt(m[1], 0, 0, {
      code: `[${own.code.slice(open + 1, close)}]`,
      blank: `[${own.blank.slice(open + 1, close)}]`,
    });
  }
  for (const m of own.code.matchAll(/\[\s*(['"])(beneficial|detrimental)\1\s*\]/g)) {
    lists.push({
      property: m[2],
      expression: collapse(m[0]),
      names: [],
      unresolved: [collapse(m[0])],
    });
  }
  return lists;
}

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
 * names a ...TraitKey), a rule's trait: / byTrait: value or a name a beneficial /
 * detrimental list can hold (`advertised`, from advertisedLists). `loose` names come from the
 * same rule and list shapes in other files, where the words may be something else (a groom
 * personality list, a coat-genetics "trait"): only roster names among them are checked.
 * @param {string} text
 * @param {{names:string[]}[]} [advertised] - advertisedLists for the same file
 * @returns {{strict:Set<string>, loose:Set<string>}}
 */
export function gatedTraitNames(text, advertised = []) {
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
  for (const list of advertised) {
    list.names.forEach((name) => contextual.add(name));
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
  rawReadAllowlist = rawTraitListAllowlist,
  advertisementAllowlist = unresolvedAdvertisementAllowlist,
}) {
  const problems = [];
  const roster = new Set(rosterIds);
  const lexed = new Map();
  const views = (rel) => {
    if (!lexed.has(rel)) {
      lexed.set(rel, lexSource(files.get(rel) ?? ''));
    }
    return lexed.get(rel);
  };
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

    // advertisedBy: files that tell the player the effect exists (a discipline's beneficial
    // list), registered for the trait so T8 accepts the list there.
    const advertisedBy = effect?.advertisedBy ?? [];
    if (!Array.isArray(advertisedBy)) {
      problems.push(`T3 ${label}: advertisedBy must be a list of files`);
    } else {
      for (const rel of advertisedBy) {
        if (!files.has(rel)) {
          problems.push(`T3 ${label}: advertisedBy file ${rel} is not a backend production file`);
        }
      }
    }

    if (owner !== 'shared') {
      register(owner, file);
      appliedBy.forEach((rel) => register(owner, rel));
      if (Array.isArray(advertisedBy)) {
        advertisedBy.forEach((rel) => register(owner, rel));
      }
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
  const allowedOpaque = new Set(
    advertisementAllowlist
      .filter((entry) => typeof entry?.reason === 'string' && entry.reason.trim())
      .map((entry) => `${entry.file}#${collapse(entry.expression ?? '')}`)
  );
  for (const [rel, text] of files) {
    const advertised = /\b(?:beneficial|detrimental)\b/.test(text)
      ? advertisedLists(rel, files, views)
      : [];
    for (const list of advertised) {
      for (const expression of list.unresolved) {
        if (!allowedOpaque.has(`${rel}#${expression}`)) {
          problems.push(
            `T8 ${rel}: a ${list.property} list cannot be resolved to trait names (${expression}); write it with quoted names or ...TraitKey constants, or add it to unresolvedAdvertisementAllowlist with a reason`
          );
        }
      }
    }
    const { strict, loose } = gatedTraitNames(text, advertised);
    for (const name of new Set([...strict, ...[...loose].filter((n) => roster.has(n))])) {
      if (!roster.has(name)) {
        problems.push(`T8 ${rel} gives an effect to "${name}", which is not a roster trait`);
      } else if (!registered.get(name)?.has(rel)) {
        problems.push(`T8 ${rel} gives "${name}" an effect the matrix does not register there`);
      }
    }
  }

  // T10
  const traitKeyConstants = new Map();
  for (const rel of files.keys()) {
    for (const m of views(rel).code.matchAll(/\b([a-zA-Z]*TraitKey)\s*=\s*'([A-Za-z]+)'/g)) {
      traitKeyConstants.set(m[1], m[2]);
    }
  }
  const allowed = new Map();
  for (const entry of rawReadAllowlist) {
    const label = `${entry?.file} ${JSON.stringify(entry?.functions)}`;
    if (typeof entry?.reason !== 'string' || !entry.reason.trim()) {
      problems.push(`T10 raw-read allowlist entry ${label} has no reason`);
      continue;
    }
    for (const fn of entry.functions ?? []) {
      allowed.set(`${entry.file}#${fn}`, false);
    }
  }
  for (const [rel, text] of files) {
    if (
      !/\b(?:positive|negative|hidden|dormant|visibleTraitKeys|dormantTraitKeys|hiddenTraitSet)\b/.test(
        text
      )
    ) {
      continue;
    }
    const codeByLine = views(rel).code.split('\n');
    for (const { line, owner, forms } of rawTraitListReads(text)) {
      const key = `${rel}#${owner}`;
      if (allowed.has(key)) {
        allowed.set(key, true);
      } else {
        problems.push(
          `T10 ${rel}:${line} ${owner} reads the raw trait lists (${forms.join(', ')}) outside the active-trait gate: decide a trait effect with isTraitActive / activeTraitKeys, or allowlist a non-effect read in rawTraitListAllowlist with a reason`
        );
      }
      const named = new Set();
      const lineCode = codeByLine[line - 1] ?? '';
      for (const m of lineCode.matchAll(/(['"])([A-Za-z]+)\1/g)) {
        if (roster.has(m[2])) {
          named.add(m[2]);
        }
      }
      for (const m of lineCode.matchAll(/\b([a-zA-Z]*TraitKey)\b/g)) {
        named.add(traitKeyConstants.get(m[1]) ?? m[1]);
      }
      for (const name of named) {
        problems.push(
          `T10 ${rel}:${line} ${owner} decides "${name}" on the raw list; ask isTraitActive / activeTraitKeys`
        );
      }
    }
  }
  for (const [key, used] of allowed) {
    if (!used) {
      const [file, fn] = key.split('#');
      problems.push(`T10 raw-read allowlist entry ${file} ${fn} matches no raw read (remove it)`);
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

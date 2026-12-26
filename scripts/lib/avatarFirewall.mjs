// Rule R6 of the module dependency gate: the avatar firewall (Equoria-e31ko.1, design
// draft X-02). Cosmetic data (the avatar document, the wardrobe) must never reach, or
// be reached from, anything that scores, prices, rewards, ranks or gates a horse or a
// player. Pure and root-relative so a test can plant a violation in a temporary tree.
//
// What it checks (each violation is `R6 <file>:<line> <message>`):
//   1. Protected family: every file under backend/ whose name starts with `avatar` or
//      `attire` (case-insensitive) must be `.mjs` (no cosmetic data files).
//   2. Walk: from every production file of the 17 forbidden domains, every static import,
//      re-export and literal dynamic import is resolved and followed (through barrels by
//      the imported names only). Reaching a protected file fails, except the write seam
//      `grantAttireEntryTx` (and its id helper) imported from the users barrel. A
//      non-literal dynamic import() in a forbidden-domain file fails (it cannot be walked).
//   3. Token rule: the text `avatar` or `attire` (outside comments) in a forbidden-domain
//      file, or in a shared-layer file the walk visits, fails.
//   4. Wardrobe rule: the text `attireEntr` or `attire_entries` (outside comments) in ANY
//      other production file under backend/ fails.
//   5. Schema rule: `User.attireEntries AttireEntry[]` is the only field of that type
//      outside the AttireEntry model.
//   6. Migration rule: a migration statement holding `avatar` or `attire` must be exactly
//      one of the pinned declarations.
//   7. Structure rule (avatarFirewallStructure.mjs): every protected production file keeps
//      its export forms plain and lets no query fragment leave a Prisma call, including
//      Prisma arguments built a step at a time.
//   8. Seam call shape (avatarFirewallSeam.mjs): every reviewed seam file calls the grant
//      seam only as `await grantAttireEntryTx(tx, { ... });` inside its own transaction,
//      with nothing after it that survives a refusal and no catch that can observe it.
//   9. Grant access: only reviewed backend files may name the grant or its registration port.
// Tests (`__tests__`, `tests`, `*.test.*`) are not production files and are never walked.

import fs from 'node:fs';
import path from 'node:path';
import { readPrismaSchema } from './prismaSchemaFiles.mjs';
import {
  stripComments,
  importSites,
  hasNonLiteralImport,
  lineOf,
} from './avatarFirewallSource.mjs';
import { pinnedMigrationStatements, splitSqlStatements } from './avatarFirewallSql.mjs';
import { checkProtectedStructure } from './avatarFirewallStructure.mjs';
import { checkSeamCallShape, reviewedSeamFiles } from './avatarFirewallSeam.mjs';

export { stripComments, splitSqlStatements };

/** The 17 forbidden domains (modules under backend/modules). */
export const forbiddenDomains = Object.freeze([
  'competition',
  'training',
  'breeding',
  'horses',
  'riders',
  'grooms',
  'traits',
  'trainers',
  'staff',
  'health',
  'economy',
  'marketplace',
  'bank',
  'crafting',
  'events',
  'leaderboards',
  'community',
]);

/** Write-seam identifiers that only the reviewed files below may import by name and mention. */
export const seamIdentifiers = Object.freeze(['grantAttireEntryTx', 'newAttireEntryId']);

// D-08 / X-02: the grant definition, its approved caller and the files that wire them together.
const reviewedGrantFiles = [
  'backend/modules/economy/clothiers/controllers/clothiersPurchase.mjs',
  'backend/modules/economy/clothiers/services/clothiersGrantPort.mjs',
  'backend/modules/economy/index.mjs',
  'backend/modules/users/index.mjs',
  'backend/modules/users/services/attireEntryService.mjs',
  'backend/app/routers.mjs',
];

/**
 * Pinned exceptions: an exact string a file may hold although it carries a reserved
 * token. Each is a schema column name in a classification table, not a data read.
 */
export const pinnedTokenExceptions = Object.freeze([
  {
    file: 'backend/modules/events/services/weeklyTaskPurge.mjs',
    text: 'db.attireEntry.count',
    reason:
      'the fixture purge must refuse to delete a weekly claim that a real wardrobe piece still cites as provenance (D-08/D-09); routing it through the users barrel would close an events -> users -> horses -> events cycle',
    issue: 'Equoria-m1wpx',
  },
  {
    file: 'backend/modules/staff/services/timeBackClassification.mjs',
    text: 'AttireEntry.createdAt',
    reason: 'a Prisma column name in the schema-wide date-column classification, not a read',
    issue: 'Equoria-e31ko.1',
  },
]);

const moduleExts = ['.mjs', '.js', '.cjs', '.json'];
const isTestPath = (p) =>
  /[\\/](__tests__|tests)[\\/]/.test(p) || /\.(test|spec)\.(mjs|js|cjs)$/.test(p);
const toPosix = (p) => p.split(path.sep).join('/');
const isProtectedName = (p) => /^(avatar|attire)/i.test(path.basename(p));

// Generated or foreign directories the walk never enters (Equoria-8eloy). CI keeps Jest's transform
// cache in backend/.jest-cache, where a cached avatarSaveService.mjs is an extensionless
// `avatarSaveService_<hash>` file plus its `.map`; coverage and test-results are reporter output.
// Every dot-directory (.git, .jest-cache, .claude, ...) is skipped the same way.
const generatedDirNames = new Set(['node_modules', 'coverage', 'test-results']);
const isGeneratedDir = (name) => name.startsWith('.') || generatedDirNames.has(name);

function listFiles(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return out;
    }
    throw error;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!isGeneratedDir(entry.name)) {
        listFiles(full, out);
      }
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

/**
 * @param {{ repoRoot: string }} options
 * @returns {string[]} violations, each prefixed `R6 `
 */
export function checkAvatarFirewall({ repoRoot, seamFiles = reviewedSeamFiles }) {
  const violations = [];
  const backend = path.join(repoRoot, 'backend');
  const rel = (abs) => toPosix(path.relative(repoRoot, abs));
  const allFiles = listFiles(backend);
  const production = allFiles.filter((f) => !isTestPath(f) && moduleExts.includes(path.extname(f)));

  // 1. The protected family is `.mjs` only.
  for (const file of allFiles) {
    if (isProtectedName(file) && path.extname(file) !== '.mjs') {
      violations.push(
        `R6 ${rel(file)}:1 a file named avatar* or attire* must be a .mjs module (cosmetic data lives only in code)`
      );
    }
  }

  const codeCache = new Map();
  const codeOf = (file) => {
    if (!codeCache.has(file)) {
      const raw = fs.readFileSync(file, 'utf8');
      const stripped = path.extname(file) === '.json' ? raw : stripComments(raw);
      if (stripped === null) {
        violations.push(
          `R6 ${rel(file)}:1 cannot be read by the firewall (unterminated string or comment)`
        );
        codeCache.set(file, '');
      } else {
        codeCache.set(file, stripped);
      }
    }
    return codeCache.get(file);
  };

  const withoutSeams = (file, code) => {
    let text = code;
    for (const id of seamIdentifiers) {
      text = text.split(id).join(' '.repeat(id.length));
    }
    for (const pin of pinnedTokenExceptions) {
      // A pin covers exactly one occurrence; a second one is reported like any other token.
      if (rel(file) === pin.file && text.split(pin.text).length === 2) {
        text = text.split(pin.text).join(' '.repeat(pin.text.length));
      }
    }
    return text;
  };

  // A barrel names the protected file it re-exports from; that path is not a use.
  const protectedSpecifiers = (file, text) => {
    let result = text;
    for (const site of importSites(text)) {
      if (isProtectedName(site.spec)) {
        result = result.split(site.spec).join(' '.repeat(site.spec.length));
      }
    }
    return result;
  };

  const tokenHits = (file, re, prepare = (_f, t) => t) => {
    const text = prepare(file, withoutSeams(file, codeOf(file)));
    const hits = [];
    for (const m of text.matchAll(re)) {
      hits.push({ line: lineOf(text, m.index), token: m[0] });
    }
    return hits;
  };

  const resolveSpec = (fromFile, spec) => {
    if (!spec.startsWith('.')) {
      return null;
    }
    const base = path.resolve(path.dirname(fromFile), spec);
    const tries = [
      base,
      ...moduleExts.map((e) => base + e),
      ...moduleExts.map((e) => path.join(base, `index${e}`)),
    ];
    return tries.find((t) => fs.existsSync(t) && fs.statSync(t).isFile()) ?? null;
  };

  const isBarrel = (file) => /[\\/]modules[\\/][^\\/]+[\\/]index\.mjs$/.test(file);
  const domainOf = (file) => {
    const m = /[\\/]modules[\\/]([^\\/]+)[\\/]/.exec(file);
    return m ? m[1] : null;
  };
  const isForbiddenProduction = (file) =>
    forbiddenDomains.includes(domainOf(file) ?? '') && production.includes(file);
  const isSharedLayer = (file) => domainOf(file) === null;

  // 2 + 3. The walk and the token rule, from every forbidden-domain production file.
  const tokenChecked = new Set();
  const checkTokens = (file) => {
    if (tokenChecked.has(file)) {
      return;
    }
    tokenChecked.add(file);
    for (const hit of tokenHits(file, /avatar|attire/gi)) {
      violations.push(
        `R6 ${rel(file)}:${hit.line} reserved cosmetic word "${hit.token}" in a gameplay or shared-layer file`
      );
    }
  };

  for (const origin of production.filter(isForbiddenProduction)) {
    checkTokens(origin);
    if (hasNonLiteralImport(codeOf(origin))) {
      violations.push(
        `R6 ${rel(origin)}:1 non-literal dynamic import() cannot be walked by the firewall`
      );
    }
    const reported = new Set();
    const seen = new Set();
    const visit = (file, wanted, chain, originLine) => {
      const key = `${file}|${[...wanted].sort().join(',')}`;
      if (seen.has(key)) {
        return;
      }
      seen.add(key);
      if (isProtectedName(file)) {
        const onlySeam =
          !wanted.has('*') && [...wanted].every((name) => seamIdentifiers.includes(name));
        if (!onlySeam && !reported.has(file)) {
          reported.add(file);
          violations.push(
            `R6 ${rel(origin)}:${originLine} reaches the cosmetic file ${rel(file)} (${chain.map(rel).join(' -> ')})`
          );
        }
        return;
      }
      if (file !== origin && isSharedLayer(file)) {
        checkTokens(file);
        if (hasNonLiteralImport(codeOf(file))) {
          violations.push(
            `R6 ${rel(file)}:1 non-literal dynamic import() cannot be walked by the firewall`
          );
        }
      }
      const sites = importSites(codeOf(file));
      if (isBarrel(file) && !wanted.has('*')) {
        const followed = new Set();
        let localOnly = false;
        for (const name of wanted) {
          let found = false;
          for (const site of sites) {
            const target = resolveSpec(file, site.spec);
            if (!target) {
              continue;
            }
            if (site.reexports) {
              for (const re of site.reexports) {
                if (re.exported === name) {
                  found = true;
                  visit(target, new Set([re.from]), [...chain, target], originLine);
                } else if (re.exported === '*') {
                  found = true;
                  visit(target, new Set([name]), [...chain, target], originLine);
                }
              }
            }
          }
          if (!found) {
            localOnly = true;
          }
          followed.add(name);
        }
        if (!localOnly) {
          return;
        }
      }
      for (const site of sites) {
        const target = resolveSpec(file, site.spec);
        if (target) {
          const names = site.reexports
            ? new Set(['*'])
            : site.names.size === 0
              ? new Set(['*'])
              : site.names;
          visit(target, names, [...chain, target], file === origin ? site.line : originLine);
        }
      }
    };
    for (const site of importSites(codeOf(origin))) {
      const target = resolveSpec(origin, site.spec);
      if (target) {
        const names = site.names.size === 0 ? new Set(['*']) : site.names;
        visit(target, names, [origin, target], site.line);
      }
    }
  }

  // 4 + 9. Backend-wide wardrobe names and grant references.
  const allowedGrantFiles = new Set([...reviewedGrantFiles, ...seamFiles]);
  for (const file of production) {
    const relativeFile = rel(file);
    if (!allowedGrantFiles.has(relativeFile)) {
      // Search before masking seam names. The literal name survives an alias or re-export.
      // This catches mistakes; a name assembled at runtime is outside this check.
      const code = codeOf(file);
      for (const hit of code.matchAll(/\b(?:grantAttireEntryTx|registerClothiersGrant)\b/g)) {
        violations.push(
          `R6 ${relativeFile}:${lineOf(code, hit.index)} ${hit[0]} may only be named in a reviewed wardrobe grant file`
        );
      }
    }
    if (isProtectedName(file)) {
      continue;
    }
    for (const hit of tokenHits(file, /attireentr|attire_entries/gi, protectedSpecifiers)) {
      if (isForbiddenProduction(file) && tokenChecked.has(file)) {
        continue; // already reported by the token rule
      }
      violations.push(
        `R6 ${rel(file)}:${hit.line} the wardrobe table or relation ("${hit.token}") may only be named by avatar and attire files`
      );
    }
  }

  // 5. Schema: the one relation field.
  let relationFields = new Set();
  const schemaDir = path.join(repoRoot, 'packages', 'database', 'prisma');
  const schema = readPrismaSchema(schemaDir);
  if (schema.length > 0) {
    relationFields = relationFieldNames(schema);
    const fieldOfType = [];
    for (const model of schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)) {
      for (const line of model[2].split('\n')) {
        const field = /^\s*(\w+)\s+(AttireEntry)(\[\])?(\?)?(\s|$)/.exec(line);
        if (field && model[1] !== 'AttireEntry') {
          fieldOfType.push({
            model: model[1],
            name: field[1],
            list: Boolean(field[3]),
            optional: Boolean(field[4]),
          });
        }
      }
    }
    const ok =
      fieldOfType.length === 1 &&
      fieldOfType[0].model === 'User' &&
      fieldOfType[0].name === 'attireEntries' &&
      fieldOfType[0].list &&
      !fieldOfType[0].optional;
    if (!ok) {
      violations.push(
        `R6 packages/database/prisma/:1 User.attireEntries AttireEntry[] must be the only field of type AttireEntry outside its own model (found: ${fieldOfType.map((f) => `${f.model}.${f.name}`).join(', ') || 'none'})`
      );
    }
  }

  // 6. Migrations: a statement holding a reserved token must be a pinned declaration.
  const migrationsDir = path.join(repoRoot, 'packages', 'database', 'prisma', 'migrations');
  if (fs.existsSync(migrationsDir)) {
    for (const entry of fs.readdirSync(migrationsDir, { withFileTypes: true })) {
      const sqlPath = path.join(migrationsDir, entry.name, 'migration.sql');
      if (!entry.isDirectory() || !fs.existsSync(sqlPath)) {
        continue;
      }
      for (const statement of splitSqlStatements(fs.readFileSync(sqlPath, 'utf8'))) {
        if (
          /avatar|attire/i.test(statement.normalized) &&
          !pinnedMigrationStatements.includes(statement.normalized)
        ) {
          violations.push(
            `R6 ${rel(sqlPath)}:${statement.line} a migration statement holding "avatar" or "attire" must be one of the pinned declarations`
          );
        }
      }
    }
  }

  // 7. Structure of every protected production file.
  for (const file of production.filter(isProtectedName)) {
    const source = fs.readFileSync(file, 'utf8');
    violations.push(...checkProtectedStructure({ source, relPath: rel(file), relationFields }));
  }

  // 8. Seam call shape in every reviewed seam file.
  for (const seamFile of seamFiles) {
    const abs = path.join(repoRoot, seamFile);
    if (fs.existsSync(abs)) {
      violations.push(
        ...checkSeamCallShape({ source: fs.readFileSync(abs, 'utf8'), relPath: seamFile })
      );
    } else {
      violations.push(`R6 ${seamFile}:1 a reviewed seam file does not exist`);
    }
  }
  return violations;
}

/** Names of the User and AttireEntry fields whose type is another model (relations). */
function relationFieldNames(schema) {
  const modelNames = new Set([...schema.matchAll(/^model\s+(\w+)\s*\{/gm)].map((m) => m[1]));
  const names = new Set();
  for (const model of schema.matchAll(/^model\s+(User|AttireEntry)\s*\{([\s\S]*?)^\}/gm)) {
    for (const line of model[2].split('\n')) {
      const field = /^\s*(\w+)\s+(\w+)(\[\])?(\?)?(\s|$)/.exec(line);
      if (field && modelNames.has(field[2])) {
        names.add(field[1]);
      }
    }
  }
  return names;
}

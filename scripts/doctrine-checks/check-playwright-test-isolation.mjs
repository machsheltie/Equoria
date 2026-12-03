#!/usr/bin/env node
/**
 * Playwright test-isolation doctrine check (Equoria-8w3ax.2).
 *
 * Defect this pins: `npm run test:e2e` on the laptop reused the owner's dev
 * backend (port 3001, game database `equoria`) because the web server entry
 * said `reuseExistingServer: !process.env.CI`, and every E2E registration, show
 * and spec then wrote into her game. The fix is spread over six places, and
 * deleting any one of them keeps every test and CI job green (CI sets CI=true,
 * where the old value was already false). This check fails when one is lost:
 *
 *   (a) every `webServer` entry of every playwright*.config.* (repo root and
 *       frontend/) has `reuseExistingServer: false`, the literal `false`. An
 *       expression such as `!process.env.CI` fails; so does a missing property,
 *       a spread inside an entry, or a webServer that is not an inline literal.
 *   (b) the local E2E backend port is not 3001. The check does not read the
 *       port from the source text: it EVALUATES each config (transpiled with
 *       the TypeScript compiler, @playwright/test and dotenv stubbed, run in a
 *       child process with CI and EQUORIA_BACKEND_PORT unset, as on a laptop)
 *       and asserts the resolved values: the backend entry's url port, its
 *       command's PORT=, its env.PORT and process.env.EQUORIA_BACKEND_PORT must
 *       all be the laptop port (3101), never 3001 (dev backend) or 3000 (dev
 *       frontend). However the port is spelled, a hard-coded 3001 fails.
 *   (c) the test-database refusals stay wired:
 *       - each config calls assertE2eTestDatabase(process.env) at the top
 *         level, before `defineConfig` (the runner and every worker evaluate it);
 *       - loadE2ePrisma() calls assertE2eTestDatabase before it imports the
 *         Prisma client, and refuses a non-test URL when run;
 *       - backend/config/config.mjs calls testProfileDatabaseRefusal and adds
 *         its result to problematicVars (so NODE_ENV=beta cannot start on the
 *         game database), and that policy refuses a game URL when run;
 *       - no file under tests/e2e imports packages/database/prismaClient.mjs
 *         except through loadE2ePrisma().
 *
 * It parses the sources with the TypeScript compiler (comments, quoting and
 * line breaks do not matter) and runs the helpers it can run for real.
 *
 * Test hook: pass a repo root as argv[2] to check another tree.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function parse(file) {
  return ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.ts') ? ts.ScriptKind.TS : ts.ScriptKind.JS
  );
}

function visit(node, fn) {
  fn(node);
  ts.forEachChild(node, (child) => visit(child, fn));
}

function nodes(root, predicate) {
  const found = [];
  visit(root, (node) => {
    if (predicate(node)) found.push(node);
  });
  return found;
}

function propertyName(prop) {
  return prop.name && (ts.isIdentifier(prop.name) || ts.isStringLiteralLike(prop.name))
    ? prop.name.text
    : null;
}

function calleeName(call) {
  const expr = call.expression;
  if (ts.isIdentifier(expr)) return expr.text;
  if (ts.isPropertyAccessExpression(expr)) return expr.name.text;
  return null;
}

function discoverConfigs(root) {
  const files = [];
  for (const dir of ['', 'frontend']) {
    const abs = path.join(root, dir);
    if (!existsSync(abs)) continue;
    for (const entry of readdirSync(abs)) {
      if (/^playwright.*\.config\.(ts|mts|js|mjs)$/.test(entry)) files.push(path.join(abs, entry));
    }
  }
  return files;
}

function listFiles(dir, extensions) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') out.push(...listFiles(full, extensions));
    } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

const devPorts = new Set(['3001', '3000']);

/**
 * Evaluate a Playwright config as a laptop would (CI unset) and return the
 * resolved object plus the resolved process.env.EQUORIA_BACKEND_PORT.
 * @playwright/test and dotenv are stubbed (the check must not need browsers or
 * a .env file); every relative import is rewritten to the real file, so
 * e2eTestStack.mjs, the backend guard and the secret policy run for real.
 */
function evaluateConfig(file) {
  const source = readFileSync(file, 'utf8');
  const out = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const dir = mkdtempSync(path.join(tmpdir(), 'equoria-pw-config-'));
  try {
    const stub = path.join(dir, 'stubs.mjs');
    writeFileSync(
      stub,
      `export const defineConfig = (c) => c;
export const devices = new Proxy({}, { get: () => ({}) });
export default { config: () => ({ parsed: {} }) };\n`
    );
    const stubUrl = pathToFileURL(stub).href;
    const fileUrl = pathToFileURL(file).href;
    const rewritten = out
      .replace(/(from\s+|import\s*\()\s*(['"])(\.{1,2}\/[^'"]+)\2/g, (_m, pre, q, rel) => {
        const url = pathToFileURL(path.resolve(path.dirname(file), rel)).href;
        return `${pre}${q}${url}${q}`;
      })
      .replace(
        /(from\s+)(['"])(@playwright\/test|dotenv)\2/g,
        (_m, pre, q) => `${pre}${q}${stubUrl}${q}`
      )
      .replaceAll('import.meta.url', JSON.stringify(fileUrl));
    const configFile = path.join(dir, 'config.mjs');
    writeFileSync(configFile, rewritten);
    const runner = path.join(dir, 'run.mjs');
    writeFileSync(
      runner,
      `const mod = await import(${JSON.stringify(pathToFileURL(configFile).href)});
process.stdout.write('\\n@@RESULT@@' + JSON.stringify({ config: mod.default, backendPort: process.env.EQUORIA_BACKEND_PORT }));\n`
    );
    const env = {
      ...process.env,
      DATABASE_URL: 'postgresql://postgres:pw@localhost:5432/equoria_test',
    };
    delete env.CI;
    delete env.EQUORIA_BACKEND_PORT;
    delete env.PORT;
    const run = spawnSync(process.execPath, [runner], {
      env,
      encoding: 'utf8',
      cwd: path.dirname(file),
    });
    const marker = '@@RESULT@@';
    const at = (run.stdout || '').lastIndexOf(marker);
    if (run.status !== 0 || at < 0) {
      return {
        error: `${(run.stderr || '').trim().split('\n').slice(-4).join(' | ') || `exit ${run.status}`}`,
      };
    }
    return JSON.parse(run.stdout.slice(at + marker.length));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** (b): the resolved backend port of a config, evaluated as on a laptop. */
function checkResolvedPorts(label, file, expectedPort, failures) {
  const result = evaluateConfig(file);
  if (result.error) {
    failures.push(
      `${label}: could not evaluate the config to read its resolved port: ${result.error}`
    );
    return;
  }
  const { config, backendPort } = result;
  if (!backendPort || devPorts.has(String(backendPort)) || String(backendPort) !== expectedPort) {
    failures.push(
      `${label}: with CI unset, process.env.EQUORIA_BACKEND_PORT resolves to '${backendPort}'; expected ${expectedPort} (never 3001, the dev backend, or 3000, the dev frontend)`
    );
  }
  const servers = [].concat(config?.webServer ?? []);
  const backends = servers.filter((s) => /backend[\\/]server\.mjs/.test(String(s.command)));
  if (backends.length !== 1) {
    failures.push(
      `${label}: expected exactly one webServer running backend/server.mjs, found ${backends.length}`
    );
  }
  servers.forEach((server, index) => {
    const where = `${label}: webServer[${index}]`;
    const isBackend = backends.includes(server);
    let urlPort = '';
    try {
      urlPort = new URL(server.url).port;
    } catch {
      failures.push(`${where} has an unusable url '${server.url}'`);
    }
    const resolved = [];
    if (isBackend) {
      resolved.push(['url port', urlPort]);
      const fromCommand = [...String(server.command).matchAll(/\bPORT=(\S+?)["'\s&]/g)].map(
        (m) => m[1]
      );
      for (const value of fromCommand) resolved.push(['command PORT=', value]);
      if (server.env && server.env.PORT !== undefined)
        resolved.push(['env.PORT', String(server.env.PORT)]);
      if (!fromCommand.length && !(server.env && server.env.PORT !== undefined)) {
        failures.push(
          `${where} (backend) sets no PORT in its command or env, so its port is not pinned`
        );
      }
      for (const [what, value] of resolved) {
        if (devPorts.has(value) || value !== expectedPort) {
          failures.push(
            `${where} (backend) resolves its ${what} to '${value}' with CI unset; expected ${expectedPort}. 3001 is the dev backend on the game database and 3000 the dev frontend (Equoria-8w3ax.2).`
          );
        }
      }
    } else if (server.env && String(server.env.PORT) === '3001') {
      failures.push(`${where} sets env.PORT to 3001, the dev backend's port`);
    }
    if (server.reuseExistingServer !== false) {
      failures.push(
        `${where} resolves reuseExistingServer to ${JSON.stringify(server.reuseExistingServer)}; it must be false`
      );
    }
  });
}

/** (a) and (b) and the config-load half of (c), for one Playwright config. */
function checkPlaywrightConfig(label, file, failures) {
  const sf = parse(file);

  // webServer entries.
  const webServerProps = nodes(
    sf,
    (n) => ts.isPropertyAssignment(n) && propertyName(n) === 'webServer'
  );
  if (webServerProps.length !== 1) {
    failures.push(
      `${label}: expected exactly one 'webServer' setting, found ${webServerProps.length}`
    );
    return;
  }
  const init = webServerProps[0].initializer;
  let entries;
  if (ts.isArrayLiteralExpression(init)) {
    entries = init.elements;
  } else if (ts.isObjectLiteralExpression(init)) {
    entries = [init];
  } else {
    failures.push(
      `${label}: 'webServer' is not an inline object or array literal, so reuseExistingServer cannot be verified. Write the entries inline.`
    );
    return;
  }
  if (entries.length === 0) {
    failures.push(`${label}: 'webServer' has no entries`);
  }
  entries.forEach((entry, index) => {
    const where = `${label}: webServer[${index}]`;
    if (!ts.isObjectLiteralExpression(entry)) {
      failures.push(
        `${where} is not an inline object literal, so reuseExistingServer cannot be verified`
      );
      return;
    }
    if (entry.properties.some((p) => ts.isSpreadAssignment(p))) {
      failures.push(`${where} spreads another object; reuseExistingServer cannot be verified`);
    }
    const reuse = entry.properties.filter(
      (p) =>
        (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) &&
        propertyName(p) === 'reuseExistingServer'
    );
    if (reuse.length === 0) {
      failures.push(`${where} has no 'reuseExistingServer: false' (the property must be explicit)`);
    }
    for (const prop of reuse) {
      const isFalse =
        ts.isPropertyAssignment(prop) && prop.initializer.kind === ts.SyntaxKind.FalseKeyword;
      if (!isFalse) {
        failures.push(
          `${where} sets reuseExistingServer to '${prop.getText(sf)}'. It must be the literal false: a reused server may be the dev backend on the game database (Equoria-8w3ax.2), and the CI=true value hides it in CI.`
        );
      }
    }
  });

  // reuseExistingServer anywhere outside a webServer entry is also wrong.
  const stray = nodes(
    sf,
    (n) =>
      (ts.isPropertyAssignment(n) || ts.isShorthandPropertyAssignment(n)) &&
      propertyName(n) === 'reuseExistingServer'
  ).filter((n) => !entries.some((e) => n.pos >= e.pos && n.end <= e.end));
  for (const prop of stray) {
    failures.push(`${label}: 'reuseExistingServer' outside a webServer entry: ${prop.getText(sf)}`);
  }

  const calls = nodes(sf, ts.isCallExpression);

  // (c) assertE2eTestDatabase(process.env) at the top level, before defineConfig.
  const defineConfigCall = calls.find((c) => calleeName(c) === 'defineConfig');
  if (!defineConfigCall) {
    failures.push(`${label}: no defineConfig() call found`);
    return;
  }
  const guard = sf.statements.find(
    (s) =>
      ts.isExpressionStatement(s) &&
      ts.isCallExpression(s.expression) &&
      calleeName(s.expression) === 'assertE2eTestDatabase' &&
      s.expression.arguments.length === 1 &&
      s.expression.arguments[0].getText(sf) === 'process.env'
  );
  if (!guard) {
    failures.push(
      `${label}: no top-level assertE2eTestDatabase(process.env) statement. The config must refuse a non-test DATABASE_URL when it loads (runner and every worker).`
    );
  } else if (guard.pos > defineConfigCall.pos) {
    failures.push(
      `${label}: assertE2eTestDatabase(process.env) comes after defineConfig(); it must run before`
    );
  }
}

/** The laptop port resolveE2eBackendPort({}) answers; the configs must resolve to it. */
async function expectedLocalPort(root, failures) {
  const file = path.join(root, 'tests/e2e/helpers/e2eTestStack.mjs');
  if (!existsSync(file)) return null;
  const mod = await import(pathToFileURL(file).href);
  const port = String(mod.resolveE2eBackendPort({}));
  if (port === '3001' || port === '3000') {
    failures.push(
      `e2eTestStack.mjs: resolveE2eBackendPort() answers ${port} on a laptop; it must not collide with the dev servers`
    );
    return null;
  }
  return port;
}

/** loadE2ePrisma asserts the database before it imports the Prisma client. */
async function checkLoader(root, failures) {
  const file = path.join(root, 'tests/e2e/helpers/e2eTestStack.mjs');
  if (!existsSync(file)) {
    failures.push('tests/e2e/helpers/e2eTestStack.mjs is missing');
    return;
  }
  const sf = parse(file);
  const fn = nodes(sf, (n) => ts.isFunctionDeclaration(n) && n.name?.text === 'loadE2ePrisma')[0];
  if (!fn) {
    failures.push('e2eTestStack.mjs: loadE2ePrisma() is missing');
    return;
  }
  const asserts = nodes(
    fn,
    (n) => ts.isCallExpression(n) && calleeName(n) === 'assertE2eTestDatabase'
  );
  const imports = nodes(
    fn,
    (n) => ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword
  );
  if (asserts.length === 0) {
    failures.push('e2eTestStack.mjs: loadE2ePrisma() no longer calls assertE2eTestDatabase');
  } else if (imports.length > 0 && asserts[0].pos > imports[0].pos) {
    failures.push(
      'e2eTestStack.mjs: loadE2ePrisma() imports the Prisma client before it asserts the test database'
    );
  }

  const mod = await import(pathToFileURL(file).href);

  // (b) at run time.
  const local = mod.resolveE2eBackendPort({});
  const ci = mod.resolveE2eBackendPort({ CI: 'true' });
  if (local === '3001') {
    failures.push(
      `e2eTestStack.mjs: resolveE2eBackendPort() answers 3001 on a laptop; it must not collide with the dev backend`
    );
  }
  if (local !== '3101' || ci !== '3001') {
    failures.push(
      `e2eTestStack.mjs: resolveE2eBackendPort() answered ${local} locally and ${ci} in CI; expected 3101 and 3001`
    );
  }

  // (c) at run time: a non-test URL is refused before the client is imported.
  const saved = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgresql://user:pw@db.example.invalid:5432/equoria';
  try {
    await mod.loadE2ePrisma();
    failures.push('e2eTestStack.mjs: loadE2ePrisma() accepted a non-local, non-test DATABASE_URL');
  } catch (error) {
    // Only the guard's own refusal counts. In CI packages/database is not
    // installed, so a dead-coded guard would still fail the import there: an
    // unrelated error must not pass for a refusal.
    if (!/^\[test-db-guard\] Refusing to run tests/.test(String(error?.message))) {
      failures.push(
        `e2eTestStack.mjs: loadE2ePrisma() failed for a reason other than the test-database guard (${String(error?.message).split('\n')[0]}); the guard must refuse before the Prisma client is imported`
      );
    }
  } finally {
    if (saved === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = saved;
  }
}

/** config.mjs applies the beta-profile refusal, and the policy still refuses. */
async function checkBackendConfig(root, failures) {
  const file = path.join(root, 'backend/config/config.mjs');
  const sf = parse(file);
  const decl = nodes(
    sf,
    (n) =>
      ts.isVariableDeclaration(n) &&
      n.initializer &&
      ts.isCallExpression(n.initializer) &&
      calleeName(n.initializer) === 'testProfileDatabaseRefusal'
  )[0];
  if (!decl || !ts.isIdentifier(decl.name)) {
    failures.push(
      'backend/config/config.mjs: no `const x = testProfileDatabaseRefusal({...})` call (the NODE_ENV=beta game-database refusal was removed)'
    );
  } else {
    const name = decl.name.text;
    const pushed = nodes(
      sf,
      (n) =>
        ts.isCallExpression(n) &&
        ts.isPropertyAccessExpression(n.expression) &&
        n.expression.name.text === 'push' &&
        n.expression.expression.getText(sf) === 'problematicVars'
    ).some((call) => nodes(call, (n) => ts.isIdentifier(n) && n.text === name).length > 0);
    if (!pushed) {
      failures.push(
        `backend/config/config.mjs: the result of testProfileDatabaseRefusal ('${name}') is not added to problematicVars, so config loading no longer refuses`
      );
    }
    const args = decl.initializer.arguments[0];
    const argText = args ? args.getText(sf) : '';
    if (!/nodeEnv/.test(argText) || !/databaseUrl\s*:\s*process\.env\.DATABASE_URL/.test(argText)) {
      failures.push(
        'backend/config/config.mjs: testProfileDatabaseRefusal is not called with nodeEnv and process.env.DATABASE_URL'
      );
    }
  }

  const policy = await import(
    pathToFileURL(path.join(root, 'backend/utils/testProfileDatabasePolicy.mjs')).href
  );
  const dir = mkdtempSync(path.join(tmpdir(), 'equoria-isolation-check-'));
  try {
    const gameEnv = path.join(dir, '.env');
    const gameUrl = 'postgresql://owner:pw@localhost:5432/equoria';
    writeFileSync(gameEnv, `DATABASE_URL=${gameUrl}\n`);
    for (const nodeEnv of ['beta', 'beta-readiness']) {
      if (
        !policy.testProfileDatabaseRefusal({ nodeEnv, databaseUrl: gameUrl, gameEnvFile: gameEnv })
      ) {
        failures.push(
          `testProfileDatabasePolicy.mjs: NODE_ENV=${nodeEnv} no longer refuses the game database`
        );
      }
    }
    if (
      policy.testProfileDatabaseRefusal({
        nodeEnv: 'development',
        databaseUrl: gameUrl,
        gameEnvFile: gameEnv,
      })
    ) {
      failures.push(
        'testProfileDatabasePolicy.mjs: NODE_ENV=development is refused; the dev server must keep its game database'
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** No E2E file reaches the Prisma client except through loadE2ePrisma(). */
function checkNoDirectPrismaImports(root, failures) {
  const e2eDir = path.join(root, 'tests/e2e');
  if (!existsSync(e2eDir)) {
    failures.push('tests/e2e is missing');
    return;
  }
  const loader = path.join(e2eDir, 'helpers/e2eTestStack.mjs');
  for (const file of listFiles(e2eDir, ['.ts', '.mts', '.mjs', '.js'])) {
    if (file === loader) continue;
    const sf = parse(file);
    const rel = path.relative(root, file).replaceAll('\\', '/');
    const hits = nodes(sf, (n) => {
      if (!ts.isStringLiteralLike(n)) return false;
      const parent = n.parent;
      const isModuleSpecifier =
        (ts.isImportDeclaration(parent) && parent.moduleSpecifier === n) ||
        (ts.isCallExpression(parent) && parent.expression.kind === ts.SyntaxKind.ImportKeyword);
      return (isModuleSpecifier && /prismaClient/.test(n.text)) || n.text === 'prismaClient.mjs';
    });
    for (const hit of hits) {
      failures.push(
        `${rel}: loads packages/database/prismaClient.mjs directly (${hit.getText(sf)}); use loadE2ePrisma() from helpers/e2eTestStack.mjs so the test-database guard runs first`
      );
    }
  }
}

export async function checkPlaywrightTestIsolation(root = defaultRoot) {
  const failures = [];
  const configs = discoverConfigs(root);
  for (const required of ['playwright.config.ts', 'playwright.beta-readiness.config.ts']) {
    if (!configs.some((f) => path.basename(f) === required)) {
      failures.push(`${required} is missing or was renamed; this check must be updated with it`);
    }
  }
  for (const file of configs) {
    checkPlaywrightConfig(path.relative(root, file).replaceAll('\\', '/'), file, failures);
  }
  const expectedPort = await expectedLocalPort(root, failures);
  if (expectedPort) {
    for (const file of configs) {
      checkResolvedPorts(
        path.relative(root, file).replaceAll('\\', '/'),
        file,
        expectedPort,
        failures
      );
    }
  }
  await checkLoader(root, failures);
  await checkBackendConfig(root, failures);
  checkNoDirectPrismaImports(root, failures);
  return failures;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const failures = await checkPlaywrightTestIsolation(
    process.argv[2] ? path.resolve(process.argv[2]) : defaultRoot
  );
  if (failures.length) {
    for (const failure of failures) console.error(`[playwright-test-isolation] ${failure}`);
    process.exit(1);
  }
  console.log('[playwright-test-isolation] PASS');
}

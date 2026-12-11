import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as espree from 'espree';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const backendRoot = path.join(repoRoot, 'backend');
const ownershipService = 'backend/modules/horses/services/horseOwnershipService.mjs';
const allowlistPath = path.join(here, 'horse-ownership-write-allowlist.json');
const allowedMethods = new Set(['update', 'updateMany', 'upsert']);
const rawMethods = new Set(['$executeRaw', '$executeRawUnsafe', '$queryRaw']);

function walkFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '__tests__', 'tests', 'coverage', 'dist', 'build'].includes(entry.name)) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.mjs')) files.push(full);
  }
  return files;
}

function propertyName(node) {
  if (!node) return null;
  if (!node.computed && node.property?.type === 'Identifier') return node.property.name;
  if (node.property?.type === 'Literal' && typeof node.property.value === 'string') {
    return node.property.value;
  }
  return null;
}

function objectKey(property) {
  if (property?.type !== 'Property') return null;
  if (!property.computed && property.key.type === 'Identifier') return property.key.name;
  if (property.key.type === 'Literal' && typeof property.key.value === 'string') {
    return property.key.value;
  }
  return null;
}

function objectProperty(object, key) {
  if (object?.type !== 'ObjectExpression') return null;
  return object.properties.find((property) => objectKey(property) === key) ?? null;
}

function constObjects(ast) {
  const bindings = new Map();
  const visit = (node) => {
    if (node.type === 'VariableDeclaration' && node.kind === 'const') {
      for (const declaration of node.declarations) {
        if (declaration.id.type === 'Identifier' && declaration.init?.type === 'ObjectExpression') {
          const previous = bindings.get(declaration.id.name);
          bindings.set(declaration.id.name, previous ? null : declaration.init);
        }
      }
    }
    for (const key of espree.VisitorKeys[node.type] ?? []) {
      const child = node[key];
      if (Array.isArray(child)) child.forEach((item) => item && visit(item));
      else if (child?.type) visit(child);
    }
  };
  visit(ast);
  return bindings;
}

function resolveObject(node, bindings) {
  if (node?.type === 'ObjectExpression') return node;
  if (node?.type === 'Identifier') return bindings.get(node.name) ?? null;
  return null;
}

function relationWritesOwner(value, bindings) {
  const object = resolveObject(value, bindings);
  if (!object) return false;
  return ['connect', 'disconnect', 'set'].some((key) => objectProperty(object, key));
}

function inspectData(dataNode, bindings) {
  const data = resolveObject(dataNode, bindings);
  if (!data) return 'unresolved data payload';
  if (data.properties.some((property) => property.type === 'SpreadElement')) {
    return 'unresolved spread in data payload';
  }
  if (objectProperty(data, 'userId')) return 'writes userId';
  const user = objectProperty(data, 'user');
  if (user && relationWritesOwner(user.value, bindings)) return 'writes the user relation';
  return null;
}

function rawText(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral') return node.quasis.map((part) => part.value.raw).join(' ');
  return null;
}

function rawWritesOwner(text) {
  return (
    typeof text === 'string' &&
    /update\s+(?:"?\w+"?\.)?"?horses"?[\s\S]*?set[\s\S]*?"?userId"?\s*=/i.test(text)
  );
}

function analyze(source) {
  const ast = espree.parse(source, { ecmaVersion: 'latest', sourceType: 'module', loc: true });
  const bindings = constObjects(ast);
  const findings = [];
  const add = (node, reason) => findings.push({ line: node.loc.start.line, reason });
  const visit = (node) => {
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression') {
      const method = propertyName(node.callee);
      const model =
        node.callee.object.type === 'MemberExpression' ? propertyName(node.callee.object) : null;
      if (model === 'horse' && allowedMethods.has(method)) {
        const args = resolveObject(node.arguments[0], bindings);
        if (!args) add(node, `horse.${method} has unresolved arguments`);
        else {
          const arm = method === 'upsert' ? 'update' : 'data';
          const payload = objectProperty(args, arm);
          if (!payload) add(node, `horse.${method} has unresolved ${arm} payload`);
          else {
            const reason = inspectData(payload.value, bindings);
            if (reason) add(node, `horse.${method} ${reason}`);
          }
        }
      }
      if (method === '$queryRawTyped') add(node, '$queryRawTyped hides SQL from this gate');
      if (rawMethods.has(method) && rawWritesOwner(rawText(node.arguments[0]))) {
        add(node, `${method} updates horses.userId`);
      }
    }
    if (node.type === 'TaggedTemplateExpression' && node.tag.type === 'MemberExpression') {
      const method = propertyName(node.tag);
      if (rawMethods.has(method) && rawWritesOwner(rawText(node.quasi))) {
        add(node, `${method} updates horses.userId`);
      }
    }
    for (const key of espree.VisitorKeys[node.type] ?? []) {
      const child = node[key];
      if (Array.isArray(child)) child.forEach((item) => item && visit(item));
      else if (child?.type) visit(child);
    }
  };
  visit(ast);
  return findings;
}

function selfTest() {
  const violations = [
    'tx.horse.update({ where: { id: 1 }, data: { userId: "x" } });',
    'tx.horse.updateMany({ where: {}, data: { ["userId"]: "x" } });',
    'tx.horse.upsert({ where: { id: 1 }, create: { userId: "x" }, update: { user: { connect: { id: "x" } } } });',
    'tx.$executeRaw`UPDATE "horses" SET "userId" = ${next}`;',
    'tx.$executeRawUnsafe("UPDATE horses SET userId = $1", next);',
    'tx.$queryRawTyped(query);',
  ];
  for (const source of violations) {
    if (analyze(source).length === 0) throw new Error(`self-test missed violation: ${source}`);
  }
  const allowed = [
    'tx.horse.create({ data: { userId: "x" } });',
    'tx.horse.upsert({ where: { id: 1 }, create: { userId: "x" }, update: { name: "A" } });',
  ];
  for (const source of allowed) {
    if (analyze(source).length !== 0)
      throw new Error(`self-test rejected allowed write: ${source}`);
  }
}

selfTest();
const allowlist = fs.existsSync(allowlistPath)
  ? (JSON.parse(fs.readFileSync(allowlistPath, 'utf8')).allowlist ?? {})
  : {};
for (const [relative, entry] of Object.entries(allowlist)) {
  if (
    typeof entry?.reason !== 'string' ||
    entry.reason.trim().length < 40 ||
    !/^Equoria-[A-Za-z0-9._-]+$/.test(entry?.issue ?? '')
  ) {
    console.error(`[horse-ownership-writes] invalid allowlist entry: ${relative}`);
    process.exit(1);
  }
}
const seenAllowlist = new Set();
const violations = [];
for (const file of walkFiles(backendRoot)) {
  const relative = path.relative(repoRoot, file).split(path.sep).join('/');
  if (relative === ownershipService) continue;
  const findings = analyze(fs.readFileSync(file, 'utf8'));
  if (findings.length === 0) continue;
  if (Object.hasOwn(allowlist, relative)) seenAllowlist.add(relative);
  else violations.push({ relative, findings });
}
const stale = Object.keys(allowlist).filter((relative) => !seenAllowlist.has(relative));
if (violations.length || stale.length) {
  console.error('[horse-ownership-writes] DOCTRINE VIOLATION');
  for (const { relative, findings } of violations) {
    console.error(`  ${relative}`);
    for (const finding of findings) console.error(`    line ${finding.line}: ${finding.reason}`);
  }
  for (const relative of stale) console.error(`  stale allowlist entry: ${relative}`);
  process.exit(1);
}
console.log(
  `[horse-ownership-writes] OK — Horse.userId writes are centralized; ${Object.keys(allowlist).length} reviewed unresolved writer(s).`
);

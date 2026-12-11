// R6 structural rules for the protected cosmetic files (Equoria-e31ko.1, design draft
// X-02, rounds 6 to 8): no exported query fragment, no Prisma arguments built a step at a
// time, no helper that defines keys out of sight. Syntax checks only; a key that exists
// only at run time is the deliberate-evasion limit the design states, covered by review
// and the behavioural twin test (X-02c).
//
// Rules (each violation is `R6 <file>:<line> <message>`):
//   1. Export form: a function, a const holding a function, a primitive literal or an
//      `Object.freeze(...)` value, a class that extends Error, and (in a *Routes file) the
//      router the file creates. `export *`, `export let`, other defaults and other classes fail.
//   2. A fragment (an object literal holding a Prisma argument key, or the key `avatar` or
//      a User/AttireEntry relation field with a true, false or object value) may stand only
//      inside the argument of a Prisma delegate call.
//   2b. A member write, `Object.assign`-style helper, `Reflect.set` or `Object.fromEntries`
//      that puts a fragment key on an object fails, with computed keys folded.
//   2c. `Object.fromEntries` must take a literal pair list; any other reference to a key
//      defining helper, or an alias of `Object` or `Reflect`, fails closed.
//   3. `Prisma.validator` anywhere; `Prisma.sql`, `join` or `raw` outside a raw call argument.
//   4. A JSDoc tag naming a Prisma argument type.

import { createClientResolver } from './avatarFirewallClient.mjs';
import {
  parseModule,
  constBindings,
  foldString,
  propertyName,
  ancestors,
  isFunctionNode,
  lineOfNode,
} from './avatarFirewallAst.mjs';

export const prismaArgKeys = Object.freeze(
  new Set([
    'select',
    'include',
    'omit',
    'where',
    'orderBy',
    'cursor',
    'distinct',
    '_count',
    'some',
    'every',
    'none',
    'is',
    'isNot',
    'connect',
    'connectOrCreate',
    'disconnect',
    'createMany',
    'updateMany',
    'deleteMany',
    'upsert',
  ])
);

const delegateOps = new Set([
  'findMany',
  'findFirst',
  'findUnique',
  'findFirstOrThrow',
  'findUniqueOrThrow',
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'upsert',
  'delete',
  'deleteMany',
  'count',
  'aggregate',
  'groupBy',
  '$queryRaw',
  '$executeRaw',
  '$queryRawTyped',
  '$queryRawUnsafe',
  '$executeRawUnsafe',
]);
const rawOps = new Set(['$queryRaw', '$executeRaw']);
const keyHelpers = new Map([
  ['Object', new Set(['assign', 'defineProperty', 'defineProperties', 'fromEntries', 'create'])],
  ['Reflect', new Set(['set', 'defineProperty'])],
]);

/** The key a Property names, with computed keys folded; undefined when not knowable. */
const propKey = (prop, parents, bindings) => {
  if (prop.computed) {
    return foldString(prop.key, parents, bindings);
  }
  return prop.key.type === 'Identifier' ? prop.key.name : String(prop.key.value);
};

const isCallee = (node, parents) => {
  const p = parents.get(node);
  return p?.type === 'CallExpression' && p.callee === node;
};

/**
 * Is `callee` a Prisma delegate operation on the real client or a real transaction:
 * `<root>.<model>.<op>` or `<root>.$queryRaw`-style, where `<root>` passes `isRoot`? A relay
 * object with a `findMany` method is not one (Codex round 1211b addendum M4).
 */
function isDelegateCallee(callee, parents, bindings, isRoot) {
  if (callee.type !== 'MemberExpression') {
    return false;
  }
  const op = propertyName(callee, parents, bindings);
  if (op === undefined || !delegateOps.has(op)) {
    return false;
  }
  const receiver = callee.object;
  if (op.startsWith('$')) {
    return isRoot(receiver);
  }
  return (
    receiver.type === 'MemberExpression' &&
    propertyName(receiver, parents, bindings) !== undefined &&
    isRoot(receiver.object)
  );
}

/** Is `node` (an object literal) inside the argument list of a delegate call? */
function standsInDelegateCall(node, parents, bindings, isRoot) {
  let child = node;
  for (let n = parents.get(node); n; child = n, n = parents.get(n)) {
    if (
      [
        'ObjectExpression',
        'ArrayExpression',
        'ConditionalExpression',
        'LogicalExpression',
      ].includes(n.type)
    ) {
      continue;
    }
    if (n.type === 'Property' && n.value === child) {
      continue;
    }
    if (n.type === 'CallExpression' && n.arguments.includes(child)) {
      return isDelegateCallee(n.callee, parents, bindings, isRoot);
    }
    return false;
  }
  return false;
}

export function checkProtectedStructure({
  source,
  relPath,
  relationFields = new Set(),
  isDataFile = false,
}) {
  const violations = [];
  const fail = (node, text) =>
    violations.push(`R6 ${relPath}:${node ? lineOfNode(node) : 1} ${text}`);
  const parsed = parseModule(source);
  if (!parsed) {
    fail(null, 'a protected file must parse for the structural check');
    return violations;
  }
  const { ast, parents, nodes, comments } = parsed;
  const bindings = constBindings(nodes);
  const fragmentRelationKeys = new Set(['avatar', ...relationFields]);
  const { isRealClient, isRealTx } = createClientResolver({
    ast,
    nodes,
    parents,
    bindings,
    relPath,
  });
  const isRoot = (n) => isRealClient(n) || isRealTx(n);

  const isObjectValue = (valueNode) => {
    if (!valueNode) {
      return false;
    }
    if (valueNode.type === 'ObjectExpression') {
      return true;
    }
    if (valueNode.type === 'Literal' && typeof valueNode.value === 'boolean') {
      return true;
    }
    if (valueNode.type === 'Identifier') {
      const list = bindings.get(valueNode.name) ?? [];
      return list.some((d) => d.init?.type === 'ObjectExpression');
    }
    return false;
  };
  const keyIsFragment = (key, valueNode) =>
    key !== undefined &&
    (prismaArgKeys.has(key) || (fragmentRelationKeys.has(key) && isObjectValue(valueNode)));

  // 1. Export forms.
  const topLevel = new Map();
  for (const stmt of ast.body) {
    if (stmt.type === 'FunctionDeclaration' && stmt.id) {
      topLevel.set(stmt.id.name, stmt);
    } else if (stmt.type === 'VariableDeclaration') {
      for (const d of stmt.declarations) {
        if (d.id.type === 'Identifier') {
          topLevel.set(d.id.name, { ...d, kind: stmt.kind, declNode: stmt });
        }
      }
    } else if (stmt.type === 'ClassDeclaration' && stmt.id) {
      topLevel.set(stmt.id.name, stmt);
    }
  }
  const isFreezeCall = (init) =>
    init?.type === 'CallExpression' &&
    init.callee.type === 'MemberExpression' &&
    init.callee.object.type === 'Identifier' &&
    init.callee.object.name === 'Object' &&
    propertyName(init.callee, parents, bindings) === 'freeze';
  const isRouterCreate = (init) =>
    init?.type === 'CallExpression' &&
    init.callee.type === 'MemberExpression' &&
    init.callee.object.type === 'Identifier' &&
    init.callee.object.name === 'express' &&
    propertyName(init.callee, parents, bindings) === 'Router';
  const exportableValue = (init, where) => {
    if (!init) {
      return false;
    }
    if (isFunctionNode(init) || init.type === 'Literal') {
      return !(init.type === 'Literal' && init.regex);
    }
    if (isFreezeCall(init)) {
      return true;
    }
    return isDataFile && where === 'data' && init.type === 'ArrayExpression';
  };
  const checkExported = (name, node, report) => {
    const target = topLevel.get(name);
    if (!target) {
      return; // re-exported import: checked at its defining file
    }
    if (target.type === 'FunctionDeclaration') {
      return;
    }
    if (target.type === 'ClassDeclaration') {
      if (target.superClass?.type !== 'Identifier' || target.superClass.name !== 'Error') {
        fail(report ?? node, `exported class "${name}" must extend Error directly`);
      }
      return;
    }
    if (target.kind !== 'const' || !exportableValue(target.init, 'value')) {
      fail(
        report ?? node,
        `export "${name}" is not a function, a frozen value or a literal constant`
      );
    }
  };
  for (const stmt of ast.body) {
    if (stmt.type === 'ExportAllDeclaration') {
      fail(stmt, '`export *` is not allowed in a protected file');
    } else if (stmt.type === 'ExportDefaultDeclaration') {
      const d = stmt.declaration;
      const routerName = d.type === 'Identifier' ? d.name : null;
      const okRouter =
        /Routes\.mjs$/.test(relPath) &&
        routerName &&
        isRouterCreate(topLevel.get(routerName)?.init);
      if (!(d.type === 'FunctionDeclaration' || isFunctionNode(d) || okRouter)) {
        fail(stmt, '`export default` must be a function, or the router a *Routes file creates');
      }
    } else if (stmt.type === 'ExportNamedDeclaration') {
      const d = stmt.declaration;
      if (d) {
        if (d.type === 'VariableDeclaration') {
          for (const decl of d.declarations) {
            if (d.kind !== 'const' || !exportableValue(decl.init, 'value')) {
              fail(
                stmt,
                `export "${decl.id.name ?? '?'}" is not a function, a frozen value or a literal constant`
              );
            }
          }
        } else if (d.type === 'ClassDeclaration') {
          if (d.superClass?.type !== 'Identifier' || d.superClass.name !== 'Error') {
            fail(stmt, `exported class "${d.id?.name}" must extend Error directly`);
          }
        }
      } else if (!stmt.source) {
        for (const spec of stmt.specifiers) {
          checkExported(spec.local.name, spec, stmt);
        }
      }
    }
  }

  // 2. Fragment literals.
  for (const node of nodes) {
    if (node.type !== 'ObjectExpression') {
      continue;
    }
    const holds = node.properties.some(
      (p) => p.type === 'Property' && keyIsFragment(propKey(p, parents, bindings), p.value)
    );
    if (holds && !standsInDelegateCall(node, parents, bindings, isRoot)) {
      fail(
        node,
        'a query fragment (a Prisma argument key or an avatar or relation field) may only stand inside a Prisma delegate call'
      );
    }
  }

  // 2b. Writes that put a fragment key on an object.
  for (const node of nodes) {
    if (node.type === 'AssignmentExpression' && node.left.type === 'MemberExpression') {
      const key = propertyName(node.left, parents, bindings);
      if (keyIsFragment(key, node.right)) {
        fail(
          node,
          `a write puts the fragment key "${key}" on an object; write the query inline as a delegate argument`
        );
      }
    }
    if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') {
      continue;
    }
    const owner = node.callee.object.type === 'Identifier' ? node.callee.object.name : null;
    const fn = propertyName(node.callee, parents, bindings);
    if (!owner || !keyHelpers.get(owner)?.has(fn)) {
      continue;
    }
    const args = node.arguments;
    const keyOf = (a) => foldString(a, parents, bindings);
    if (owner === 'Object' && fn === 'fromEntries') {
      const list = args[0];
      if (list?.type !== 'ArrayExpression') {
        fail(node, '`Object.fromEntries` must take a literal pair list so its keys can be read');
      } else {
        for (const pair of list.elements) {
          if (pair?.type !== 'ArrayExpression' || pair.elements.length !== 2) {
            fail(node, '`Object.fromEntries` pairs must be two-element literals');
          } else if (keyIsFragment(keyOf(pair.elements[0]), pair.elements[1])) {
            fail(
              node,
              `\`Object.fromEntries\` puts the fragment key "${keyOf(pair.elements[0])}" on an object`
            );
          }
        }
      }
    } else if (fn === 'defineProperty' || fn === 'set') {
      if (keyIsFragment(keyOf(args[1]), args[2])) {
        fail(node, `\`${owner}.${fn}\` puts the fragment key "${keyOf(args[1])}" on an object`);
      }
    } else if (fn === 'defineProperties' || (fn === 'create' && args.length > 1)) {
      const descriptors = args[1];
      if (descriptors?.type !== 'ObjectExpression') {
        fail(node, `\`${owner}.${fn}\` must take a literal descriptor object`);
      } else if (
        descriptors.properties.some(
          (p) =>
            p.type !== 'Property' ||
            keyIsFragment(propKey(p, parents, bindings), { type: 'ObjectExpression' })
        )
      ) {
        fail(node, `\`${owner}.${fn}\` defines a fragment key`);
      }
    }
  }

  // 2c. Helper references other than a direct call fail closed.
  for (const node of nodes) {
    if (
      node.type === 'MemberExpression' &&
      node.object.type === 'Identifier' &&
      keyHelpers.has(node.object.name)
    ) {
      const fn = propertyName(node, parents, bindings);
      if (fn === undefined) {
        fail(node, `a computed member of ${node.object.name} that does not fold fails closed`);
      } else if (keyHelpers.get(node.object.name).has(fn) && !isCallee(node, parents)) {
        fail(
          node,
          `\`${node.object.name}.${fn}\` may only be called directly, never aliased, passed or bound`
        );
      }
    }
    if (node.type === 'Identifier' && keyHelpers.has(node.name)) {
      const p = parents.get(node);
      if (
        !(p?.type === 'MemberExpression' && p.object === node) &&
        p?.type !== 'Property' &&
        p?.type !== 'ImportSpecifier'
      ) {
        fail(node, `an alias or value use of \`${node.name}\` fails closed`);
      }
    }
    if (
      node.type === 'MemberExpression' &&
      node.object.type === 'Identifier' &&
      node.object.name === 'globalThis'
    ) {
      const prop = propertyName(node, parents, bindings);
      if (prop === 'Object' || prop === 'Reflect' || prop === undefined) {
        fail(node, '`globalThis.Object` and `globalThis.Reflect` fail closed');
      }
    }
  }

  // 3. Prisma helpers.
  for (const node of nodes) {
    if (
      node.type !== 'MemberExpression' ||
      node.object.type !== 'Identifier' ||
      node.object.name !== 'Prisma'
    ) {
      continue;
    }
    const prop = propertyName(node, parents, bindings);
    if (prop === 'validator') {
      fail(node, '`Prisma.validator` is not allowed in a protected file');
    } else if (prop === 'sql' || prop === 'join' || prop === 'raw') {
      const inside = ancestors(node, parents).some(
        (a) =>
          a.type === 'CallExpression' &&
          a.callee.type === 'MemberExpression' &&
          rawOps.has(propertyName(a.callee, parents, bindings)) &&
          isRoot(a.callee.object) &&
          a.arguments.some((arg) => arg.range[0] <= node.range[0] && node.range[1] <= arg.range[1])
      );
      if (!inside) {
        fail(node, `\`Prisma.${prop}\` may only be an argument of $queryRaw or $executeRaw`);
      }
    }
  }

  // 4. JSDoc type names.
  for (const comment of comments) {
    if (comment.type !== 'Block') {
      continue;
    }
    const re =
      /@(?:type|returns?|param|typedef)\b[^\n]*\bPrisma\.\w*(?:Include|Select|Omit|Args|Input)\b/g;
    if (re.test(comment.value)) {
      violations.push(
        `R6 ${relPath}:${comment.loc.start.line} a JSDoc tag names a Prisma argument type`
      );
    }
  }
  return violations;
}

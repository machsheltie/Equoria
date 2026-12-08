// The call walk under the cron catalog tie of check-game-wide-lock-exclusive.mjs
// (checkCronCatalog, Equoria-umw66). Not a check itself: run-all.sh only runs
// check-*.mjs.
//
// From a function, the walk follows everything that function can call, at any
// depth, through every repository module it reaches (services/jobs, modules/,
// utils/, ...). Each file is parsed (espree); a function's whole body is
// walked, callbacks and nested functions included. In that body:
//
//   - a reference (called or not) to a function the file defines (a function
//     declaration, an arrow or function held in a const) or imports (named,
//     default, namespace, re-exported through barrels and `export *`) is
//     followed into its definition;
//   - `x.m` on a binding the file defines or imports is followed into `m`: an
//     export of a namespace, a property of an object literal (`export default
//     { m }`, `Object.freeze({ ... })`), a method of a class or of a class
//     instance (`export default new Service()`), through chains (`a.b.m`);
//   - `this.m` is followed into every method `m` of a class in the same file,
//     and `this.f.m` through every value the file's classes assign to `this.f`;
//   - `await import('literal')` destructured, bound to a name or accessed
//     directly is followed like a static import;
//   - a module-level value that is not a function (an object, an array, a
//     class, a call and its arguments) is walked whole when referenced;
//   - a value a repository factory or an IIFE produced (`export const s =
//     make()`) is walked whole, the factory's body and the call's arguments
//     included, and what the factory returns (an object literal, a class
//     instance, a local it returns) is reached as well: `s.m` resolves to the
//     returned member, which reaches whatever the call reaches (its closure);
//     a member none of the returned values has fails closed; a factory's
//     parameter is what the call passes for it;
//   - a member assigned after its object is declared (`obj.m = fn`,
//     `this.field.m = fn`) is a member of that object;
//   - `this.emit(...)` in a class that extends EventEmitter walks every
//     listener the class registers with `this.on(...)`; a listener for one of
//     its events registered on anything else fails closed;
//   - `emitter.emit(...)` on a module-level Node EventEmitter (or a class that
//     extends it) walks every listener registered on that emitter in its
//     module, and, for a listener a subscribe wrapper takes as a parameter,
//     the argument every backend caller of the wrapper passes.
//
// Every function reached by a name a test can call is reported through
// `need`, with the key of the function: an export, the key of an exported
// object literal that holds it (`export default { wipe: wipeAll }` reports
// `wipe`), an object property or class method reached by its key, a function
// exported only as default (by its own name; an anonymous one fails closed),
// and a module-level value a factory returns a function for (`export const
// purge = withRetry(purgeAll)` reports `purge`). databaseReach(key) says
// whether it reaches a database
// operation: a Prisma call (`<client>.<model>.<operation>()`,
// `<client>.$<operation>()`) or any use of a binding from a module that loads
// the Prisma client or a database package (packages/database/prismaClient.mjs),
// or of a database package (a driver, a query builder) itself.
//
// A shape the walk cannot resolve statically fails closed through
// `unreadable`: an import() of a computed name, an import() used in another
// form, `require`, `createRequire` (under any local name), a module that
// cannot be parsed or resolved, a name a module does not export, a member an
// object literal, a class or a factory's result does not have, a `this.f` no
// class assigns, a module-level `let` never assigned, an anonymous default
// function, an event emitter that is exported or passed on, a listener it
// cannot resolve, a subscribe wrapper used other than by calling it (passed
// on, re-exported, loaded through import()). Members of values from packages, Node
// built-ins and globals (`new Map()`, the logger's winston instance) are not
// repository code and are not followed. A name a function binds itself (a
// parameter, a local) is not a module binding: what it is assigned from is
// part of the walked body, and a function passed in is walked where the
// caller names it.
import fs from 'node:fs';
import path from 'node:path';
import * as espree from 'espree';

const parse = (src) =>
  espree.parse(src, { ecmaVersion: 'latest', sourceType: 'module', range: true, loc: true });

const isFunction = (n) =>
  n?.type === 'FunctionDeclaration' ||
  n?.type === 'FunctionExpression' ||
  n?.type === 'ArrowFunctionExpression';
const isClass = (n) => n?.type === 'ClassDeclaration' || n?.type === 'ClassExpression';
const keyName = (key, computed) =>
  !computed && key?.type === 'Identifier'
    ? key.name
    : key?.type === 'Literal' && typeof key.value === 'string'
      ? key.value
      : null;

/** The string a module specifier node spells, or null when it is computed. */
function literalSpecifier(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0].value.cooked;
  }
  return null;
}

function children(node) {
  const out = [];
  for (const key of espree.VisitorKeys[node.type] ?? []) {
    const value = node[key];
    if (Array.isArray(value)) {
      for (const v of value) if (v) out.push(v);
    } else if (value && typeof value.type === 'string') {
      out.push(value);
    }
  }
  return out;
}

/** Every name a pattern (parameter, declarator id) binds. */
function patternNames(pattern, into) {
  if (!pattern) return;
  switch (pattern.type) {
    case 'Identifier':
      into.add(pattern.name);
      break;
    case 'ObjectPattern':
      for (const p of pattern.properties)
        patternNames(p.type === 'RestElement' ? p : p.value, into);
      break;
    case 'ArrayPattern':
      for (const p of pattern.elements) patternNames(p, into);
      break;
    case 'RestElement':
      patternNames(pattern.argument, into);
      break;
    case 'AssignmentPattern':
      patternNames(pattern.left, into);
      break;
    default:
  }
}

/**
 * Prisma calls: `<client>.<model>.<operation>(...)` and `<client>.$<operation>(...)`
 * (plain or tagged template). A database operation reached by a function makes
 * it one that can change rows.
 */
const postgresDrivers = new Set(['pg', 'pg-pool', 'pg-native', 'postgres']);
const prismaPackage = (name) =>
  name === 'prisma' || name === '.prisma' || name.startsWith('@prisma/');
const modelOperations = new Set([
  'findMany',
  'findFirst',
  'findFirstOrThrow',
  'findUnique',
  'findUniqueOrThrow',
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'upsert',
  'delete',
  'deleteMany',
  'count',
  'aggregate',
  'groupBy',
]);
export function databaseOperation(n) {
  const callee =
    n.type === 'CallExpression' ? n.callee : n.type === 'TaggedTemplateExpression' ? n.tag : null;
  if (callee?.type !== 'MemberExpression' || callee.computed) return null;
  const op = callee.property.name;
  if (op?.startsWith('$') && op !== '$on' && op !== '$extends') return op;
  if (modelOperations.has(op) && callee.object.type === 'MemberExpression') return op;
  return null;
}

/** Is identifier `n` (under `parent`) a reference to a binding, not a property key or label? */
function isReference(n, parent) {
  if (!parent) return true;
  if (parent.type === 'MemberExpression') return parent.property !== n || parent.computed;
  if (
    (parent.type === 'Property' ||
      parent.type === 'MethodDefinition' ||
      parent.type === 'PropertyDefinition') &&
    parent.key === n
  ) {
    return parent.computed;
  }
  return !['LabeledStatement', 'BreakStatement', 'ContinueStatement', 'MetaProperty'].includes(
    parent.type
  );
}

/** Every node of `root` -> its parent. */
function parentMap(root) {
  const parents = new Map();
  const index = (n, parent) => {
    parents.set(n, parent);
    for (const c of children(n)) index(c, n);
  };
  index(root, null);
  return parents;
}

const eventsModule = /^(node:)?events$/;
const emitterMethods = new Set([
  'on',
  'once',
  'addListener',
  'prependListener',
  'prependOnceListener',
  'off',
  'removeListener',
  'removeAllListeners',
  'emit',
  'setMaxListeners',
  'getMaxListeners',
  'listenerCount',
  'listeners',
  'rawListeners',
  'eventNames',
]);
const listenerMethods = new Set([
  'on',
  'once',
  'addListener',
  'prependListener',
  'prependOnceListener',
]);

/** `Object.freeze(x)` is x. */
function unwrap(node) {
  let n = node;
  while (
    n?.type === 'CallExpression' &&
    n.callee.type === 'MemberExpression' &&
    n.callee.object.type === 'Identifier' &&
    n.callee.object.name === 'Object' &&
    keyName(n.callee.property, n.callee.computed) === 'freeze' &&
    n.arguments.length === 1
  ) {
    n = n.arguments[0];
  }
  return n;
}

/**
 * createCallWalker({ root, resolveLoad, need(name, where), unreadable(file, message) })
 * returns { visitBinding(fileAbs, name, chain), visitClassMethod(fileAbs, className, method, chain) }.
 * resolveLoad(fromAbs, specifier, root) is the check's resolver ({ kind: 'file', abs, rel } |
 * { kind: 'builtin' | 'process' | 'package' | 'database' } | { kind: 'unresolved' }).
 */
export function createCallWalker({ root, resolveLoad, need, unreadable }) {
  const modules = new Map();
  const visited = new Set();
  // The call graph the walk saw: function key -> keys it reaches, and the
  // database operations each function's own body runs.
  const edges = new Map();
  const dbOps = new Map();
  const moduleOfKey = new Map();
  const stack = [];
  const nodeKey = (mod, node) => `${mod.abs}:${node.range[0]}:${node.range[1]}:${node.type}`;
  const rel = (abs) => path.relative(root, abs).split(path.sep).join('/');
  const reported = new Set();
  const fail = (file, message, chain) => {
    if (reported.has(`${file} ${message}`)) return;
    reported.add(`${file} ${message}`);
    unreadable(
      file,
      `${message} (reached by ${chain}); the cron walk fails closed on a shape it cannot resolve statically`
    );
  };

  function moduleAt(abs, chain) {
    if (modules.has(abs)) return modules.get(abs);
    let ast;
    try {
      ast = parse(fs.readFileSync(abs, 'utf8'));
    } catch (err) {
      fail(rel(abs), `cannot be parsed (${err.message})`, chain);
      modules.set(abs, null);
      return null;
    }
    const mod = {
      abs,
      ast,
      rel: rel(abs),
      imports: new Map(),
      defs: new Map(),
      exports: new Map(),
      stars: [],
      classes: [],
    };
    const indexDeclaration = (node) => {
      const names = [];
      if ((node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') && node.id) {
        mod.defs.set(node.id.name, node);
        names.push(node.id.name);
      } else if (node.type === 'VariableDeclaration') {
        for (const d of node.declarations) {
          if (d.id.type === 'Identifier') {
            mod.defs.set(d.id.name, d.init ?? { type: 'Uninitialized' });
            names.push(d.id.name);
          } else if (
            d.init?.type === 'AwaitExpression' &&
            d.init.argument.type === 'ImportExpression' &&
            d.id.type === 'ObjectPattern'
          ) {
            const specifier = literalSpecifier(d.init.argument.source);
            for (const p of d.id.properties) {
              const local =
                p.type === 'Property'
                  ? p.value.type === 'AssignmentPattern'
                    ? p.value.left
                    : p.value
                  : null;
              const imported = p.type === 'Property' ? keyName(p.key, p.computed) : null;
              if (specifier !== null && local?.type === 'Identifier' && imported) {
                mod.imports.set(local.name, { kind: 'named', imported, specifier });
              } else {
                const bound = new Set();
                patternNames(p, bound);
                for (const n of bound)
                  mod.defs.set(n, { type: 'Unresolvable', what: 'a computed import() binding' });
              }
              names.push(...(local?.type === 'Identifier' ? [local.name] : []));
            }
          } else {
            const bound = new Set();
            patternNames(d.id, bound);
            for (const n of bound) {
              mod.defs.set(n, { type: 'Destructured', init: d.init });
              names.push(n);
            }
          }
        }
      }
      return names;
    };
    for (const node of ast.body) {
      if (node.type === 'ImportDeclaration') {
        for (const s of node.specifiers) {
          const specifier = node.source.value;
          if (s.type === 'ImportNamespaceSpecifier') {
            mod.imports.set(s.local.name, { kind: 'namespace', specifier });
          } else if (s.type === 'ImportDefaultSpecifier') {
            mod.imports.set(s.local.name, { kind: 'named', imported: 'default', specifier });
          } else {
            const imported = s.imported.name ?? s.imported.value;
            mod.imports.set(s.local.name, { kind: 'named', imported, specifier });
          }
        }
      } else if (node.type === 'ExportNamedDeclaration') {
        if (node.declaration) {
          for (const name of indexDeclaration(node.declaration))
            mod.exports.set(name, { local: name });
        }
        for (const s of node.specifiers) {
          const exported = s.exported.name ?? s.exported.value;
          const local = s.local.name ?? s.local.value;
          mod.exports.set(
            exported,
            node.source ? { from: node.source.value, imported: local } : { local }
          );
        }
      } else if (node.type === 'ExportDefaultDeclaration') {
        const decl = node.declaration;
        if ((decl.type === 'FunctionDeclaration' || decl.type === 'ClassDeclaration') && decl.id) {
          indexDeclaration(decl);
          mod.exports.set('default', { local: decl.id.name });
        } else if (decl.type === 'Identifier') {
          mod.exports.set('default', { local: decl.name });
        } else {
          mod.exports.set('default', { value: decl });
        }
      } else if (node.type === 'ExportAllDeclaration') {
        if (node.exported) {
          mod.exports.set(node.exported.name ?? node.exported.value, {
            namespaceFrom: node.source.value,
          });
        } else {
          mod.stars.push(node.source.value);
        }
      } else {
        indexDeclaration(node);
      }
    }
    const findClasses = (n) => {
      if (isClass(n)) mod.classes.push(n);
      // Any import of the Prisma client or a database driver, static or import().
      const source = literalSpecifier(n.source);
      if (
        source !== null &&
        [
          'ImportDeclaration',
          'ImportExpression',
          'ExportAllDeclaration',
          'ExportNamedDeclaration',
        ].includes(n.type)
      ) {
        const name = source.startsWith('@')
          ? source.split('/').slice(0, 2).join('/')
          : source.split('/')[0];
        if (postgresDrivers.has(name) || prismaPackage(name)) {
          mod.loadsDatabasePackage = true;
        }
      }
      for (const c of children(n)) findClasses(c);
    };
    findClasses(ast);
    modules.set(abs, mod);
    return mod;
  }

  // A value reference: { mod, node, name } | { mod, namespace: true } | { external: true } | { failed: true }.
  const external = { external: true };
  const failed = { failed: true };
  const covered = { covered: true };
  const databaseClient = { external: true, database: true };

  function resolveSpecifier(mod, specifier, chain) {
    const target = resolveLoad(mod.abs, specifier, root);
    if (target.kind === 'file') {
      const m = moduleAt(target.abs, chain);
      return m ? { mod: m } : failed;
    }
    if (target.kind === 'unresolved' || target.kind === 'unknown') {
      fail(mod.rel, `loads ${specifier}, which cannot be resolved`, chain);
      return failed;
    }
    // A database package (a driver, a query builder; not Prisma's own packages,
    // whose `Prisma.sql` helpers build no query on their own), or a module of the
    // repository's database package that loads the Prisma client or a driver
    // (prismaClient.mjs): any use of what it exports counts as a database
    // operation. The package's other modules (pure helpers) are walked like any
    // other.
    if (target.kind === 'database') {
      if (target.name.startsWith('packages/database/')) {
        const m = moduleAt(path.join(root, target.name), chain);
        if (!m) return failed;
        return m.loadsDatabasePackage ? databaseClient : { mod: m };
      }
      return prismaPackage(target.name) ? external : databaseClient;
    }
    return external;
  }

  function resolveExport(mod, name, chain, seen = new Set()) {
    const key = `${mod.abs}#${name}`;
    if (seen.has(key)) return null;
    seen.add(key);
    const e = mod.exports.get(name);
    if (e?.local) return binding(mod, e.local, chain);
    if (e?.value) return { mod, node: e.value, name };
    if (e?.from || e?.namespaceFrom) {
      const t = resolveSpecifier(mod, e.from ?? e.namespaceFrom, chain);
      if (!t.mod) return t;
      if (e.namespaceFrom) return { mod: t.mod, namespace: true };
      return resolveExport(t.mod, e.imported, chain, seen) ?? notExported(t.mod, e.imported, chain);
    }
    if (name === 'default') return null;
    for (const star of mod.stars) {
      const t = resolveSpecifier(mod, star, chain);
      if (!t.mod) return t;
      const r = resolveExport(t.mod, name, chain, seen);
      if (r) return r;
    }
    return null;
  }

  function notExported(mod, name, chain) {
    fail(mod.rel, `does not export ${name}`, chain);
    return failed;
  }

  /** The value a module-level name of `mod` is bound to, or null for a global. */
  function binding(mod, local, chain) {
    if (mod.defs.has(local)) return { mod, node: mod.defs.get(local), name: local };
    const imp = mod.imports.get(local);
    if (!imp) return null;
    return importRef(mod, imp, chain);
  }

  function importRef(mod, imp, chain) {
    const t = resolveSpecifier(mod, imp.specifier, chain);
    if (!t.mod) return t;
    if (imp.kind === 'namespace') return { mod: t.mod, namespace: true };
    return resolveExport(t.mod, imp.imported, chain) ?? notExported(t.mod, imp.imported, chain);
  }

  /**
   * What `name` is bound to inside function `fn`'s own body (not a nested
   * function's): its declaration's value, or an Unresolvable marker for a
   * parameter or a destructured or unassigned local; null when `fn` does not
   * bind it (it is then a module-level name).
   */
  function localDeclaration(fn, name) {
    if (!isFunction(fn)) return null;
    const params = new Set();
    for (const p of fn.params) patternNames(p, params);
    if (params.has(name)) return { type: 'Unresolvable', what: 'a parameter of a factory' };
    let found = null;
    const scan = (n) => {
      if (found) return;
      if (n !== fn.body && isFunction(n)) {
        if (n.type === 'FunctionDeclaration' && n.id?.name === name) found = n;
        return;
      }
      if (n.type === 'ClassDeclaration' && n.id?.name === name) {
        found = n;
        return;
      }
      if (n.type === 'VariableDeclarator') {
        const bound = new Set();
        patternNames(n.id, bound);
        if (bound.has(name)) {
          found =
            n.id.type === 'Identifier' && n.init
              ? n.init
              : { type: 'Unresolvable', what: 'a destructured or unassigned local of a factory' };
          return;
        }
      }
      for (const c of children(n)) scan(c);
    };
    scan(fn.body);
    return found;
  }

  /** Parameter `name` of `fn` as { index, fallback } when it is a plain (or defaulted) one, else null. */
  function parameterOf(fn, name) {
    if (!isFunction(fn)) return null;
    for (const [index, p] of fn.params.entries()) {
      if (p.type === 'Identifier' && p.name === name) return { index, fallback: null };
      if (p.type === 'AssignmentPattern' && p.left.type === 'Identifier' && p.left.name === name) {
        return { index, fallback: p.right };
      }
    }
    return null;
  }

  /**
   * Follow identifiers and Object.freeze to the value node. A reference with a
   * `scope` (a value a factory returns: { mod, node: the factory }) resolves
   * names the factory binds itself before module-level ones.
   */
  function deref(ref, chain) {
    let r = ref;
    for (let i = 0; i < 50 && r?.node; i += 1) {
      const n = unwrap(r.node);
      if (n.type === 'Identifier') {
        // A parameter of the factory is what the call passes for it (or its default).
        const param = r.scope ? parameterOf(r.scope.node, n.name) : null;
        const call = r.scope?.call ? unwrap(r.scope.call.node) : null;
        const args = (call?.type === 'AwaitExpression' ? unwrap(call.argument) : call)?.arguments;
        const arg = param && args ? args[param.index] : undefined;
        if (
          param &&
          args &&
          !args.slice(0, param.index + 1).some((a) => a.type === 'SpreadElement')
        ) {
          if (arg) {
            r = { mod: r.scope.call.mod, node: arg, name: null, scope: r.scope.call.scope };
            continue;
          }
          if (param.fallback) {
            r = { mod: r.mod, node: param.fallback, name: null, scope: r.scope };
            continue;
          }
          return external;
        }
        const local = r.scope ? localDeclaration(r.scope.node, n.name) : null;
        r = local
          ? { mod: r.mod, node: local, name: null, scope: r.scope }
          : binding(r.mod, n.name, chain);
      } else if (n.type === 'AwaitExpression' && r.scope) {
        r = { ...r, node: n.argument };
      } else {
        return n === r.node ? r : { ...r, node: n };
      }
    }
    return r;
  }

  const exportNames = (mod, local) =>
    [...mod.exports].filter(([, e]) => e.local === local).map(([name]) => name);

  /**
   * The keys under which an exported object literal of `mod` (at any depth)
   * holds the module-level function `local`: `export default { wipe: wipeAll }`
   * exposes wipeAll as `wipe`, a name a test can call it by.
   */
  function memberAliases(mod, local) {
    if (!mod.aliases) {
      mod.aliases = new Map();
      const seen = new Set();
      const add = (value) => {
        const o = unwrap(value);
        if (o?.type !== 'ObjectExpression' || seen.has(o)) return;
        seen.add(o);
        for (const p of o.properties) {
          if (p.type !== 'Property') continue;
          const key = keyName(p.key, p.computed);
          const v = unwrap(p.value);
          if (key && v.type === 'Identifier') {
            if (!mod.aliases.has(v.name)) mod.aliases.set(v.name, []);
            mod.aliases.get(v.name).push(key);
          } else {
            add(v);
          }
        }
      };
      for (const [, e] of mod.exports) {
        if (e.value) add(e.value);
        else if (e.local && mod.defs.has(e.local)) add(mod.defs.get(e.local));
      }
    }
    return mod.aliases.get(local) ?? [];
  }

  /**
   * Make the walked function `fromKey` reach the call that made it (the
   * factory's body and the arguments the call passes: its closure).
   */
  function linkToFactory(fromKey, scope, chain) {
    if (!edges.has(fromKey)) return;
    const target = scope.call ?? scope;
    stack.push(fromKey);
    visit(target.mod, target.node, chain);
    stack.pop();
  }

  /**
   * The repository function a call value runs (`make()`, `await make()`,
   * `helpers.make()`, an IIFE), as { mod, node }, or null for a call to a
   * package, a global or a value the walk cannot name.
   */
  function factoryOf(r, chain) {
    let call = unwrap(r.node);
    if (call?.type === 'AwaitExpression') call = unwrap(call.argument);
    if (call?.type !== 'CallExpression') return null;
    const callee = call.callee;
    if (isFunction(callee)) return { mod: r.mod, node: callee };
    let f = null;
    if (callee.type === 'Identifier') {
      if (!r.scope && producedOutside(r.mod, call, chain)) return null;
      f = deref({ mod: r.mod, node: callee, name: null, scope: r.scope }, chain);
    } else if (
      callee.type === 'MemberExpression' &&
      !callee.computed &&
      callee.object.type === 'Identifier'
    ) {
      if (!r.scope && producedOutside(r.mod, call, chain)) return null;
      const obj = deref({ mod: r.mod, node: callee.object, name: null, scope: r.scope }, chain);
      if (obj?.node || obj?.namespace) {
        const m = member(obj, keyName(callee.property, false), chain, r.mod.rel, { quiet: true });
        f = m?.node ? deref(m, chain) : null;
      }
    }
    return f?.node && isFunction(f.node) ? { mod: f.mod, node: f.node } : null;
  }

  /** The expressions a function returns (its own `return`s, not a nested function's). */
  function returnsOf(fn) {
    if (fn.node.type === 'ArrowFunctionExpression' && fn.node.expression) return [fn.node.body];
    const out = [];
    const scan = (n) => {
      if (n !== fn.node.body && isFunction(n)) return;
      if (n.type === 'ReturnStatement' && n.argument) out.push(n.argument);
      for (const c of children(n)) scan(c);
    };
    scan(fn.node.body);
    return out;
  }
  const resolvingFactories = new Set();

  /** Is `node`, a `new` callee in `r.mod`, Node's EventEmitter or a class that extends it? */
  function isEmitterClass(r, node, chain, depth = 0) {
    const n = unwrap(node);
    if (!n || depth > 20) return false;
    const { mod } = r;
    const shadowedHere = (name) =>
      mod.defs.has(name) || Boolean(r.scope && localDeclaration(r.scope.node, name));
    if (n.type === 'Identifier' && !shadowedHere(n.name)) {
      const imp = mod.imports.get(n.name);
      if (imp && eventsModule.test(imp.specifier)) {
        return (
          imp.kind === 'named' && (imp.imported === 'EventEmitter' || imp.imported === 'default')
        );
      }
    } else if (
      n.type === 'MemberExpression' &&
      !n.computed &&
      n.object.type === 'Identifier' &&
      keyName(n.property, false) === 'EventEmitter' &&
      !shadowedHere(n.object.name)
    ) {
      const imp = mod.imports.get(n.object.name);
      if (imp && eventsModule.test(imp.specifier)) return true;
    }
    const c = deref({ mod, node: n, name: null, scope: r.scope }, chain);
    if (c?.node && isClass(c.node) && c.node.superClass) {
      return isEmitterClass(c, c.node.superClass, chain, depth + 1);
    }
    return false;
  }

  /** The repository's backend source files (not tests, not packages), for finding callers. */
  let backendSources = null;
  const sourceTexts = new Map();
  function listBackendSources() {
    if (backendSources) return backendSources;
    backendSources = [];
    const skip = new Set(['node_modules', '__tests__', 'tests', 'coverage', '.jest-cache']);
    const scan = (dir) => {
      // An unreadable directory throws: a caller it hides would be missed.
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const abs = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (!skip.has(e.name)) scan(abs);
        } else if (/\.(mjs|js|cjs)$/.test(e.name) && !/\.test\.(mjs|js|cjs)$/.test(e.name)) {
          backendSources.push(abs);
        }
      }
    };
    scan(path.join(root, 'backend'));
    return backendSources;
  }
  const textOf = (abs) => {
    if (!sourceTexts.has(abs)) sourceTexts.set(abs, fs.readFileSync(abs, 'utf8'));
    return sourceTexts.get(abs);
  };
  const parentsOf = (mod) => {
    mod.parents ??= parentMap(mod.ast);
    return mod.parents;
  };
  const isImportLocal = (parent) =>
    [
      'ImportSpecifier',
      'ImportDefaultSpecifier',
      'ImportNamespaceSpecifier',
      'ExportSpecifier',
    ].includes(parent?.type);

  /**
   * Emitting on a module-level event emitter runs every listener registered on
   * it: each `.on` / `.once` / `.addListener` / `.prepend*Listener` on that
   * name in its module is followed, the listener walked as if the emitting
   * function called it. An emitter that is exported or passed on, or a
   * listener the walk cannot resolve, fails closed.
   */
  function followListeners(r, chain) {
    const at = `${chain} -> ${r.name ?? 'an event emitter'}.emit`;
    if (!r.name || r.scope) {
      fail(
        r.mod.rel,
        'emits on an event emitter that is not a module-level name, so the walk cannot find its listeners',
        at
      );
      return;
    }
    const { mod } = r;
    if (exportNames(mod, r.name).length > 0 || memberAliases(mod, r.name).length > 0) {
      fail(
        mod.rel,
        `exports the event emitter ${r.name}, so a listener can be registered anywhere`,
        at
      );
      return;
    }
    const parents = parentsOf(mod);
    const scan = (n) => {
      if (n.type === 'Identifier' && n.name === r.name) {
        const parent = parents.get(n);
        const declares = parent?.type === 'VariableDeclarator' && parent.id === n;
        if (isReference(n, parent) && !declares) {
          if (parent.type === 'MemberExpression' && parent.object === n && !parent.computed) {
            const call = parents.get(parent);
            if (
              listenerMethods.has(keyName(parent.property, false)) &&
              call?.type === 'CallExpression' &&
              call.callee === parent
            ) {
              followListener(mod, call.arguments[1], call, at, new Set());
            }
          } else {
            fail(
              mod.rel,
              `passes the event emitter ${r.name} on (line ${n.loc.start.line}), so the walk cannot find its listeners`,
              at
            );
          }
        }
      }
      for (const c of children(n)) scan(c);
    };
    scan(mod.ast);
  }

  /** The classes of `mod` that extend Node's EventEmitter. */
  function emitterClasses(mod, chain) {
    mod.emitterClasses ??= mod.classes.filter(
      (c) => c.superClass && isEmitterClass({ mod }, c.superClass, chain)
    );
    return mod.emitterClasses;
  }

  /**
   * `this.emit(...)` in an EventEmitter subclass: walk every listener its
   * classes register on themselves (`this.on(event, fn)`). A listener for one
   * of the events they emit registered on anything else (an instance, in any
   * backend module) cannot be tied to the emitter and fails closed, and so
   * does an event whose name is computed.
   */
  function followThisListeners(mod, chain) {
    const at = `${chain} -> this.emit`;
    const events = new Set();
    for (const cls of emitterClasses(mod, chain)) {
      const scan = (n) => {
        if (
          n.type === 'CallExpression' &&
          n.callee.type === 'MemberExpression' &&
          !n.callee.computed &&
          n.callee.object.type === 'ThisExpression'
        ) {
          const method = keyName(n.callee.property, false);
          if (listenerMethods.has(method)) followListener(mod, n.arguments[1], n, at, new Set());
          if (method === 'emit') {
            const event = literalSpecifier(n.arguments[0]);
            if (event === null) {
              fail(
                mod.rel,
                `emits an event whose name is computed (line ${n.loc.start.line}), so the walk cannot find its listeners`,
                at
              );
            } else {
              events.add(event);
            }
          }
        }
        for (const c of children(n)) scan(c);
      };
      scan(cls);
    }
    for (const abs of listBackendSources()) {
      const text = textOf(abs);
      for (const event of events) {
        const quoted = event.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const methods = [...listenerMethods].join('|');
        const elsewhere = new RegExp(
          `(?<!\\bthis\\s*)\\.\\s*(?:${methods})\\s*\\(\\s*(['"\`])${quoted}\\1`
        ).exec(text);
        if (elsewhere) {
          const line = text.slice(0, elsewhere.index).split('\n').length;
          fail(
            rel(abs),
            `registers a listener for '${event}', an event ${mod.rel} emits, on a value the walk cannot tie to the emitter (line ${line})`,
            at
          );
        }
      }
    }
  }

  /** Walk the listener `arg` registered at `site` in `mod` (an inline function, a named one, or a parameter its callers fill). */
  function followListener(mod, arg, site, at, seen) {
    const a = arg && arg.type !== 'SpreadElement' ? unwrap(arg) : null;
    const line = site.loc.start.line;
    const unresolved = () =>
      fail(mod.rel, `registers a listener (line ${line}) the walk cannot resolve statically`, at);
    if (a && isFunction(a)) {
      visit(mod, a, at);
      return;
    }
    if (a?.type !== 'Identifier') {
      unresolved();
      return;
    }
    const parents = parentsOf(mod);
    for (let p = parents.get(site); p; p = parents.get(p)) {
      if (!isFunction(p)) continue;
      const index = p.params.findIndex((q) => {
        const names = new Set();
        patternNames(q, names);
        return names.has(a.name);
      });
      if (index >= 0) {
        const param = p.params[index];
        if (param.type === 'AssignmentPattern' && param.left.type === 'Identifier') {
          followListener(mod, param.right, site, at, seen);
        } else if (param.type !== 'Identifier') {
          unresolved();
          return;
        }
        followParameter(mod, p, index, at, seen);
        return;
      }
      const local = localDeclaration(p, a.name);
      if (local) {
        const t = deref({ mod, node: local, name: null, scope: { mod, node: p } }, at);
        if (t?.node && isFunction(t.node)) visit(t.mod, t.node, at);
        else unresolved();
        return;
      }
    }
    const t = deref({ mod, node: a, name: null }, at);
    if (t?.node && isFunction(t.node)) visit(t.mod, t.node, at);
    else if (!t?.external) unresolved();
  }

  /**
   * A listener is a parameter of `fn` (a subscribe wrapper): follow argument
   * `index` of every call of `fn` in its module and in every backend module
   * that imports it. A use of `fn` that is not a call (it is passed on,
   * re-exported or loaded through import()) fails closed.
   */
  function followParameter(mod, fn, index, at, seen) {
    const fnKey = nodeKey(mod, fn);
    if (seen.has(fnKey)) return;
    seen.add(fnKey);
    const parents = parentsOf(mod);
    const parent = parents.get(fn);
    const local =
      fn.type === 'FunctionDeclaration' && fn.id && mod.defs.get(fn.id.name) === fn
        ? fn.id.name
        : parent?.type === 'VariableDeclarator' &&
            parent.init === fn &&
            parent.id.type === 'Identifier' &&
            mod.defs.get(parent.id.name) === fn
          ? parent.id.name
          : null;
    if (!local) {
      fail(
        mod.rel,
        `registers a listener passed to a function that is not a module-level name (line ${fn.loc.start.line}), so the walk cannot find its callers`,
        at
      );
      return;
    }
    const named = exportNames(mod, local);
    const members = new Set([
      ...named.filter((n) => n !== 'default'),
      ...memberAliases(mod, local),
    ]);
    const calls = (m, isCallee, isHolderMember) => {
      const ps = parentsOf(m);
      const scan = (n) => {
        if (n.type === 'Identifier') {
          const p = ps.get(n);
          const declares =
            ['FunctionDeclaration', 'FunctionExpression', 'VariableDeclarator'].includes(p?.type) &&
            p.id === n;
          if (isReference(n, p) && !isImportLocal(p) && !declares) {
            if (isCallee(n)) {
              if (p?.type === 'CallExpression' && p.callee === n) {
                followListener(m, p.arguments[index], p, at, seen);
              } else if (
                !(m === mod && (p?.type === 'Property' || p?.type === 'ExportSpecifier'))
              ) {
                fail(
                  m.rel,
                  `uses ${local} of ${mod.rel} other than by calling it (line ${n.loc.start.line}), so the walk cannot follow the listener it registers`,
                  at
                );
              }
            } else if (
              isHolderMember(n) &&
              p?.type === 'MemberExpression' &&
              p.object === n &&
              !p.computed &&
              members.has(keyName(p.property, false))
            ) {
              const call = ps.get(p);
              if (call?.type === 'CallExpression' && call.callee === p) {
                followListener(m, call.arguments[index], call, at, seen);
              } else {
                fail(
                  m.rel,
                  `uses ${local} of ${mod.rel} other than by calling it (line ${n.loc.start.line}), so the walk cannot follow the listener it registers`,
                  at
                );
              }
            }
          }
        }
        for (const c of children(n)) scan(c);
      };
      scan(m.ast);
    };
    // Its own module: calls by its local name.
    calls(
      mod,
      (n) => n.name === local && !localShadows(mod, n),
      () => false
    );
    // Every other backend module that loads it.
    const base = path.basename(mod.abs).replace(/\.(mjs|js|cjs)$/, '');
    const dir = path.basename(path.dirname(mod.abs));
    for (const abs of listBackendSources()) {
      const text = abs === mod.abs ? '' : textOf(abs);
      if (!text.includes(base) && !(base === 'index' && text.includes(dir))) continue;
      const other = moduleAt(abs, at);
      if (!other) continue;
      const loadsIt = (specifier) => {
        const t = resolveLoad(other.abs, specifier, root);
        return t.kind === 'file' && t.abs === mod.abs;
      };
      const direct = new Set();
      const holders = new Set();
      for (const [l, imp] of other.imports) {
        if (!loadsIt(imp.specifier)) continue;
        if (imp.kind === 'namespace') holders.add(l);
        else if (named.includes(imp.imported)) direct.add(l);
        else if (imp.imported === 'default') holders.add(l);
      }
      const reexports =
        [...other.exports.values()].some(
          (e) => (e.from && loadsIt(e.from)) || (e.namespaceFrom && loadsIt(e.namespaceFrom))
        ) || other.stars.some(loadsIt);
      let dynamic = false;
      const findImports = (n) => {
        if (n.type === 'ImportExpression') {
          const s = literalSpecifier(n.source);
          if (s === null || loadsIt(s)) dynamic = true;
        }
        for (const c of children(n)) findImports(c);
      };
      findImports(other.ast);
      if (reexports || dynamic) {
        fail(
          other.rel,
          `${reexports ? 're-exports' : 'loads through import()'} ${mod.rel}, whose ${local} registers a listener, so the walk cannot follow its calls`,
          at
        );
        continue;
      }
      if (direct.size === 0 && holders.size === 0) continue;
      calls(
        other,
        (n) => direct.has(n.name) && !localShadows(other, n),
        (n) => holders.has(n.name) && !localShadows(other, n)
      );
    }
  }

  /** Does a function around identifier `n` in `m` bind its name itself? */
  function localShadows(m, n) {
    const ps = parentsOf(m);
    for (let p = ps.get(n); p; p = ps.get(p)) {
      if (isFunction(p)) {
        const names = new Set();
        for (const q of p.params) patternNames(q, names);
        if (names.has(n.name) || localDeclaration(p, n.name)) return true;
      }
    }
    return false;
  }

  /** Reach a value: walk it, and report the name a test can call it by. */
  function reach(ref, chain, { callable } = {}) {
    const r = deref(ref, chain);
    if (!r || r.external || r.failed || r.covered) return;
    if (r.namespace) {
      for (const name of r.mod.exports.keys()) {
        reach(resolveExport(r.mod, name, chain), `${chain} -> ${name}`, { callable: name });
      }
      for (const star of r.mod.stars) {
        const t = resolveSpecifier(r.mod, star, chain);
        if (t.mod) reach({ mod: t.mod, namespace: true }, chain);
      }
      return;
    }
    const node = r.node;
    if (node.type === 'Unresolvable') {
      fail(r.mod.rel, `${r.name} is ${node.what}`, chain);
      return;
    }
    if (isFunction(node)) {
      // The names a test can call it by: the name it was reached by, its
      // exports, and the keys of exported object literals that hold it. A
      // function exported only as default is called under whatever name the
      // test imports it as; it is reported by its own name, and an anonymous
      // one fails closed.
      const names = new Set(callable ? [callable] : []);
      let isDefault = callable === 'default' || r.name === 'default';
      if (r.name && !r.scope) {
        for (const n of exportNames(r.mod, r.name)) names.add(n);
        for (const n of memberAliases(r.mod, r.name)) names.add(n);
      }
      if (names.delete('default')) isDefault = true;
      if (names.size === 0 && isDefault) {
        const own = node.id?.name ?? (r.name && r.name !== 'default' ? r.name : null);
        if (own) {
          names.add(own);
        } else {
          fail(
            r.mod.rel,
            'exports a function only as an anonymous default, which a test can call under any name (name it, or export it by name)',
            chain
          );
        }
      }
      for (const n of names) need(n, chain, nodeKey(r.mod, node));
      visit(r.mod, node, chain);
      // A function a factory returns runs in the factory's closure: it reaches
      // whatever the factory's body reaches.
      if (r.scope) linkToFactory(nodeKey(r.mod, node), r.scope, chain);
      return;
    }
    if (node.type === 'Destructured') {
      if (node.init) visit(r.mod, node.init, chain);
      return;
    }
    if (node.type === 'Uninitialized') {
      for (const v of assignmentsTo(r.mod, r.name)) visit(r.mod, v, chain);
      return;
    }
    // A class or an object literal reached whole: each method is reached by
    // its own name (a test can call it as `x.method()`), everything else is
    // walked.
    if (isClass(node) || node.type === 'ObjectExpression') {
      const parts = isClass(node) ? node.body.body : node.properties;
      if (isClass(node) && node.superClass)
        reach({ mod: r.mod, node: node.superClass, name: null }, chain);
      for (const m of parts) {
        const name = m.key ? keyName(m.key, m.computed) : null;
        if (m.computed && m.key) visit(r.mod, m.key, chain);
        const named = name && name !== 'constructor';
        if (m.value && isFunction(m.value) && named) {
          reach({ mod: r.mod, node: m.value, name: null, scope: r.scope }, `${chain} -> ${name}`, {
            callable: name,
          });
        } else if (m.value && named && unwrap(m.value).type === 'Identifier') {
          // A member that names a function (`{ wipe: wipeAll }`, `{ wipeAll }`)
          // is reached by its key, whether or not the function is exported.
          const target = deref({ mod: r.mod, node: m.value, name: null, scope: r.scope }, chain);
          if (target?.node && isFunction(target.node)) {
            reach(target, `${chain} -> ${name}`, { callable: name });
          } else if (!r.scope) {
            visit(r.mod, m.value, chain);
          }
        } else if (m.value) {
          if (!r.scope) visit(r.mod, m.value, chain);
        } else if (m.type === 'SpreadElement') {
          reach({ mod: r.mod, node: m.argument, name: null, scope: r.scope }, chain);
        } else if (!r.scope) {
          visit(r.mod, m, chain);
        }
      }
      return;
    }
    // A value a repository factory or an IIFE produced: the call is walked
    // whole (the factory's body with it), and what the factory returns is
    // reached too, so each function member of a returned object or class is
    // reported by its key.
    if (r.scope && node.type === 'NewExpression') {
      reach({ mod: r.mod, node: node.callee, name: null, scope: r.scope }, chain);
      return;
    }
    const factory = factoryOf(r, chain);
    if (factory) {
      visit(r.mod, node, chain);
      const fKey = nodeKey(factory.mod, factory.node);
      if (resolvingFactories.has(fKey)) return;
      resolvingFactories.add(fKey);
      let returnsCallable = false;
      for (const value of returnsOf(factory)) {
        const v = deref(
          {
            mod: factory.mod,
            node: value,
            name: null,
            scope: { ...factory, call: { mod: r.mod, node, scope: r.scope } },
          },
          chain
        );
        if (v?.node && (isFunction(v.node) || v.node.what === 'a parameter of a factory')) {
          returnsCallable = true;
        }
        if (
          v?.node &&
          (v.node.type === 'ObjectExpression' ||
            isClass(v.node) ||
            v.node.type === 'NewExpression' ||
            isFunction(v.node) ||
            v.node.type === 'CallExpression')
        ) {
          reach(v, chain);
        }
      }
      resolvingFactories.delete(fKey);
      // A value that is itself a function the factory returns (a wrapper:
      // `export const purge = withRetry(purgeAll)`) is called by its own name.
      if (returnsCallable && r.name && !r.scope) {
        for (const n of [...exportNames(r.mod, r.name), ...memberAliases(r.mod, r.name)]) {
          if (n !== 'default') need(n, chain, nodeKey(r.mod, node));
        }
      }
      return;
    }
    visit(r.mod, node, chain);
  }

  /** The root identifier of a callee or member chain (`a` of `a.b(c).d`), or null. */
  function rootIdentifier(node) {
    let n = node;
    for (let i = 0; i < 50 && n; i += 1) {
      if (n.type === 'Identifier') return n;
      if (n.type === 'MemberExpression') n = n.object;
      else if (n.type === 'CallExpression' || n.type === 'NewExpression') n = n.callee;
      else if (n.type === 'AwaitExpression') n = n.argument;
      else if (n.type === 'ChainExpression') n = n.expression;
      else return null;
    }
    return null;
  }

  /** Is the value `node` of `mod` produced by a package or a global (`new Map()`, the logger)? */
  function producedOutside(mod, node, chain) {
    if (node.type !== 'CallExpression' && node.type !== 'NewExpression') return false;
    const id = rootIdentifier(node.callee);
    if (!id) return false;
    const origin = binding(mod, id.name, chain);
    return origin === null || Boolean(origin?.external);
  }

  /** The right-hand sides assigned to module-level `name` anywhere in `mod`. */
  function assignmentsTo(mod, name) {
    const out = [];
    const scan = (n) => {
      if (
        n.type === 'AssignmentExpression' &&
        n.left.type === 'Identifier' &&
        n.left.name === name
      ) {
        out.push(n.right);
      }
      for (const c of children(n)) scan(c);
    };
    scan(mod.ast);
    return out;
  }

  /**
   * The value of member `prop` of the value `ref`: a value reference, or
   * `covered` when the member's code is everything the value's own expression
   * reaches (a value a repository call produced: that call is walked whole, so
   * whatever the member runs is walked too), or `external`.
   */
  function member(ref, prop, chain, where, { quiet = false } = {}) {
    const r = deref(ref, chain);
    if (!r || r.external || r.failed || r.covered) return r ?? external;
    if (r.namespace) {
      return resolveExport(r.mod, prop, chain) ?? notExported(r.mod, prop, chain);
    }
    const node = r.node;
    const cannot = (what) => {
      if (!quiet) fail(where, `${what}, so ${prop} cannot be resolved`, chain);
      return failed;
    };
    const walkWhole = (n) => {
      visit(r.mod, n, chain);
      return covered;
    };
    if (node.type === 'Unresolvable') {
      if (!quiet) fail(r.mod.rel, `${r.name ?? prop} is ${node.what}`, chain);
      return failed;
    }
    if (node.type === 'ObjectExpression') {
      for (const p of [...node.properties].reverse()) {
        if (p.type === 'Property' && keyName(p.key, p.computed) === prop) {
          return { mod: r.mod, node: p.value, name: null, scope: r.scope };
        }
        if (p.type === 'SpreadElement') {
          const inner = member(
            { mod: r.mod, node: p.argument, name: null, scope: r.scope },
            prop,
            chain,
            where,
            { quiet: true }
          );
          if (!inner.failed) return inner;
        }
      }
      // A member assigned later (`this.resources.metadata = new Map()`, `obj.extra = fn`).
      const assigned = r.scope ? [] : memberAssignments(r.mod, r.name, prop);
      if (assigned.length > 0) {
        for (const v of assigned.slice(1)) visit(r.mod, v, chain);
        return { mod: r.mod, node: assigned[0], name: null };
      }
      return cannot(`${r.mod.rel} object ${r.name ?? ''} has no property ${prop}`);
    }
    if (node.type === 'NewExpression' && isEmitterClass(r, node.callee, chain)) {
      // An event emitter: emitting runs every listener registered on it.
      visit(r.mod, node, chain);
      if (prop === 'emit') followListeners(r, chain);
      return external;
    }
    if (isClass(node) || node.type === 'NewExpression') {
      const instance = node.type === 'NewExpression';
      if (instance && !r.scope && producedOutside(r.mod, node, chain)) {
        visit(r.mod, node, chain);
        return external;
      }
      let cls = instance
        ? deref({ mod: r.mod, node: node.callee, name: null, scope: r.scope }, chain)
        : r;
      for (let i = 0; i < 20 && cls?.node && isClass(cls.node); i += 1) {
        for (const m of cls.node.body.body) {
          if (keyName(m.key, m.computed) === prop && (m.static ?? false) === !instance) {
            return { mod: cls.mod, node: m.value, name: null, scope: cls.scope };
          }
        }
        cls = cls.node.superClass
          ? deref({ mod: cls.mod, node: cls.node.superClass, name: null }, chain)
          : null;
      }
      if (cls?.failed) return failed;
      // A field the constructor sets, or a method a package superclass has:
      // the instance's whole class is walked.
      if (instance) return walkWhole(node);
      return cannot(`${r.mod.rel} class ${r.name ?? ''} has no static method ${prop}`);
    }
    if (isFunction(node)) {
      return ['call', 'apply', 'bind'].includes(prop) ? r : external;
    }
    if (node.type === 'Uninitialized') {
      const values = assignmentsTo(r.mod, r.name);
      if (values.length === 0) {
        return cannot(`${r.mod.rel} ${r.name} is declared without a value and never assigned`);
      }
      for (const v of values) visit(r.mod, v, chain);
      return covered;
    }
    if (node.type === 'Destructured') {
      if (node.init && !producedOutside(r.mod, node.init, chain)) visit(r.mod, node.init, chain);
      return node.init && producedOutside(r.mod, node.init, chain) ? external : covered;
    }
    // A value a repository factory or an IIFE produced: the member is looked
    // up in what the factory returns (an object literal, a class instance, a
    // local it returns); the call is walked whole as well. A member the walk
    // cannot find there fails closed.
    const factory = factoryOf(r, chain);
    if (factory) {
      visit(r.mod, node, chain);
      const fKey = nodeKey(factory.mod, factory.node);
      if (resolvingFactories.has(fKey)) return covered;
      resolvingFactories.add(fKey);
      let fallback = null;
      try {
        for (const value of returnsOf(factory)) {
          const v = deref(
            {
              mod: factory.mod,
              node: value,
              name: null,
              scope: { ...factory, call: { mod: r.mod, node, scope: r.scope } },
            },
            chain
          );
          if (!v || ['Literal', 'TemplateLiteral'].includes(v.node?.type)) continue;
          if (v.external) {
            fallback = external;
            continue;
          }
          const found = member(v, prop, chain, where, { quiet: true });
          if (found?.node || found?.namespace) return found;
          if (found?.external) fallback = external;
          else if (found?.covered) fallback ??= covered;
        }
      } finally {
        resolvingFactories.delete(fKey);
      }
      if (fallback) return fallback;
      return cannot(
        `${r.mod.rel} ${r.name ?? 'a value'} is what a factory returns, and no value it returns has a member the walk can find`
      );
    }
    if (producedOutside(r.mod, node, chain)) {
      visit(r.mod, node, chain);
      return external;
    }
    // An array, a literal, a repository call's result, any other expression.
    return walkWhole(node);
  }

  /** Names a function binds for its own body: parameters and declarations, not those of nested functions. */
  function ownNames(fn) {
    const names = new Set();
    if (isFunction(fn)) {
      if (fn.id && fn.type === 'FunctionExpression') names.add(fn.id.name);
      for (const p of fn.params) patternNames(p, names);
    }
    const scan = (n) => {
      if (n !== fn && isFunction(n)) {
        if (n.type === 'FunctionDeclaration' && n.id) names.add(n.id.name);
        return;
      }
      if (n.type === 'VariableDeclarator') patternNames(n.id, names);
      else if (n.type === 'ClassDeclaration' && n.id) names.add(n.id.name);
      else if (n.type === 'CatchClause') patternNames(n.param, names);
      for (const c of children(n)) scan(c);
    };
    scan(isFunction(fn) ? fn.body : fn);
    return names;
  }

  /** The functions named `name` that are methods of a class or properties of an object literal in `mod`. */
  function methodsNamed(mod, name) {
    if (!mod.methods) {
      mod.methods = new Map();
      const scan = (n) => {
        if (
          (n.type === 'MethodDefinition' ||
            n.type === 'Property' ||
            n.type === 'PropertyDefinition') &&
          isFunction(n.value)
        ) {
          const key = keyName(n.key, n.computed);
          if (key) {
            if (!mod.methods.has(key)) mod.methods.set(key, []);
            mod.methods.get(key).push(n.value);
          }
        }
        for (const c of children(n)) scan(c);
      };
      scan(mod.ast);
    }
    return mod.methods.get(name) ?? [];
  }

  /** The values assigned to `this.<field>` (or declared as a class field) anywhere in `mod`. */
  function fieldValues(mod, field) {
    if (!mod.fields) {
      mod.fields = new Map();
      const add = (name, node) => {
        if (!mod.fields.has(name)) mod.fields.set(name, []);
        mod.fields.get(name).push(node);
      };
      const scan = (n) => {
        if (
          n.type === 'AssignmentExpression' &&
          n.left.type === 'MemberExpression' &&
          n.left.object.type === 'ThisExpression' &&
          !n.left.computed
        ) {
          add(keyName(n.left.property, false), n.right);
        } else if (n.type === 'PropertyDefinition' && !n.static && n.value) {
          add(keyName(n.key, n.computed), n.value);
        }
        for (const c of children(n)) scan(c);
      };
      for (const cls of mod.classes) scan(cls);
    }
    return mod.fields.get(field) ?? [];
  }

  /**
   * The values `mod` assigns to member `prop` of `owner`: a module-level name
   * (`obj.prop = v`) or a class field (`this.field.prop = v`, owner `this.field`).
   */
  function memberAssignments(mod, owner, prop) {
    if (!owner) return [];
    const field = owner.startsWith('this.') ? owner.slice(5) : null;
    const out = [];
    const scan = (n) => {
      const left = n.type === 'AssignmentExpression' ? n.left : null;
      if (
        left?.type === 'MemberExpression' &&
        !left.computed &&
        keyName(left.property, false) === prop &&
        (field
          ? left.object.type === 'MemberExpression' &&
            !left.object.computed &&
            left.object.object.type === 'ThisExpression' &&
            keyName(left.object.property, false) === field
          : left.object.type === 'Identifier' && left.object.name === owner)
      ) {
        out.push(n.right);
      }
      for (const c of children(n)) scan(c);
    };
    scan(mod.ast);
    return out;
  }

  /** Walk a function (or any module-level value) once: follow every module binding it reaches. */
  function visit(mod, node, chain) {
    const key = nodeKey(mod, node);
    if (stack.length > 0) edges.get(stack[stack.length - 1]).add(key);
    if (visited.has(key)) return;
    visited.add(key);
    edges.set(key, new Set());
    dbOps.set(key, []);
    moduleOfKey.set(key, mod.rel);
    stack.push(key);

    const parents = new Map();
    const indexParents = (n, parent) => {
      parents.set(n, parent);
      for (const c of children(n)) indexParents(c, n);
    };
    indexParents(node, null);

    // Names bound by import() in this body: local -> () => value reference.
    const aliases = new Map();
    // The function scopes around a node: the names each binds.
    const scopeNames = new Map();
    const shadowed = (n, name) => {
      for (let p = n; p; p = parents.get(p)) {
        if (isFunction(p) || p === node) {
          if (!scopeNames.has(p)) scopeNames.set(p, ownNames(p));
          if (scopeNames.get(p).has(name)) return true;
        }
      }
      return false;
    };
    // `require` (a global in no ES module), or `createRequire` imported from
    // node:module, under any local name.
    const loadsByName = (n) => {
      if (shadowed(n, n.name) || aliases.has(n.name)) return false;
      if (n.name === 'require' && !mod.defs.has('require') && !mod.imports.has('require'))
        return true;
      const imp = mod.imports.get(n.name);
      return Boolean(
        imp &&
        /^(node:)?module$/.test(imp.specifier) &&
        (imp.kind === 'namespace' || imp.imported === 'createRequire' || imp.imported === 'default')
      );
    };

    const lookup = (n, name) => {
      if (aliases.has(name)) return aliases.get(name)();
      if (shadowed(n, name)) return undefined;
      return binding(mod, name, chain);
    };

    const importTarget = (imp) => {
      const specifier = literalSpecifier(imp.source);
      if (specifier === null) {
        fail(mod.rel, 'loads a module through import() of a computed name', chain);
        return null;
      }
      return resolveSpecifier(mod, specifier, chain);
    };

    // import('x') as `const { a, b: c } = await import('x')`, `const m = await import('x')`
    // or `(await import('x')).a`; any other form fails closed.
    const dynamicImport = (imp) => {
      const t = importTarget(imp);
      if (!t || t.external || t.failed) return;
      const parent = parents.get(imp);
      const above = parent?.type === 'AwaitExpression' ? parents.get(parent) : null;
      if (above?.type === 'MemberExpression' && above.object === parent) return;
      const decl = above?.type === 'VariableDeclarator' && above.init === parent ? above : null;
      if (decl?.id.type === 'Identifier') {
        aliases.set(decl.id.name, () => ({ mod: t.mod, namespace: true }));
        return;
      }
      if (decl?.id.type === 'ObjectPattern') {
        for (const p of decl.id.properties) {
          const local =
            p.type === 'Property'
              ? p.value.type === 'AssignmentPattern'
                ? p.value.left
                : p.value
              : null;
          const imported = p.type === 'Property' ? keyName(p.key, p.computed) : null;
          if (local?.type !== 'Identifier' || !imported) {
            fail(
              mod.rel,
              `destructures import('${t.mod.rel}') in a form the walk cannot read`,
              chain
            );
            continue;
          }
          const value = () =>
            resolveExport(t.mod, imported, chain) ?? notExported(t.mod, imported, chain);
          aliases.set(local.name, value);
          // A destructured name is reached whether or not it is called.
          reach(value(), `${chain} -> ${imported}`, { callable: imported });
        }
        return;
      }
      fail(
        mod.rel,
        `uses import('${t.mod.rel}') in a form the walk cannot read (write \`const { name } = await import('...')\` or \`const mod = await import('...')\`)`,
        chain
      );
    };

    // Follow `ref` through the member accesses parts[i..]; computed ones walk the whole value.
    const followChain = (ref, parts, i, label) => {
      let current = ref;
      let path = label;
      for (let k = i; k < parts.length; k += 1) {
        const p = parts[k];
        if (p.computed) {
          walk(p.property, p);
          reach(current, `${chain} -> ${path}[...]`, {});
          return;
        }
        const prop = keyName(p.property, false);
        path = `${path}.${prop}`;
        current = member(current, prop, `${chain} -> ${path}`, mod.rel);
        if (!current || current.external || current.failed || current.covered) return;
        const value = deref(current, chain);
        if (value?.node && isFunction(value.node)) {
          reach(value, `${chain} -> ${prop}`, { callable: prop });
          return;
        }
      }
      reach(current, `${chain} -> ${path}`, {});
    };

    // `a.b.c` on a module binding, `this.m` / `this.field.m`, or `(await import('x')).m`.
    // Returns true when the chain was handled (its object is not walked again).
    const memberChain = (n) => {
      const parts = [];
      let obj = n;
      while (obj.type === 'MemberExpression') {
        parts.unshift(obj);
        obj = obj.object;
      }
      for (const p of parts) if (p.computed) walk(p.property, p);
      if (obj.type === 'Identifier') {
        if (loadsByName(obj)) {
          fail(mod.rel, `loads modules through ${obj.name}, which the walk cannot follow`, chain);
          return true;
        }
        const ref = lookup(obj, obj.name);
        if (ref === undefined || ref === null) return false;
        if (ref.database) noteDatabase(obj, obj.name);
        followChain(ref, parts, 0, obj.name);
        return true;
      }
      if (obj.type === 'ThisExpression') {
        if (parts[0].computed) return true;
        const prop = keyName(parts[0].property, false);
        // Every method `prop` of a class or an object literal of the file.
        const methods = methodsNamed(mod, prop);
        for (const m of methods) {
          reach({ mod, node: m, name: null }, `${chain} -> ${prop}`, { callable: prop });
        }
        if (methods.length > 0) return true;
        const values = fieldValues(mod, prop);
        const called =
          parts.length === 1 &&
          parents.get(n)?.type === 'CallExpression' &&
          parents.get(n).callee === n;
        // A method an EventEmitter subclass inherits: `this.emit` runs the
        // listeners; the others (`this.on(...)`, ...) have their arguments walked.
        if (
          values.length === 0 &&
          emitterMethods.has(prop) &&
          emitterClasses(mod, chain).length > 0
        ) {
          if (prop === 'emit') followThisListeners(mod, chain);
          return true;
        }
        if (values.length === 0 && (parts.length > 1 || called)) {
          fail(mod.rel, `this.${prop} is no method and never assigned in the file`, chain);
        }
        for (const value of values) {
          followChain({ mod, node: value, name: `this.${prop}` }, parts, 1, `this.${prop}`);
        }
        return true;
      }
      if (obj.type === 'AwaitExpression' && obj.argument.type === 'ImportExpression') {
        const t = importTarget(obj.argument);
        if (t?.mod) followChain({ mod: t.mod, namespace: true }, parts, 0, 'import()');
        return true;
      }
      return false;
    };

    const noteDatabase = (n, name) =>
      dbOps.get(key).push(`${mod.rel}:${n.loc.start.line} ${name} (database client)`);

    function walk(n, parent) {
      // Every import() was read by the pre-scan below.
      if (n.type === 'ImportExpression') return;
      if (n.type === 'Identifier' && isReference(n, parent) && loadsByName(n)) {
        fail(mod.rel, `loads modules through ${n.name}, which the walk cannot follow`, chain);
      }
      const op = databaseOperation(n);
      if (op) dbOps.get(key).push(`${mod.rel}:${n.loc.start.line} ${op}`);
      if (n.type === 'MemberExpression' && memberChain(n)) return;
      if (n.type === 'Identifier' && isReference(n, parent)) {
        const ref = lookup(n, n.name);
        if (ref?.database) noteDatabase(n, n.name);
        if (ref !== undefined && ref !== null) {
          const imp = aliases.has(n.name) ? null : mod.imports.get(n.name);
          const callable =
            imp?.kind === 'named' && imp.imported !== 'default' ? imp.imported : undefined;
          reach(ref, `${chain} -> ${n.name}`, { callable });
        }
      }
      for (const c of children(n)) walk(c, n);
    }

    // import() bindings first, so a reference to one resolves wherever it sits.
    const preScan = (n) => {
      if (n.type === 'ImportExpression') {
        dynamicImport(n);
        return;
      }
      for (const c of children(n)) preScan(c);
    };
    preScan(node);
    walk(node, null);
    stack.pop();
  }

  /** A database operation `key` runs or reaches (`file:line operation`), or null. */
  let reaching = null;
  function databaseReach(key) {
    if (!reaching) {
      reaching = new Map();
      const callers = new Map();
      for (const [from, tos] of edges) {
        for (const to of tos) {
          if (!callers.has(to)) callers.set(to, []);
          callers.get(to).push(from);
        }
      }
      const queue = [];
      for (const [k, ops] of dbOps) {
        if (ops.length > 0) {
          reaching.set(k, ops[0]);
          queue.push(k);
        }
      }
      while (queue.length > 0) {
        const k = queue.shift();
        for (const caller of callers.get(k) ?? []) {
          if (!reaching.has(caller)) {
            reaching.set(caller, reaching.get(k));
            queue.push(caller);
          }
        }
      }
    }
    return reaching.get(key) ?? null;
  }

  return {
    databaseReach,
    /** The repository path of the module a walked function is defined in. */
    moduleOf: (key) => moduleOfKey.get(key),
    visitBinding(fileAbs, name, chain) {
      const mod = moduleAt(fileAbs, chain);
      if (!mod) return true;
      const r = deref(binding(mod, name, chain), chain);
      if (!r?.node || !isFunction(r.node)) return Boolean(r?.failed);
      visit(r.mod, r.node, chain);
      return true;
    },
    /** Walk method `method` of class `className` in `fileAbs`; false when there is none. */
    visitClassMethod(fileAbs, className, method, chain) {
      const mod = moduleAt(fileAbs, chain);
      if (!mod) return true;
      const cls = mod.classes.find((c) => c.id?.name === className);
      const m = cls?.body.body.find(
        (x) => keyName(x.key, x.computed) === method && isFunction(x.value)
      );
      if (!m) return false;
      visit(mod, m.value, chain);
      return true;
    },
    /**
     * Parse `fileAbs` and walk every node `select(node, mod)` picks (not
     * descending into a picked node), as the root of its own walk. Returns
     * { mod, picked: [{ node, key }] }, or null when the file cannot be read
     * (reported through `unreadable`).
     */
    visitNodes(fileAbs, select, chain) {
      const mod = moduleAt(fileAbs, chain);
      if (!mod) return null;
      const picked = [];
      const scan = (n) => {
        if (select(n, mod)) {
          visit(mod, n, `${chain}:${n.loc.start.line}`);
          picked.push({ node: n, key: nodeKey(mod, n) });
          return;
        }
        for (const c of children(n)) scan(c);
      };
      scan(mod.ast);
      return { mod, picked };
    },
    /**
     * Every walked function and value `key` reaches, itself included: a Map
     * of each to the one it was first reached from (null for `key`).
     */
    reachable(key) {
      const seen = new Map([[key, null]]);
      const queue = [key];
      while (queue.length > 0) {
        const from = queue.shift();
        for (const next of edges.get(from) ?? []) {
          if (!seen.has(next)) {
            seen.set(next, from);
            queue.push(next);
          }
        }
      }
      return seen;
    },
  };
}

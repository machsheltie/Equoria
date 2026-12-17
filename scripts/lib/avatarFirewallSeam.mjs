// R6 seam call-shape rules (Equoria-e31ko.1, design draft X-02, rounds 6 to 8). A grant
// seam refusal must abort the whole grant and no code may observe it and carry on. Applies
// to every file on the reviewed seam list (each channel's bead adds its file under Codex
// review). Syntax checks on the espree tree.
//
//   Inside: every reference is the exact statement `await grantAttireEntryTx(tx, { ... });`
//     inside the callback passed to `prisma.$transaction` or `runRetryableTransaction`, with
//     only blocks, `if` and `for ... of` between; no try, no nested function, no Promise.all.
//   After: once a seam statement can have run, the callback may only call `tx.<model>.<op>`,
//     tagged `tx.$executeRaw` or `tx.$queryRaw`, an approved `*Tx` function, or another seam;
//     no other call, `new`, `delete`, function, class, member write, return with a value.
//   Around: the transaction call is awaited directly; a surrounding `try` has no `finally`
//     and its catch is the HTTP shape or the structurally terminal log shape; the same
//     holds up the same-file callers, and every chain function ends with the bare await.
//   Not followed: callers in other files.
//
//   What counts as Prisma (round 1211b addendum H2): a transaction call is `<client>.$transaction`
//   where `<client>` is the default import of the repo file packages/database/prismaClient.mjs
//   (the specifier is resolved against the importing file, so a local shim does not count; or
//   the bare free identifier `prisma`, which a real module could not run without importing
//   it), the `tx` of an enclosing real transaction callback that is never reassigned or
//   shadowed inside it, or `runRetryableTransaction(<client>, fn)` imported from the repo
//   file backend/utils/retryableTransaction.mjs. A name declared more than once in the file, or
//   bound to anything else, is not the client: a local object whose `$transaction` just calls
//   its callback would let a refusal skip the rollback.
//   What counts as the seam (H3): the name, every `import { grantAttireEntryTx as x }` alias,
//   and `ns.grantAttireEntryTx` on a relative namespace import all go through the exact-shape
//   rule. A re-export, a computed key, a destructure, or a namespace used as a value fails closed.

import {
  parseModule,
  isFunctionNode,
  ancestors,
  propertyName,
  constBindings,
  foldString,
  lineOfNode,
} from './avatarFirewallAst.mjs';
import { createClientResolver } from './avatarFirewallClient.mjs';

export const seamName = 'grantAttireEntryTx';

/**
 * Reviewed seam files (root-relative). Each channel's bead adds its file, and Codex reviews it.
 *   - Bridleway Clothiers purchase (Equoria-e31ko.4, avatar draft X-04).
 */
export const reviewedSeamFiles = Object.freeze([
  'backend/modules/economy/clothiers/controllers/clothiersPurchase.mjs',
]);

/** Reviewed post-seam `*Tx` helpers. Empty today. */
export const reviewedPostSeamFunctions = Object.freeze([]);

const loopTypes = new Set(['ForOfStatement', 'ForStatement', 'WhileStatement']);
const routeVerbs = new Set(['get', 'post', 'put', 'patch', 'delete']);

export function checkSeamCallShape({
  source,
  relPath,
  postSeamFunctions = reviewedPostSeamFunctions,
}) {
  const violations = [];
  const fail = (node, text) =>
    violations.push(`R6 ${relPath}:${node ? lineOfNode(node) : 1} ${text}`);
  const parsed = parseModule(source);
  if (!parsed) {
    fail(null, 'a seam file must parse for the call-shape check');
    return violations;
  }
  const { ast, parents, nodes } = parsed;
  const bindings = constBindings(nodes);
  const { retryLocal, isTransactionCall, rebindsInside } = createClientResolver({
    ast,
    nodes,
    parents,
    bindings,
    relPath,
  });
  const importedNames = new Set();
  const aliasNames = new Set([seamName]); // every local name the seam can be called by
  const namespaceNames = new Set(); // `import * as x from './...'`
  for (const n of ast.body) {
    if (n.type !== 'ImportDeclaration') {
      continue;
    }
    const from = String(n.source.value);
    for (const s of n.specifiers) {
      importedNames.add(s.local.name);
      if (s.type === 'ImportSpecifier') {
        const imported = s.imported.type === 'Identifier' ? s.imported.name : s.imported.value;
        if (imported === seamName) {
          aliasNames.add(s.local.name);
        }
      }
      if (s.type === 'ImportNamespaceSpecifier' && from.startsWith('.')) {
        namespaceNames.add(s.local.name);
      }
    }
  }
  const functionNames = new Set();
  for (const n of nodes) {
    if (n.type === 'FunctionDeclaration' && n.id) {
      functionNames.add(n.id.name);
    }
    if (
      n.type === 'VariableDeclarator' &&
      n.id.type === 'Identifier' &&
      n.init &&
      isFunctionNode(n.init)
    ) {
      functionNames.add(n.id.name);
    }
  }
  const isName = (n, name) => n?.type === 'Identifier' && n.name === name;
  const memberOf = (n, objName, prop) =>
    n?.type === 'MemberExpression' &&
    isName(n.object, objName) &&
    propertyName(n, parents, bindings) === prop;
  // Every reference to the seam, by name, alias or namespace member.
  const forcedFailures = new Map(); // node -> message
  const isNamespaceMember = (n) =>
    n.type === 'MemberExpression' &&
    n.object.type === 'Identifier' &&
    namespaceNames.has(n.object.name);
  const refs = [];
  for (const n of nodes) {
    const p = parents.get(n);
    if (n.type === 'Identifier') {
      if (namespaceNames.has(n.name)) {
        const isMemberObject = p.type === 'MemberExpression' && p.object === n;
        if (!isMemberObject && p.type !== 'ImportNamespaceSpecifier') {
          forcedFailures.set(
            n,
            `the namespace "${n.name}" may only be used as \`${n.name}.${seamName}(...)\`; used as a value it could hide the seam`
          );
        }
      }
      if (!aliasNames.has(n.name) || p.type === 'ImportSpecifier') {
        continue;
      }
      const inKeyPosition =
        (p.type === 'MemberExpression' && p.property === n && !p.computed) ||
        (p.type === 'Property' && p.key === n && !p.computed && !p.shorthand);
      if (n.name !== seamName && inKeyPosition) {
        continue; // a property that merely shares an alias's name
      }
      if (
        p.type === 'MemberExpression' &&
        p.property === n &&
        !p.computed &&
        isNamespaceMember(p)
      ) {
        continue; // counted once, as the member
      }
      refs.push(n);
    } else if (n.type === 'MemberExpression') {
      const key = propertyName(n, parents, bindings);
      if (isNamespaceMember(n)) {
        if (key === seamName) {
          refs.push(n);
        } else if (key === undefined) {
          forcedFailures.set(
            n,
            `a namespace member that cannot be read statically could be ${seamName}`
          );
        }
      } else if (n.computed && key === seamName) {
        forcedFailures.set(n, `${seamName} may not be reached through a computed key`);
      }
    } else if (n.type === 'Property' && n.computed && p.type === 'ObjectPattern') {
      if (foldString(n.key, parents, bindings) === seamName) {
        forcedFailures.set(n, `${seamName} may not be destructured through a computed key`);
      }
    } else if (n.type === 'ExportAllDeclaration') {
      forcedFailures.set(n, '`export *` in a seam file could re-export the seam; name each export');
    }
  }
  for (const [node, text] of forcedFailures) {
    fail(node, text);
  }
  const seamRefs = new Set(refs);

  const callbacks = new Map(); // callback node -> { txName, seamStatements: [] }
  for (const ref of refs) {
    const call = parents.get(ref);
    const aw = parents.get(call);
    const stmt = parents.get(aw);
    const exact =
      call?.type === 'CallExpression' &&
      call.callee === ref &&
      aw?.type === 'AwaitExpression' &&
      stmt?.type === 'ExpressionStatement' &&
      call.arguments.length === 2 &&
      call.arguments[0].type === 'Identifier' &&
      call.arguments[1].type === 'ObjectExpression';
    if (!exact) {
      fail(
        ref,
        `${seamName} may only appear as the exact statement \`await ${seamName}(tx, { ... });\``
      );
      continue;
    }
    let child = stmt;
    let callback = null;
    for (let n = parents.get(stmt); n; child = n, n = parents.get(n)) {
      if (n.type === 'BlockStatement' || n.type === 'IfStatement') {
        continue;
      }
      if (n.type === 'ForOfStatement' && n.body === child) {
        continue;
      }
      if (isFunctionNode(n)) {
        const holder = parents.get(n);
        if (
          holder?.type === 'CallExpression' &&
          holder.arguments.includes(n) &&
          isTransactionCall(holder)
        ) {
          callback = n;
        } else {
          fail(
            stmt,
            `${seamName} sits in a nested function, or in a transaction call that is not prisma.$transaction on the imported client; it must be directly in the transaction callback`
          );
        }
        break;
      }
      fail(
        stmt,
        n.type === 'TryStatement'
          ? `${seamName} may not sit in a try block; a refusal must abort the transaction`
          : `${seamName} sits under a ${n.type}; only blocks, if and for-of may stand between it and the transaction callback`
      );
      break;
    }
    if (!callback) {
      continue;
    }
    if (!isName(callback.params[0], call.arguments[0].name)) {
      fail(stmt, `${seamName} must receive the callback's own transaction parameter`);
    }
    const entry = callbacks.get(callback) ?? {
      txName: callback.params[0]?.name,
      seamStatements: [],
    };
    entry.seamStatements.push(stmt);
    callbacks.set(callback, entry);
  }

  // After the seam: only what a refusal provably rolls back.
  for (const [callback, { txName, seamStatements }] of callbacks) {
    const first = seamStatements.reduce((a, b) => (a.range[0] <= b.range[0] ? a : b));
    if (rebindsInside(callback, txName)) {
      fail(
        first,
        `the transaction parameter \`${txName}\` is reassigned or shadowed inside the callback; it must stay the callback's own client`
      );
    }
    const loops = ancestors(first, parents).filter(
      (a) =>
        a.type === 'ForOfStatement' &&
        a.range[0] >= callback.range[0] &&
        first.range[0] >= a.body.range[0]
    );
    const inRegion = (n) =>
      n.range[0] >= first.range[0] ||
      loops.some((l) => l.body.range[0] <= n.range[0] && n.range[1] <= l.body.range[1]);
    const region = nodes.filter(
      (n) =>
        n.range[0] >= callback.body.range[0] && n.range[1] <= callback.body.range[1] && inRegion(n)
    );
    const declaredAfter = new Set(
      region
        .filter((n) => n.type === 'VariableDeclarator' && n.id.type === 'Identifier')
        .map((n) => n.id.name)
    );
    const isTxOp = (callee) =>
      callee.type === 'MemberExpression' &&
      callee.object.type === 'MemberExpression' &&
      isName(callee.object.object, txName);
    const insideCallArguments = (node) => {
      for (let c = node, a = parents.get(c); a && a !== callback.body; c = a, a = parents.get(a)) {
        if (a.type === 'CallExpression' && a.arguments.includes(c)) {
          return true;
        }
      }
      return false;
    };
    const allowedCall = (call) => {
      if (call.optional) {
        return false;
      }
      if (seamRefs.has(call.callee)) {
        return true;
      }
      if (isTxOp(call.callee)) {
        return true;
      }
      return (
        call.callee.type === 'Identifier' &&
        call.callee.name.endsWith('Tx') &&
        isName(call.arguments[0], txName) &&
        postSeamFunctions.some((f) => f.name === call.callee.name)
      );
    };
    for (const n of region) {
      const p = parents.get(n);
      if (n.type === 'CallExpression') {
        if (!allowedCall(n)) {
          fail(
            n,
            'a call after a grant seam can run only on success; only tx operations, approved Tx helpers and other seams may follow'
          );
        } else if (insideCallArguments(n)) {
          fail(n, "a call after a grant seam may not sit inside another call's arguments");
        }
      } else if (n.type === 'NewExpression' || n.type === 'ImportExpression') {
        fail(n, '`new` and import() are not allowed after a grant seam');
      } else if (n.type === 'TaggedTemplateExpression') {
        if (!(memberOf(n.tag, txName, '$executeRaw') || memberOf(n.tag, txName, '$queryRaw'))) {
          fail(n, 'a tagged template after a grant seam must be tx.$executeRaw or tx.$queryRaw');
        }
      } else if (n.type === 'UnaryExpression' && n.operator === 'delete') {
        fail(n, '`delete` is not allowed after a grant seam');
      } else if (n.type === 'AwaitExpression') {
        if (!['CallExpression', 'TaggedTemplateExpression'].includes(n.argument.type)) {
          fail(n, 'only an allowed call may be awaited after a grant seam');
        }
      } else if (n.type === 'AssignmentExpression' || n.type === 'UpdateExpression') {
        const target = n.type === 'AssignmentExpression' ? n.left : n.argument;
        if (!(target.type === 'Identifier' && declaredAfter.has(target.name))) {
          fail(n, 'an assignment after a grant seam may only change a binding declared after it');
        }
      } else if (
        isFunctionNode(n) ||
        n.type === 'ClassExpression' ||
        n.type === 'ClassDeclaration' ||
        n.type === 'MethodDefinition'
      ) {
        fail(n, 'no function, class or method may be created after a grant seam');
      } else if (n.type === 'Property' && (n.kind !== 'init' || n.method)) {
        fail(n, 'no getter, setter or method may be built after a grant seam');
      } else if (n.type === 'ReturnStatement' && n.argument) {
        fail(n, 'a return with a value is not allowed after a grant seam');
      } else if (
        n.type === 'Identifier' &&
        functionNames.has(n.name) &&
        !(p.type === 'CallExpression' && p.callee === n) &&
        !(p.type === 'Property' && p.key === n && !p.computed) &&
        !(p.type === 'MemberExpression' && p.property === n && !p.computed)
      ) {
        fail(
          n,
          `"${n.name}" is bound to a function and may not be used as a value after a grant seam`
        );
      }
    }
  }

  // Around: the transaction call that holds a seam.
  const isLastIn = (stmt, container) => {
    let node = stmt;
    while (node !== container) {
      const p = parents.get(node);
      if (p.type === 'BlockStatement' ? p.body.at(-1) !== node : p.type !== 'IfStatement') {
        return false;
      }
      node = p;
    }
    return true;
  };
  const endsWithBareAwait = ({ fn, aw }) => {
    const stmt = parents.get(aw);
    if (stmt?.type === 'ExpressionStatement') {
      return isLastIn(stmt, fn.body);
    }
    return fn.body.type !== 'BlockStatement' && fn.body === aw;
  };
  const httpShape = (handler) => {
    const param = handler.param;
    if (param?.type !== 'Identifier') {
      return false;
    }
    const body = handler.body.body;
    const last = body.at(-1);
    const rethrows =
      (last?.type === 'ThrowStatement' && isName(last.argument, param.name)) ||
      (last?.type === 'ReturnStatement' &&
        last.argument?.type === 'CallExpression' &&
        isName(last.argument.callee, 'next') &&
        last.argument.arguments.length === 1 &&
        isName(last.argument.arguments[0], param.name));
    if (!rethrows) {
      return false;
    }
    return body.slice(0, -1).every((s) => {
      if (s.type !== 'IfStatement') {
        return false;
      }
      const t = s.test;
      const ret = s.consequent.type === 'BlockStatement' ? s.consequent.body : [s.consequent];
      const send = ret.length === 1 && ret[0].type === 'ReturnStatement' ? ret[0].argument : null;
      return (
        !s.alternate &&
        t.type === 'BinaryExpression' &&
        t.operator === 'instanceof' &&
        isName(t.left, param.name) &&
        t.right.type === 'Identifier' &&
        t.right.name !== 'Error' &&
        importedNames.has(t.right.name) &&
        send?.type === 'CallExpression' &&
        send.callee.type === 'MemberExpression' &&
        propertyName(send.callee, parents, bindings) === 'json' &&
        send.arguments.length === 1 &&
        send.arguments[0].type === 'ObjectExpression' &&
        send.callee.object.type === 'CallExpression' &&
        memberOf(send.callee.object.callee, 'res', 'status') &&
        send.callee.object.arguments[0]?.type === 'Literal' &&
        typeof send.callee.object.arguments[0].value === 'number'
      );
    });
  };
  const terminalLogShape = (tryStmt, aw, chain) => {
    // (a) last statement of the innermost loop body, so nothing runs after it on either path.
    let node = tryStmt;
    let inLoop = false;
    for (let p = parents.get(node); p; node = p, p = parents.get(p)) {
      if (loopTypes.has(p.type) && p.body === node) {
        inLoop = true;
        break;
      }
      if (p.type === 'BlockStatement' && p.body.at(-1) !== node) {
        return false;
      }
      if (!['BlockStatement', 'IfStatement'].includes(p.type)) {
        return false;
      }
    }
    // (b) the try block ends with the bare `await f(...);`.
    const lastInTry = tryStmt.block.body.at(-1);
    const bare = lastInTry?.type === 'ExpressionStatement' && lastInTry.expression === aw;
    // (c) the catch only logs and may continue; (d) no finally.
    const body = tryStmt.handler.body.body;
    const catchOk = body.every((s, i) => {
      const isLog =
        s.type === 'ExpressionStatement' &&
        s.expression.type === 'CallExpression' &&
        s.expression.callee.type === 'MemberExpression' &&
        isName(s.expression.callee.object, 'logger');
      return isLog || (s.type === 'ContinueStatement' && !s.label && i === body.length - 1);
    });
    // (e) every chain function ends with its bare await.
    return inLoop && bare && catchOk && !tryStmt.finalizer && chain.every(endsWithBareAwait);
  };
  const around = (aw, chain) => {
    let child = aw;
    for (let n = parents.get(aw); n && !isFunctionNode(n); child = n, n = parents.get(n)) {
      if (n.type === 'TryStatement' && n.block === child) {
        if (n.finalizer) {
          fail(n, 'a try around a grant seam transaction may not have a finally');
        } else if (n.handler && !httpShape(n.handler) && !terminalLogShape(n, aw, chain)) {
          fail(
            n,
            'a catch around a grant seam transaction must be the HTTP shape (instanceof then rethrow) or the structurally terminal log shape'
          );
        }
      }
    }
    const fn = ancestors(aw, parents).find(isFunctionNode);
    if (!fn) {
      return;
    }
    const holder = parents.get(fn);
    if (holder?.type === 'CallExpression' && holder.arguments.includes(fn)) {
      return; // an inline route handler or callback: the chain ends here
    }
    const name = fn.id?.name ?? (holder?.type === 'VariableDeclarator' ? holder.id.name : null);
    if (!name) {
      return;
    }
    const entry = { fn, aw };
    for (const id of nodes.filter(
      (x) => x.type === 'Identifier' && x.name === name && x !== fn.id && x !== holder?.id
    )) {
      const p = parents.get(id);
      if (p.type === 'CallExpression' && p.callee === id) {
        const callAw = parents.get(p);
        if (callAw?.type !== 'AwaitExpression') {
          fail(
            p,
            `"${name}" holds a grant seam transaction and must be awaited directly where it is called`
          );
        } else {
          around(callAw, [...chain, entry]);
        }
      } else if (
        p.type === 'CallExpression' &&
        p.callee.type === 'MemberExpression' &&
        isName(p.callee.object, 'router') &&
        routeVerbs.has(propertyName(p.callee, parents, bindings))
      ) {
        continue;
      } else if (!['ExportSpecifier', 'ImportSpecifier'].includes(p.type)) {
        fail(
          p,
          `"${name}" holds a grant seam transaction and may not be passed or stored as a value`
        );
      }
    }
  };
  for (const callback of callbacks.keys()) {
    const txCall = parents.get(callback);
    let aw = parents.get(txCall);
    if (aw?.type !== 'AwaitExpression') {
      const wrapper = ancestors(txCall, parents).find(
        (a) =>
          a.type === 'CallExpression' &&
          retryLocal('withRetryableTxMapping', a.callee) &&
          a.arguments.some(
            (arg) => arg.range[0] <= txCall.range[0] && txCall.range[1] <= arg.range[1]
          )
      );
      aw = wrapper ? parents.get(wrapper) : null;
    }
    if (aw?.type !== 'AwaitExpression') {
      fail(
        txCall,
        'a grant seam transaction must be awaited directly, with no .then, .catch, .finally or Promise combinator'
      );
      continue;
    }
    around(aw, []);
  }
  return violations;
}

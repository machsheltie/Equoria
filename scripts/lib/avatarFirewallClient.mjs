// Which identifiers are the real Prisma client or a real transaction (Equoria-e31ko.1, Codex
// round 1211b addendum H2 and M4). The R6 seam and structure rules must not accept a
// receiver by member name alone: `fake.$transaction(cb)` can call `cb` with the root client,
// and `relay.findMany({ select: { avatar: true } })` is a query fragment returned from a
// protected function. A receiver counts only when it is
//   - the default import of packages/database/prismaClient.mjs, declared exactly once in the
//     file (or the free identifier `prisma`, which would throw at run time unimported), or
//   - a parameter of an enclosing function that is the callback of a real transaction call,
//     or a parameter named `tx` (the convention of the `*Tx` helpers), never reassigned.

import { isFunctionNode, ancestors, propertyName } from './avatarFirewallAst.mjs';

const isName = (n, name) => n?.type === 'Identifier' && n.name === name;

/** Every name a binding pattern declares. */
function patternNames(pat, out = []) {
  if (!pat) {
    return out;
  }
  if (pat.type === 'Identifier') {
    out.push(pat.name);
  } else if (pat.type === 'ObjectPattern') {
    pat.properties.forEach((p) => patternNames(p.type === 'Property' ? p.value : p, out));
  } else if (pat.type === 'ArrayPattern') {
    pat.elements.forEach((e) => patternNames(e, out));
  } else if (pat.type === 'AssignmentPattern') {
    patternNames(pat.left, out);
  } else if (pat.type === 'RestElement') {
    patternNames(pat.argument, out);
  }
  return out;
}

export function createClientResolver({ ast, nodes, parents, bindings }) {
  const prismaImportNames = new Set();
  const retryImportNames = new Map(); // imported name -> local names, from retryableTransaction.mjs
  for (const n of ast.body) {
    if (n.type !== 'ImportDeclaration') {
      continue;
    }
    const from = String(n.source.value);
    for (const s of n.specifiers) {
      if (
        s.type === 'ImportDefaultSpecifier' &&
        /packages\/database\/prismaClient\.mjs$/.test(from)
      ) {
        prismaImportNames.add(s.local.name);
      }
      if (s.type === 'ImportSpecifier' && /(^|\/)retryableTransaction\.mjs$/.test(from)) {
        const imported = s.imported.type === 'Identifier' ? s.imported.name : s.imported.value;
        retryImportNames.set(imported, [...(retryImportNames.get(imported) ?? []), s.local.name]);
      }
    }
  }

  // How many times each name is declared anywhere in the file (any scope).
  const declCounts = new Map();
  const declare = (name) => declCounts.set(name, (declCounts.get(name) ?? 0) + 1);
  const declarePattern = (pat) => patternNames(pat).forEach(declare);
  for (const n of nodes) {
    if (
      n.type === 'ImportSpecifier' ||
      n.type === 'ImportDefaultSpecifier' ||
      n.type === 'ImportNamespaceSpecifier'
    ) {
      declare(n.local.name);
    } else if (n.type === 'VariableDeclarator') {
      declarePattern(n.id);
    } else if (isFunctionNode(n)) {
      declarePattern(n.id);
      n.params.forEach(declarePattern);
    } else if (n.type === 'ClassDeclaration' || n.type === 'ClassExpression') {
      declarePattern(n.id);
    } else if (n.type === 'CatchClause') {
      declarePattern(n.param);
    }
  }
  const declaredOnce = (name) => declCounts.get(name) === 1;

  const isRealClient = (n) =>
    n?.type === 'Identifier' &&
    ((prismaImportNames.has(n.name) && declaredOnce(n.name)) ||
      (n.name === 'prisma' && !declCounts.has('prisma')));

  const retryLocal = (imported, n) =>
    n?.type === 'Identifier' &&
    (retryImportNames.get(imported) ?? []).includes(n.name) &&
    declaredOnce(n.name);

  const isTransactionCall = (call) => {
    if (call?.type !== 'CallExpression') {
      return false;
    }
    if (retryLocal('runRetryableTransaction', call.callee)) {
      return isRealClient(call.arguments[0]);
    }
    if (
      call.callee.type !== 'MemberExpression' ||
      propertyName(call.callee, parents, bindings) !== '$transaction'
    ) {
      return false;
    }
    const receiver = call.callee.object;
    if (isRealClient(receiver)) {
      return true;
    }
    return enclosingRealTxParam(receiver, call) !== null;
  };

  /** The function whose first parameter `id` names, when that function is a real transaction callback. */
  const enclosingRealTxParam = (id, from) => {
    if (id?.type !== 'Identifier') {
      return null;
    }
    for (const a of ancestors(from, parents)) {
      if (!isFunctionNode(a) || !isName(a.params[0], id.name)) {
        continue;
      }
      const holder = parents.get(a);
      return holder?.type === 'CallExpression' &&
        holder.arguments.includes(a) &&
        isTransactionCall(holder)
        ? a
        : null;
    }
    return null;
  };

  /** Is `id` a transaction client: a real callback's parameter, or a `tx` parameter never reassigned? */
  const isRealTx = (id) => {
    if (id?.type !== 'Identifier') {
      return false;
    }
    if (enclosingRealTxParam(id, id)) {
      return true;
    }
    if (id.name !== 'tx') {
      return false;
    }
    const fn = ancestors(id, parents).find(
      (a) => isFunctionNode(a) && a.params.some((p) => isName(p, id.name))
    );
    if (!fn) {
      return false;
    }
    return !nodes.some(
      (n) =>
        n.range[0] >= fn.range[0] &&
        n.range[1] <= fn.range[1] &&
        ((n.type === 'VariableDeclarator' && patternNames(n.id).includes(id.name)) ||
          (n.type === 'AssignmentExpression' && isName(n.left, id.name)) ||
          (n.type === 'FunctionDeclaration' && isName(n.id, id.name)))
    );
  };

  return { isRealClient, retryLocal, isTransactionCall, isRealTx };
}

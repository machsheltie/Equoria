// Which identifiers are the real Prisma client or a real transaction (Equoria-e31ko.1, Codex
// round 1211b addendum H2 and M4). The R6 seam and structure rules must not accept a
// receiver by member name alone: `fake.$transaction(cb)` can call `cb` with the root client,
// and `relay.findMany({ select: { avatar: true } })` is a query fragment returned from a
// protected function. A receiver counts only when it is
//   - the default import of the repo file packages/database/prismaClient.mjs (the import
//     specifier is resolved against the importing file; a local shim that merely ends in the
//     same path words does not count), declared exactly once in the file (or the free
//     identifier `prisma`, which would throw at run time unimported), or
//   - a parameter of an enclosing function that is the callback of a real transaction call,
//     or a parameter named `tx` (the convention of the `*Tx` helpers), and that binding is
//     never assigned, updated, destructured into, declared again or shadowed anywhere in the
//     function, before or after the seam.
// The import resolution is syntactic: the repo has no alias or package mapping for these two
// files, so a bare or URL specifier never resolves to them. Paths are repo-root relative.

import path from 'node:path';

import { isFunctionNode, ancestors, propertyName } from './avatarFirewallAst.mjs';

const realPrismaClientFile = 'packages/database/prismaClient.mjs';
const realRetryableTransactionFile = 'backend/utils/retryableTransaction.mjs';

/** The repo-root-relative file an import specifier names, or null for a bare, URL or absolute one. */
function resolveImport(importerRel, specifier) {
  if (!/^\.\.?\//.test(specifier)) {
    return null;
  }
  const resolved = path.posix.normalize(
    path.posix.join(path.posix.dirname(importerRel), specifier)
  );
  return resolved.startsWith('../') ? null : resolved;
}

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

export function createClientResolver({ ast, nodes, parents, bindings, relPath = '' }) {
  const importerRel = String(relPath).replace(/\\/g, '/');
  const prismaImportNames = new Set();
  const retryImportNames = new Map(); // imported name -> local names, from retryableTransaction.mjs
  for (const n of ast.body) {
    if (n.type !== 'ImportDeclaration') {
      continue;
    }
    const resolved = resolveImport(importerRel, String(n.source.value));
    for (const s of n.specifiers) {
      if (s.type === 'ImportDefaultSpecifier' && resolved === realPrismaClientFile) {
        prismaImportNames.add(s.local.name);
      }
      if (s.type === 'ImportSpecifier' && resolved === realRetryableTransactionFile) {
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

  /** Is `name` assigned, updated, destructured into, declared or shadowed anywhere inside `fn`? */
  const rebindsInside = (fn, name) =>
    nodes.some((n) => {
      if (n === fn || n.range[0] < fn.range[0] || n.range[1] > fn.range[1]) {
        return false;
      }
      switch (n.type) {
        case 'AssignmentExpression':
          return patternNames(n.left).includes(name);
        case 'UpdateExpression':
          return isName(n.argument, name);
        case 'ForInStatement':
        case 'ForOfStatement':
          return n.left.type !== 'VariableDeclaration' && patternNames(n.left).includes(name);
        case 'VariableDeclarator':
          return patternNames(n.id).includes(name);
        case 'CatchClause':
          return patternNames(n.param).includes(name);
        case 'ClassDeclaration':
        case 'ClassExpression':
          return isName(n.id, name);
        default:
          return (
            isFunctionNode(n) &&
            (patternNames(n.id).includes(name) ||
              n.params.some((p) => patternNames(p).includes(name)))
          );
      }
    });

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
        isTransactionCall(holder) &&
        !rebindsInside(a, id.name)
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
    return !rebindsInside(fn, id.name);
  };

  return { isRealClient, retryLocal, isTransactionCall, isRealTx, rebindsInside };
}

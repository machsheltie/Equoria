// Shared syntax-tree helpers for the R6 structural and seam rules (Equoria-e31ko.1,
// design draft X-02). The parser is espree, already a root devDependency that
// check-staff-routes-guarded.mjs uses, so nothing is added.

import * as espree from 'espree';

/**
 * Parses a module and indexes every node's parent. Returns null when the file does not
 * parse (the caller fails closed).
 * @returns {{ ast: object, parents: Map<object, object|null>, nodes: object[], comments: object[] }|null}
 */
export function parseModule(source) {
  let ast;
  try {
    ast = espree.parse(source, {
      ecmaVersion: 'latest',
      sourceType: 'module',
      loc: true,
      range: true,
      comment: true,
    });
  } catch {
    return null;
  }
  const parents = new Map();
  const nodes = [];
  const walk = (node, parent) => {
    parents.set(node, parent);
    nodes.push(node);
    for (const key of espree.VisitorKeys[node.type] ?? []) {
      const child = node[key];
      if (Array.isArray(child)) {
        child.forEach((c) => c && walk(c, node));
      } else if (child && typeof child.type === 'string') {
        walk(child, node);
      }
    }
  };
  walk(ast, null);
  return { ast, parents, nodes, comments: ast.comments ?? [] };
}

export const isFunctionNode = (node) =>
  node.type === 'FunctionDeclaration' ||
  node.type === 'FunctionExpression' ||
  node.type === 'ArrowFunctionExpression';

/** Every `const` declarator in the file, by binding name. */
export function constBindings(nodes) {
  const byName = new Map();
  for (const node of nodes) {
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') {
      const list = byName.get(node.id.name) ?? [];
      list.push(node);
      byName.set(node.id.name, list);
    }
  }
  return byName;
}

/**
 * Folds a key expression made only of string literals, template literals without
 * expressions, `+` joins of those and `const` bindings initialised to them. Returns the
 * string, or undefined when the key cannot be known statically.
 */
export function foldString(node, parents, bindings, depth = 0) {
  if (!node || depth > 8) {
    return undefined;
  }
  if (node.type === 'Literal') {
    return typeof node.value === 'string' ? node.value : undefined;
  }
  if (node.type === 'TemplateLiteral') {
    return node.expressions.length === 0 ? node.quasis[0].value.cooked : undefined;
  }
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    const left = foldString(node.left, parents, bindings, depth + 1);
    const right = foldString(node.right, parents, bindings, depth + 1);
    return left === undefined || right === undefined ? undefined : left + right;
  }
  if (node.type === 'Identifier') {
    const list = bindings.get(node.name) ?? [];
    if (list.length !== 1) {
      return undefined;
    }
    const decl = parents.get(list[0]);
    return decl?.kind === 'const' && list[0].init
      ? foldString(list[0].init, parents, bindings, depth + 1)
      : undefined;
  }
  return undefined;
}

/** Name of the property a MemberExpression reads, folded; undefined when not knowable. */
export function propertyName(member, parents, bindings) {
  if (member.computed) {
    return foldString(member.property, parents, bindings);
  }
  return member.property.type === 'Identifier' ? member.property.name : undefined;
}

export function ancestors(node, parents) {
  const out = [];
  for (let n = parents.get(node); n; n = parents.get(n)) {
    out.push(n);
  }
  return out;
}

/** Nearest enclosing function node, or null. */
export function enclosingFunction(node, parents) {
  return ancestors(node, parents).find(isFunctionNode) ?? null;
}

export const lineOfNode = (node) => node.loc.start.line;

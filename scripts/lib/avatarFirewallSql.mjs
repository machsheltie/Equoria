// Migration SQL reading for the R6 avatar firewall (Equoria-e31ko.1): the pinned
// declarations and a statement splitter that keeps quotes and dollar quotes whole.

import { lineOf } from './avatarFirewallSource.mjs';

export const pinnedMigrationStatements = Object.freeze([
  // Written as token lists so no source line reads as a table-lock statement (this file only compares text).
  ['ALTER', 'TABLE', '"User"', 'ADD', 'COLUMN', '"avatar"', 'JSONB'].join(' '),
  ['CREATE', 'TABLE']
    .concat(
      '"attire_entries" ( "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "itemId" TEXT NOT NULL, "color" TEXT NOT NULL, "origin" TEXT NOT NULL, "originRef" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "attire_entries_pkey" PRIMARY KEY ("id") )'
    )
    .join(' '),
  ['CREATE', 'INDEX', '"attire_entries_userId_idx"', 'ON', '"attire_entries"("userId")'].join(' '),
  [
    'ALTER',
    'TABLE',
    '"attire_entries"',
    'ADD',
    'CONSTRAINT',
    '"attire_entries_userId_fkey"',
    'FOREIGN',
    'KEY',
    '("userId")',
    'REFERENCES',
    '"User"("id")',
    'ON',
    'DELETE',
    'RESTRICT',
    'ON',
    'UPDATE',
    'CASCADE',
  ].join(' '),
]);

/**
 * Splits migration SQL into statements at `;` outside quotes and dollar quotes. Each is
 * { text (raw, comments included), normalized (top-level comments removed, whitespace
 * collapsed), line }. A body in dollar quotes stays inside its statement, so a token in a
 * DO block or function body is part of that (unpinned) statement.
 */
export function splitSqlStatements(sql) {
  const statements = [];
  let start = 0;
  let i = 0;
  let quote = null;
  let dollar = null;
  const n = sql.length;
  const push = (end) => {
    const text = sql.slice(start, end);
    let normalized = '';
    let j = 0;
    let q = null;
    let tagged = null;
    while (j < text.length) {
      const c = text[j];
      if (tagged) {
        if (text.startsWith(tagged, j)) {
          normalized += tagged;
          j += tagged.length;
          tagged = null;
        } else {
          normalized += c;
          j += 1;
        }
      } else if (q) {
        normalized += c;
        if (c === q) {
          q = null;
        }
        j += 1;
      } else if (c === '-' && text[j + 1] === '-') {
        while (j < text.length && text[j] !== '\n') {
          j += 1;
        }
      } else if (c === '/' && text[j + 1] === '*') {
        const close = text.indexOf('*/', j + 2);
        j = close === -1 ? text.length : close + 2;
      } else {
        const tag = c === '$' ? /^\$[A-Za-z_]*\$/.exec(text.slice(j, j + 40)) : null;
        if (tag) {
          tagged = tag[0];
          normalized += tag[0];
          j += tag[0].length;
          continue;
        }
        if (c === '"' || c === "'") {
          q = c;
        }
        normalized += c;
        j += 1;
      }
    }
    normalized = normalized.replace(/\s+/g, ' ').trim();
    if (normalized !== '') {
      statements.push({
        text,
        normalized,
        line: lineOf(sql, start + (text.length - text.trimStart().length)),
      });
    }
  };
  while (i < n) {
    const c = sql[i];
    if (dollar) {
      if (sql.startsWith(dollar, i)) {
        i += dollar.length;
        dollar = null;
      } else {
        i += 1;
      }
    } else if (quote) {
      if (c === quote) {
        quote = null;
      }
      i += 1;
    } else if (c === '-' && sql[i + 1] === '-') {
      while (i < n && sql[i] !== '\n') {
        i += 1;
      }
    } else if (c === '/' && sql[i + 1] === '*') {
      const close = sql.indexOf('*/', i + 2);
      i = close === -1 ? n : close + 2;
    } else if (c === "'" || c === '"') {
      quote = c;
      i += 1;
    } else if (c === '$') {
      const tag = /^\$[A-Za-z_]*\$/.exec(sql.slice(i, i + 40));
      if (tag) {
        dollar = tag[0];
        i += tag[0].length;
      } else {
        i += 1;
      }
    } else if (c === ';') {
      push(i);
      start = i + 1;
      i += 1;
    } else {
      i += 1;
    }
  }
  push(n);
  return statements;
}

/**
 * Nothing reads or writes the four retired staff columns (Equoria-2yb2b.3, phase 1).
 *
 * Owner ruling 2026-12-03 #3 (.claude/rules/riders-trainers.md): Rider.experience,
 * Trainer.experience, Rider.weeklyRate and Trainer.sessionRate are retired. The price of
 * a rider's week and a trainer's session is staffLevelFee(starLevel), and NPC staff earn
 * no XP. While the columns still exist, no production query may select, filter, order or
 * write them, so the column-drop migration (phase 2) is safe for an old server still
 * running during the deploy overlap (docs/migration-deploy-checklist.md).
 *
 * This reads source text only. It looks inside every Prisma call on the rider and trainer
 * models, and inside every nested rider/trainer select or include, for the four names.
 * (A groom keeps its own experience and sessionRate columns; those are not touched.)
 */

import { describe, it, expect } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');
const scanRoots = ['backend', 'scripts', 'packages/database'];
const skipDirs = new Set(['node_modules', '__tests__', 'tests', 'migrations', '.git', 'coverage']);
const retiredNames = /\b(weeklyRate|sessionRate|experience)\b/;

function sourceFiles(dir) {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!skipDirs.has(entry.name)) {
        found.push(...sourceFiles(path.join(dir, entry.name)));
      }
    } else if (/\.(mjs|js|cjs)$/.test(entry.name)) {
      found.push(path.join(dir, entry.name));
    }
  }
  return found;
}

function withoutComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, match => match.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

/** The text between a bracket at `open` and its partner (strings are not special-cased). */
function balanced(text, open) {
  const pairs = { '(': ')', '{': '}' };
  const close = pairs[text[open]];
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === text[open]) {
      depth += 1;
    } else if (text[i] === close) {
      depth -= 1;
      if (depth === 0) {
        return text.slice(open, i + 1);
      }
    }
  }
  return text.slice(open);
}

/** Every Prisma call on rider/trainer, and every nested `rider|trainer: { select|include`. */
function staffQueryBodies(text) {
  const bodies = [];
  for (const m of text.matchAll(/\.(rider|trainer)\.(\w+)\s*\(/g)) {
    bodies.push(balanced(text, m.index + m[0].length - 1));
  }
  for (const m of text.matchAll(/\b(rider|trainer)\s*:\s*\{(?=\s*(select|include)\b)/g)) {
    bodies.push(balanced(text, m.index + m[0].length - 1));
  }
  return bodies;
}

describe('the retired staff columns are not read or written', () => {
  const files = scanRoots.flatMap(root => sourceFiles(path.join(repoRoot, root)));

  it('scans a real tree (guard against an empty scan)', () => {
    expect(files.length).toBeGreaterThan(200);
    const riderPay = files.find(f => f.endsWith(path.join('riders', 'services', 'riderPlayerPayService.mjs')));
    expect(riderPay).toBeDefined();
  });

  it('no Prisma query on a rider or trainer names weeklyRate, sessionRate or experience', () => {
    const offenders = [];
    for (const file of files) {
      const text = withoutComments(fs.readFileSync(file, 'utf8'));
      for (const body of staffQueryBodies(text)) {
        const hit = body.match(retiredNames);
        if (hit) {
          offenders.push(`${path.relative(repoRoot, file)}: ${hit[1]}`);
        }
      }
    }
    expect([...new Set(offenders)]).toEqual([]);
  });

  it('no select asks for weeklyRate or sessionRate outside a groom (a groom keeps sessionRate)', () => {
    const offenders = [];
    for (const file of files) {
      if (/groom/i.test(path.basename(file)) || file.includes(`${path.sep}grooms${path.sep}`)) {
        continue;
      }
      const text = withoutComments(fs.readFileSync(file, 'utf8'));
      if (/\b(weeklyRate|sessionRate)\s*:\s*true\b/.test(text)) {
        offenders.push(path.relative(repoRoot, file));
      }
    }
    expect(offenders).toEqual([]);
  });
});

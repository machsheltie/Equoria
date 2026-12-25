// Equoria-rjoea: the PreToolUse reminder for output-flooding commands. It reminds; it never blocks.
import { describe, test, expect } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const hookPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../.claude/hooks/warn-noisy-command.mjs',
);
const { findNoisyCommands, buildReminder } = await import(pathToFileURL(hookPath).href);

function runHook(command, toolName = 'Bash') {
  const toolNameKey = 'tool_name';
  const toolInputKey = 'tool_input';
  return spawnSync(process.execPath, [hookPath], {
    input: JSON.stringify({ [toolNameKey]: toolName, [toolInputKey]: { command } }),
    encoding: 'utf8',
    timeout: 10000,
  });
}

describe('warn-noisy-command: warns on unbounded noisy commands', () => {
  test.each([
    'npx eslint .',
    'npm run lint',
    'npm test',
    'npm run test:backend:full',
    'npm run test:frontend',
    'npm run test:unit',
    'npx vitest run',
    'npx jest',
    'npx playwright test',
    'npm test -- -t foo',
    'npm run test:unit -- --testNamePattern foo',
    'npx prisma migrate dev',
    'npx prisma migrate deploy',
    'npm run build',
    'cat backend/logs/app.log',
    'Get-Content C:\\temp\\run.log',
    'git log',
    'cd backend && npm test',
    'python -I C:/Users/heirr/.claude/tools/memcap.py --gb 3 -- npm run test:backend:full',
  ])('warns: %s', command => {
    expect(findNoisyCommands(command).length).toBeGreaterThan(0);
  });
});

describe('warn-noisy-command: stays silent when output is bounded', () => {
  test.each([
    'npx eslint . --quiet',
    'npm run lint 2>&1 | tail -50',
    'npm run lint > out.log 2>&1',
    'npm test --silent',
    'npm test -- --silent',
    'npx vitest run --reporter=dot',
    'npx vitest run --reporter dot',
    'npm run test:backend:full > $TMPDIR/full.log 2>&1',
    'npm run test:backend:full 2>&1 | grep -E "FAIL|error"',
    'npx prisma migrate deploy | tail -5',
    'npm run build --loglevel=error',
    'npm run build *> out.txt',
    'tail -50 backend/logs/app.log',
    'Get-Content run.log -Tail 50',
    'cat run.log | grep error',
    'git log -5',
    'git log --oneline e9ba224ae..origin/master',
    'git log e9ba224ae...origin/master',
    'git log --oneline -n 20',
    'git log --max-count=10',
    'git log --oneline -20',
    'npm run test:unit -- --testPathPattern foo',
    'npm run test:unit -- --testPathPatterns foo',
    'npx jest --testPathPattern=foo',
    'npx jest --findRelatedTests src/a.mjs',
    'git log --oneline | head -20',
    'npm run test:backend:targeted -- backend/modules/horses/__tests__/a.test.mjs',
    'npx vitest run --maxWorkers=1 src/components/a.test.tsx',
    'npm run lint -- backend/app.mjs',
    'npx eslint backend/app.mjs',
    'git status --short',
    'ls -la',
    'bd show Equoria-rjoea',
    'git commit -m "mention npm test and eslint . in a message"',
    "git commit -m 'run npm run test:backend:full later'",
  ])('silent: %s', command => {
    expect(findNoisyCommands(command)).toEqual([]);
  });

  test('a here-string mentioning a noisy command is ignored', () => {
    expect(findNoisyCommands("git commit -m @'\nnpm test\n'@")).toEqual([]);
  });
});

describe('warn-noisy-command: hook output never blocks', () => {
  test('noisy command: exits 0 and adds context only, no permissionDecision', () => {
    const res = runHook('npm test');
    expect(res.status).toBe(0);
    const out = JSON.parse(res.stdout);
    expect(out.hookSpecificOutput.hookEventName).toBe('PreToolUse');
    expect(out.hookSpecificOutput.additionalContext).toMatch(/does not block/);
    expect(out.hookSpecificOutput.additionalContext).toMatch(/--silent|redirect/);
    expect(out.hookSpecificOutput).not.toHaveProperty('permissionDecision');
    expect(out).not.toHaveProperty('decision');
    expect(res.stdout).not.toMatch(/deny|block"/i);
  });

  test('PowerShell tool input works the same way', () => {
    expect(JSON.parse(runHook('npx eslint .', 'PowerShell').stdout).hookSpecificOutput.additionalContext).toBeTruthy();
  });

  test('quiet command: no output and exit 0', () => {
    const res = runHook('npm test --silent');
    expect(res.status).toBe(0);
    expect(res.stdout).toBe('');
  });

  test('unreadable input: visible non-blocking error (exit 1, never 2)', () => {
    const res = spawnSync(process.execPath, [hookPath], {
      input: 'not json',
      encoding: 'utf8',
      timeout: 10000,
    });
    expect(res.status).toBe(1);
    expect(res.stdout).toBe('');
  });

  test('buildReminder returns null for nothing noisy', () => {
    expect(buildReminder([])).toBeNull();
  });
});

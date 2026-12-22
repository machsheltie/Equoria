// Equoria-wqexf: the agent team has six slots through 2027-01-03 Eastern, then four (chat-1221-boost).
import { describe, test, expect } from '@jest/globals';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const hookPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.claude/hooks/team-fill-slots.mjs');
const { teamSlots } = await import(pathToFileURL(hookPath).href);

const BOOSTED = { max: 6, maxTesting: 4 };
const NORMAL = { max: 4, maxTesting: 4 };

describe('team-fill-slots: slot count by Eastern date', () => {
  test.each([
    ['the day before the last day', '2027-01-02T12:00:00-05:00', BOOSTED],
    ['the start of the last day', '2027-01-03T00:00:00-05:00', BOOSTED],
    ['the last minute of the last day (already 01-04 in UTC)', '2027-01-03T23:59:59-05:00', BOOSTED],
    ['midnight Eastern after the last day', '2027-01-04T00:00:00-05:00', NORMAL],
    ['the day after', '2027-01-04T12:00:00-05:00', NORMAL],
  ])('%s', (_label, instant, expected) => {
    expect(teamSlots(new Date(instant))).toEqual(expected);
  });
});

describe('team-fill-slots: hook input', () => {
  test('lets the session stop when the input is JSON null', () => {
    const output = execFileSync(process.execPath, [hookPath], { input: 'null', encoding: 'utf8' });
    expect(output).toBe('');
  });
});

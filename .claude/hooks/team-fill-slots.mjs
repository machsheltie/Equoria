#!/usr/bin/env node
// Stop hook (Stacey, 2026-12-11): while beads are ready, the orchestrator keeps
// every team slot (see teamSlots) working them. Owner questions never hold back a ready bead.
//
// Only the orchestrator session is held: its session id is in
// %TEMP%/equoria-team/orchestrator-session.txt (a new orchestrator session
// writes its own id there). Every other session stops normally.
//
// Slots in use = bead worktrees under Equoria-wt (dot-* worktrees are Dot's).
// Ready = `bd ready` minus epics, minus Dot art (label "dot"), minus beads
// listed with a reason in %TEMP%/equoria-team/team-skip.json
// ({"Equoria-x": "reason only Stacey can remove"}).
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

// Stacey 2026-12-21 (chat-1221-boost): six agents through 2027-01-03 Eastern
// (the two extra run no tests, builds or installs), then four again.
const BOOST_LAST_DAY = '2027-01-03';
const easternParts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// Built from parts: a locale's whole-date layout can change between ICU versions.
function easternDay(date) {
  const parts = Object.fromEntries(easternParts.formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function teamSlots(now = new Date()) {
  const boosted = easternDay(now) <= BOOST_LAST_DAY;
  return { max: boosted ? 6 : 4, maxTesting: 4 };
}

const teamDir = join(process.env.TEMP || tmpdir(), 'equoria-team');
const projectDir = process.env.CLAUDE_PROJECT_DIR || join(homedir(), 'Desktop', 'Equoria');
const wtRoot = join(projectDir, '..', 'Equoria-wt');

function allowStop() {
  process.exit(0);
}

async function main() {
  let input = {};
  try {
    input = JSON.parse(readFileSync(0, 'utf8') || '{}') ?? {};
  } catch {
    allowStop();
  }
  // Already continued once because of this hook: let the turn end.
  if (input.stop_hook_active) allowStop();

  const markerPath = join(teamDir, 'orchestrator-session.txt');
  if (!existsSync(markerPath)) allowStop();
  const orchestratorId = readFileSync(markerPath, 'utf8').trim();
  if (!orchestratorId || input.session_id !== orchestratorId) allowStop();

  // Stacey (2026-12-14): answers she submits on the Questions page get applied
  // without her having to say so. A submitted-but-unapplied note holds the stop.
  try {
    const qDir = join(homedir(), 'Desktop', 'Equoria-Vault', '02_Projects', 'Owner_Questions');
    const waiting = [];
    for (const dir of [qDir, join(qDir, 'Answered')]) {
      if (!existsSync(dir)) continue;
      for (const n of readdirSync(dir)) {
        if (!/^Q-DESK-\d+\.md$/.test(n)) continue;
        const text = readFileSync(join(dir, n), 'utf8');
        const fm = text.split(/^---\s*$/m)[1] || '';
        if (!/^submit:\s*true\s*$/m.test(fm) || /^status:\s*applied\s*$/m.test(fm)) continue;
        // A ticked submit with no answer anywhere (choice, myAnswer, or typed under "## Your answer") is not an answer yet.
        const typed = (text.split(/^## Your answer\s*$/m)[1] || '')
          .split(/\r?\n/)
          .filter((l) => l.trim() && !l.startsWith('Fill in ') && !l.startsWith('## '))
          .join('');
        if (/^choice:[ \t]*\S/m.test(fm) || /^myAnswer:[ \t]*\S/m.test(fm) || typed) waiting.push(n.replace('.md', ''));
      }
    }
    if (waiting.length) {
      process.stdout.write(
        JSON.stringify({
          decision: 'block',
          reason: `Stacey submitted ${waiting.length} answer(s) on the Questions page: ${waiting.join(', ')}. Run \`node ${join(teamDir, 'desk', 'owner-q.mjs').replace(/\\/g, '/')} pending\`, apply each faithfully with \`owner-q.mjs apply\` (undefer its beads), act on it, and tell her in plain words what changed.`,
        }),
      );
      process.exit(0);
    }
  } catch {
    // never trap the session on a broken check
  }

  // Orchestrator relay (2026-12-14): a draining orchestrator dispatches nothing new;
  // orchestrator-relay.mjs hands it off once its running agents have landed.
  // The two Stop hooks run side by side, so also stop filling the moment the context
  // crosses the relay's threshold (the relay hook is starting the drain in the same stop).
  try {
    const relay = JSON.parse(readFileSync(join(teamDir, 'orchestrator-relay-state.json'), 'utf8'));
    if (relay.draining && relay.draining.sessionId === input.session_id) allowStop();
  } catch {
    // no relay state yet
  }
  try {
    if (!existsSync(join(teamDir, 'ORCHESTRATOR_RELAY_OFF'))) {
      const { lastUsage } = await import('./orchestrator-relay.mjs');
      const soft = Number(process.env.ORCHESTRATOR_RELAY_SOFT) || 200_000;
      if (input.transcript_path && lastUsage(input.transcript_path).ctx >= soft) allowStop();
    }
  } catch {
    // relay hook missing or unreadable: fill slots as usual
  }

  let inUse = 0;
  try {
    inUse = readdirSync(wtRoot, { withFileTypes: true }).filter(
      (d) => d.isDirectory() && d.name.startsWith('Equoria-'),
    ).length;
  } catch {
    inUse = 0;
  }
  // A just-dispatched agent has claimed its bead before its worktree exists,
  // so claimed (in_progress) beads count as slots in use too.
  try {
    const claimedRaw = execFileSync('bd list --status in_progress --json', {
      shell: true,
      cwd: projectDir,
      encoding: 'utf8',
      timeout: 20000,
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    });
    const claimed = JSON.parse(claimedRaw);
    const claimedCount = (Array.isArray(claimed) ? claimed : claimed.issues || []).length;
    inUse = Math.max(inUse, claimedCount);
  } catch {
    // keep the worktree count
  }
  const { max, maxTesting } = teamSlots();
  const free = max - inUse;
  if (free <= 0) allowStop();

  let skip = {};
  try {
    skip = JSON.parse(readFileSync(join(teamDir, 'team-skip.json'), 'utf8'));
  } catch {
    skip = {};
  }

  let ready = [];
  try {
    // bd is an npm .cmd shim on Windows, which Node only runs through a shell.
    // The arguments are fixed, so the shell sees no outside input.
    const raw = execFileSync('bd ready -n 300 --json', {
      shell: true,
      cwd: projectDir,
      encoding: 'utf8',
      timeout: 20000,
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    });
    const parsed = JSON.parse(raw);
    ready = Array.isArray(parsed) ? parsed : parsed.issues || [];
  } catch {
    allowStop(); // bd unavailable: never trap the session on a broken check
  }

  const dispatchable = ready
    .filter((i) => i.issue_type !== 'epic')
    .filter((i) => (i.status || 'open') === 'open')
    .filter((i) => !(i.labels || []).includes('dot'))
    .filter((i) => { const e = skip[i.id]; const u = e && typeof e === 'object' ? Date.parse(e.until || '') : NaN; return !(Number.isFinite(u) && u > Date.now()); }) // Stacey 2026-12-18: only dated skips count
    .sort((a, b) => (a.priority ?? 9) - (b.priority ?? 9));

  if (dispatchable.length === 0) allowStop();

  const top = dispatchable
    .slice(0, Math.max(free * 2, 6))
    .map((i) => `${i.id} P${i.priority} ${i.title}`)
    .join('\n');

  const reason = [
    `Agent team: ${inUse} of ${max} slots in use, ${dispatchable.length} ready bead(s). Stacey (2026-12-11): ready beads get worked; owner questions never hold them back.`,
    ...(max > maxTesting
      ? [`At most ${maxTesting} agents may run tests, builds or installs; the other ${max - maxTesting} do only proposals, designs and research (Stacey 2026-12-21).`,
         `Of the ${maxTesting} test-running agents, three build player-visible features and one does breed colors (Stacey 2026-12-21).`]
      : []),
    `Dispatch up to ${free} fresh agent(s) now, one bead each, in priority order, model and effort chosen for each task (no default model, reviews included), at most one schema-changing bead at a time. If a bead truly needs a decision only Stacey can make, have the agent make the reasonable default, queue the question with owner-q.mjs, and keep working.`,
    `A bead that cannot be worked by any agent (needs Stacey's own hands) goes in ${join(teamDir, 'team-skip.json')} with its reason AND an until date (only A: needs Stacey, or B: blocked by another bead; Stacey 2026-12-18). Prefer bd defer --until.`,
    `Top ready:\n${top}`,
  ].join('\n');

  process.stdout.write(JSON.stringify({ decision: 'block', reason }));
}

// Run only as a hook; the unit test imports teamSlots.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  await main();
}

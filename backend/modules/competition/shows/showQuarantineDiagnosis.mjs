/**
 * Diagnose: the report the owner copies and hands to Claude Code or Codex
 * (Equoria-ehlbj, Equoria-yqi49; owner ruling q29).
 *
 * Plain Markdown, read-only. It names the show, its entries, the staged
 * placements, what settling would pay, every recorded failed try (time, where,
 * message, stack), the owner's test runs, the commit the server runs and the
 * source files the stacks name.
 *
 * Never in it: emails, passwords, tokens, cookies, IP addresses, connection
 * strings or any environment value other than the commit. Accounts appear by
 * id only. Every free text (error messages, stacks, staged JSON) goes through
 * redactSecrets before it is written.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { deployedCommitSha } from '../../../utils/deployedCommitSha.mjs';
import { isGameHeldShow, isThemeShow } from '../rules/competitionRewards.mjs';
import { readShowFailures } from './showFailureLog.mjs';
import {
  fence,
  iso,
  redactSecrets,
  relativeStack,
  sourceFilesInStacks,
} from '../../../utils/diagnosticReport.mjs';
import {
  loadQuarantinedShow,
  planQuarantinedSettlement,
  quarantineResolveCapability,
} from './showQuarantineResolution.mjs';
import { vanishedAwardsGivenInTx } from './vanishedShare.mjs';

/** How many of the owner's tool uses the report lists. */
const toolUsesListed = 10;

/** How many ledger rows the report lists. */
const ledgerRowsListed = 50;

const sourceLabels = {
  nightlyRun: 'Nightly show run (the show failed before or while paying)',
  nightlyPayout: 'Nightly show run (one placing failed to pay and rolled back)',
  reaperStranded: 'Show reaper (the run stopped mid-show)',
  testRun: "Owner's Test run",
  runShow: "Owner's Run Show",
};

/** A placing whose payment never began: nothing of it rolled back (Equoria-3c98z). */
const notTriedLabel =
  'Nightly show run (one placing was not tried: the show could not be read before its payment)';

const failureLabel = ({ source, notTried }) =>
  notTried ? notTriedLabel : (sourceLabels[source] ?? source ?? 'unknown');

async function readContext(show) {
  return Promise.all([
    readShowFailures(show.id),
    prisma.staffActionLog.findMany({
      where: {
        capability: quarantineResolveCapability,
        targetType: 'show',
        targetId: String(show.id),
      },
      orderBy: { id: 'desc' },
      take: toolUsesListed,
      select: { createdAt: true, outcome: true, after: true, error: true },
    }),
    prisma.userTransaction.findMany({
      where: { metadata: { path: ['showId'], equals: show.id } },
      orderBy: { id: 'asc' },
      take: ledgerRowsListed,
      select: { id: true, createdAt: true, userId: true, type: true, category: true, amount: true },
    }),
  ]);
}

function failureSection(failures) {
  if (failures.length === 0) {
    return ['No failure was recorded for this show (failures are recorded since Equoria-yqi49).'];
  }
  return failures.flatMap((failure, index) => {
    const lines = [
      `### ${index + 1}. ${iso(failure.at)} — ${failureLabel(failure)}`,
      `- Commit running then: ${failure.commitSha ?? 'not known'}`,
      `- Message: ${redactSecrets(failure.message ?? '(none)')}`,
    ];
    if (failure.detail) {
      lines.push(`- Detail: ${redactSecrets(JSON.stringify(failure.detail))}`);
    }
    lines.push(
      failure.stack
        ? fence(redactSecrets(relativeStack(failure.stack)))
        : '- No stack (nothing was thrown).',
      '',
    );
    return lines;
  });
}

function toolUseLine(use) {
  const after = use.after && typeof use.after === 'object' ? use.after : {};
  const action =
    after.action === 'testRun' ? 'Test run' : after.action === 'runShow' ? 'Run Show' : 'Tool use';
  const error = use.outcome === 'failed' && use.error ? ` — ${redactSecrets(use.error)}` : '';
  return `- ${iso(use.createdAt)} ${action}: ${use.outcome} on commit ${after.commitSha ?? 'not known'}${error}`;
}

const hostIsGone = show => !show.createdByUserId && !show.createdByClubId;

/** Coins still to go out. "0 to host" would read as if the host got nothing (Equoria-3c98z). */
const remaining = coins => (coins > 0 ? `${coins}` : '0 remaining');

function knownFeesLine(show, { feesToCreator }) {
  const fees = `${remaining(feesToCreator)} ${hostIsGone(show) ? 'leaves the game (the host is gone)' : 'to host'}`;
  return `- Of that, the entry fees are known: ${fees}, whatever the finishing order. Only the prize share is not known.`;
}

/**
 * How far the show got, as its result rows and payout ledger rows tell it. A half-settled show may
 * have neither: every try can fail before its first payment (Equoria-3c98z). A result row stands for
 * a placing only when it has a placement: a held class writes the rows of withdrawn horses first.
 */
function kindLine(show, plan) {
  if (plan.kind !== 'halfSettled') {
    return 'unexecuted (nobody paid yet)';
  }
  return show.competitionResults.some(r => r.placement !== null) || show.paidPlacings.length > 0
    ? 'half-settled (some placings already paid)'
    : 'half-settled (no placing has a recorded result or prize payment)';
}

/**
 * Where the coins go that no placing takes (Equoria-4m2ca.6: not every show has a host). What the
 * placings take is known only from the finishing order, so without one no amount is given, but for
 * the entry fees of a show a player or club made: no placing takes those (Equoria-3c98z).
 */
function unplacedCoinsLines(show, plan) {
  if (!plan.ordering) {
    const where = isGameHeldShow(show)
      ? 'No host: how much of the entry fees and unwon prize leaves the game'
      : 'How much of the prize and entry fees the placings do not take';
    const why =
      plan.kind === 'halfSettled'
        ? 'The saved finishing order cannot be read.'
        : 'This show has no usable finishing order yet; Test run works it out.';
    const unknown = `- ${where} is not known yet. ${why}`;
    return isGameHeldShow(show) ? [unknown] : [unknown, knownFeesLine(show, plan)];
  }
  const share = plan.unpaidPrizeShare + plan.prizeRefund;
  const toHost = (prize, fees) =>
    `- Unpaid prize share back to host: ${prize}; entry fees to host: ${fees}`;
  if (isGameHeldShow(show)) {
    const placed = [...plan.pending, ...(plan.vanished ?? [])];
    const left = show.prizeEscrow + show.feeEscrow - placed.reduce((sum, p) => sum + p.prize, 0);
    return [
      toHost(0, 0),
      `- No host: ${left} of entry fees and unwon prize the placings do not take leaves the game`,
    ];
  }
  if (hostIsGone(show)) {
    return [
      toHost(0, 0),
      `- The host is gone: ${plan.feesToCreator} of entry fees leaves the game; ${share} of unpaid prize stays held`,
    ];
  }
  return [toHost(remaining(share), remaining(plan.feesToCreator))];
}

/** Whether there is an order to settle by. An order never saved is not an unreadable one. */
function placementsReadable(show, plan) {
  if (plan.ordering) {
    return 'yes';
  }
  return show.stagedOrdering ? 'NO (the staged ordering cannot be read)' : 'NO (none is saved yet)';
}

/**
 * The gone placings to list: those the payout would still give something. One with no coins whose
 * experience (and a theme show's pieces) the player already has is left out, as Test run and Run
 * Show leave it out (Equoria-3syej).
 */
async function vanishedStillOwed(show, { vanished = [], unpaidPrizeShare }) {
  const owed = [];
  for (const placing of vanished) {
    const { staged, prize } = placing;
    if (prize > 0 || (staged.placement === 1 && unpaidPrizeShare > 0)) {
      owed.push(placing);
      continue;
    }
    const given = await vanishedAwardsGivenInTx(prisma, show, staged);
    if (!(given.vanishedXp || given.ordinaryXp) || (isThemeShow(show) && !given.material)) {
      owed.push(placing);
    }
  }
  return owed;
}

/**
 * Build the report for a quarantined show.
 *
 * @param {number} showId
 * @returns {Promise<{ showId: number, commitSha: string|null, report: string }>}
 */
export async function diagnoseQuarantinedShow(showId) {
  const show = await loadQuarantinedShow(prisma, showId);
  const plan = planQuarantinedSettlement(show);
  const [failures, toolUses, ledger] = await readContext(show);
  const commitSha = deployedCommitSha();
  const stacks = failures.filter(f => f.stack).map(f => redactSecrets(relativeStack(f.stack)));
  const files = sourceFilesInStacks(stacks);
  const gone = await vanishedStillOwed(show, plan);

  const lines = [
    `# Equoria: quarantined show ${show.id} — diagnosis`,
    '',
    "Made by the Steward's Office for the owner to hand to Claude Code or Codex. It holds no emails, passwords, tokens, IP addresses or server settings.",
    '',
    '## The ask',
    'This show failed to settle three times and is held (status `quarantined`): players see "Results delayed". Find why it cannot settle from the failures below, fix the cause in the code with a regression test (do not edit existing tests to pass), and report the fix. The owner then deploys it, presses Test run (the real settlement in a transaction that is always rolled back), and Run Show once the test run passes on the new commit.',
    'The settlement code: backend/modules/competition/shows/showQuarantineResolution.mjs (owner tools), showExecutionService.mjs (nightly run), showSettlementRecovery.mjs, showEscrowTx.mjs; the reaper: backend/services/jobs/impl/showExecutionReaper.mjs.',
    '',
    '## Code running now',
    `- Commit: ${commitSha ?? 'not known (RAILWAY_GIT_COMMIT_SHA is not set)'}`,
    `- Report made: ${new Date().toISOString()}`,
    '',
    '## The show',
    `- Id: ${show.id}`,
    `- Name: ${redactSecrets(show.name)}`,
    `- Type: ${show.showType}; discipline: ${show.discipline}; levels ${show.levelMin}-${show.levelMax}`,
    `- Status: ${show.status}; kind: ${kindLine(show, plan)}`,
    `- Failed tries counted: ${show.executionAttempts}`,
    `- Entry fee ${show.entryFee}, prize ${show.prize}; still held: prize escrow ${show.prizeEscrow}, fee escrow ${show.feeEscrow}`,
    `- Host account id: ${show.createdByUserId ?? 'none'}`,
    `- Created ${iso(show.createdAt)}; opened ${iso(show.openDate)}; closed ${iso(show.closeDate)}; run date ${iso(show.runDate)}; executed ${iso(show.executedAt)}; last claimed ${iso(show.claimedAt)}; updated ${iso(show.updatedAt)}`,
    '',
    `## Entries (${show.entries.length})`,
    `- Entry ids: ${show.entries.map(e => e.id).join(', ') || 'none'}`,
    ...show.entries.map(
      e =>
        `- Entry ${e.id}: horse ${e.horseId}, owner account ${e.userId}, fee paid ${e.feePaid}${e.groomId ? `, groom ${e.groomId}` : ''}`,
    ),
    `- Results already recorded for horses: ${show.competitionResults.map(r => r.horseId).join(', ') || 'none'}`,
    '',
    '## Staged placements (the ordering a settlement replays)',
    show.stagedOrdering
      ? fence(redactSecrets(JSON.stringify(show.stagedOrdering, null, 2)))
      : 'None staged.',
    '',
    '## What settling would pay',
    `- Placements readable: ${placementsReadable(show, plan)}`,
    // A placing whose horse is gone is paid too (vanishedShare.mjs).
    ...[...plan.pending, ...gone.map(p => ({ ...p, gone: true }))]
      .sort((a, b) => a.staged.placement - b.staged.placement)
      .map(
        p =>
          `- Placement ${p.staged.placement}: horse ${p.staged.horseId}${p.gone ? ' (gone)' : ''}, owner account ${p.staged.userId}, prize ${p.prize}`,
      ),
    ...unplacedCoinsLines(show, plan),
    '',
    `## Failed tries (${failures.length}, newest first)`,
    ...failureSection(failures),
    '',
    '## Source files named in the stacks',
    ...(files.length > 0 ? files.map(f => `- ${f}`) : ['- none']),
    '',
    "## Owner's test runs and runs (newest first)",
    ...(toolUses.length > 0 ? toolUses.map(toolUseLine) : ['- none yet']),
    '',
    `## Ledger rows for this show (${ledger.length})`,
    ...(ledger.length > 0
      ? ledger.map(
          r =>
            `- #${r.id} ${iso(r.createdAt)} account ${r.userId}: ${r.type} ${r.amount} (${r.category})`,
        )
      : ['- none']),
    '',
  ];
  return { showId, commitSha, report: lines.join('\n') };
}

export { redactSecrets, sourceFilesInStacks };

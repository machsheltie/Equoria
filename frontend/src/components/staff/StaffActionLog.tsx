/**
 * StaffActionLog — the Ledger: the permanent staff action log (Equoria-puj1e.1).
 *
 * A moderator reads their own entries; the admin reads every entry (the server
 * decides). Each entry is one plain sentence — who did what to whom — with the
 * reason and the Eastern game time beneath it. Older entries load from the
 * server's cursor. Names resolve from the staff list when the reader may see
 * it (admin), and an actor no longer on that list reads as a former steward
 * with a short reference (Equoria-2yugk); otherwise an account shows as its
 * role and a short reference.
 */

import React, { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/form';
import { ErrorState, InlineError, SectionLoading } from '@/components/ui/state';
import {
  isCheckinRequired,
  useStaffList,
  useStaffLog,
  useStaffLogActors,
} from '@/hooks/api/useStaff';
import type { StaffLogActor, StaffLogEntry } from '@/lib/api/staff';
import { formatDateTime } from '@/lib/formatDate';
import { userMessageFor } from '@/lib/http/userMessage';
import { formerSteward, staffTimeOptions, staffErrorMessage } from './staffMessages';
import { tokenLedgerWords } from './premiumTokenWords';
import { premiumLedgerWords } from './premiumWords';
import RefreshFailedNotice from './RefreshFailedNotice';
import StaffSection from './StaffSection';

const statusWords: Record<string, string> = {
  open: 'open',
  inProgress: 'in progress',
  resolved: 'resolved',
  declined: 'declined',
};

type NameOf = (id: string) => string | undefined;

/** True once the staff list has loaded and does not include this account. */
type IsFormer = (id: string) => boolean;

/**
 * Actions the admin can filter the ledger by, in the ledger's own wording.
 * Only capabilities that write log entries today are offered; a later staff
 * tool adds its own line here when it starts writing.
 */
const actionOptions = [
  { value: '', label: 'any action' },
  { value: 'roles.manage', label: 'making or revoking moderators' },
  { value: 'ticket.file', label: 'filing tickets' },
  { value: 'ticket.resolve', label: 'marking tickets' },
  { value: 'ticket.reply', label: 'Ticket replies' },
  { value: 'staff.checkin', label: 'Check-ins' },
  { value: 'thread.pin', label: 'Pinning threads' },
  { value: 'clubs.create', label: 'creating clubs' },
  { value: 'premium.membership', label: 'giving, changing or ending Premium' },
  { value: 'premium.tokens', label: 'giving or taking back Premium Tokens' },
];

// Owner ruling 2026-10-23 (Equoria-4tleh): three staff levels.
const actorTitles: Record<string, string> = {
  owner: 'The owner',
  admin: 'The admin',
  moderator: 'Moderator',
};

const shortRef = (id: string) => `#${id.slice(0, 8)}`;

/**
 * A filter choice. Someone still on staff shows their current name. Anyone
 * else reads as the entries do, a former steward with a short reference,
 * plus the last known username when the account still exists.
 */
const actorLabel = (actor: StaffLogActor, isFormer: IsFormer) => {
  if (!isFormer(actor.id)) {
    return actor.username ?? `${formerSteward} (${shortRef(actor.id)})`;
  }
  const ref = `${formerSteward} (${shortRef(actor.id)})`;
  return actor.username ? `${ref} (${actor.username})` : ref;
};

function actorText(
  entry: StaffLogEntry,
  selfId: string | undefined,
  nameOf: NameOf,
  isFormer: IsFormer
): string {
  if (selfId !== undefined && entry.actorId === selfId) {
    return 'You';
  }
  // Off the staff list, or erased (the log keeps the account ID): a former
  // steward, with a short reference so two of them can be told apart. The
  // actor opens the sentence, so the wording is capitalized here.
  if (isFormer(entry.actorId)) {
    const former = formerSteward.charAt(0).toUpperCase() + formerSteward.slice(1);
    return `${former} (${shortRef(entry.actorId)})`;
  }
  const role = actorTitles[entry.actorRole] ?? 'Moderator';
  return nameOf(entry.actorId) ?? `${role} ${shortRef(entry.actorId)}`;
}

/** Ledger target kinds whose id is a player account (a conduct action on their IP or device too). */
const playerTargets = new Set(['player', 'playerIp', 'playerDevice']);

/** Target kinds the ledger names in words; anything else reads as "a record" (q165: no codes). */
const targetWords: Record<string, string> = {
  ticket: 'ticket',
  show: 'show',
  device: 'a browser',
  groom: 'groom',
  rider: 'rider',
  report: 'report',
  thread: 'thread',
  club: 'club',
};

/** The two forum word lists, in the ledger's words (Equoria-puj1e.3, q381). */
const wordListWords: Record<string, string> = {
  blocked: 'the blocked words',
  review: 'the review words',
};

function targetText(entry: StaffLogEntry, nameOf: NameOf): string {
  const { targetType, targetId } = entry;
  const word = targetWords[targetType];
  if (targetId === null) {
    return word ?? 'a record';
  }
  if (playerTargets.has(targetType)) {
    return nameOf(targetId) ?? `player ${shortRef(targetId)}`;
  }
  if (targetType === 'device') {
    return 'a browser';
  }
  return `${word ?? 'record'} #${targetId}`;
}

/** One readable sentence for an entry: actor, action, target. */
function describeEntry(
  entry: StaffLogEntry,
  selfId: string | undefined,
  nameOf: NameOf,
  isFormer: IsFormer
): string {
  const actor = actorText(entry, selfId, nameOf, isFormer);
  const target = targetText(entry, nameOf);
  const after = entry.after ?? {};
  switch (entry.capability) {
    case 'roles.manage':
      if (after.role === 'moderator') {
        return `${actor} made ${target} a moderator`;
      }
      if (after.role === 'user') {
        return `${actor} revoked ${target}'s moderator role`;
      }
      return `${actor} changed ${target}'s role`;
    case 'ticket.file':
      return `${actor} filed ${target}`;
    case 'ticket.reply':
      return `${actor} replied to ${target}`;
    case 'staff.checkin':
      return `${actor} checked in to the office`;
    case 'ticket.resolve': {
      const word = statusWords[String(after.status)];
      return word ? `${actor} marked ${target} ${word}` : `${actor} updated ${target}`;
    }
    case 'warn':
      return `${actor} warned ${target}`;
    case 'freeze':
      return `${actor} froze ${target}'s account`;
    case 'ban.account':
      return `${actor} banned ${target}'s account`;
    case 'ban.ip':
      return `${actor} banned the network ${target} last signed in from`;
    case 'ban.device':
      return `${actor} banned the device ${target} last signed in from`;
    case 'conduct.lift':
      if (entry.targetType === 'playerIp') {
        return `${actor} lifted the network ban placed through ${target}`;
      }
      if (entry.targetType === 'playerDevice') {
        return `${actor} lifted the device ban placed through ${target}`;
      }
      return `${actor} lifted ${target}'s freeze or ban`;
    case 'shows.quarantine.resolve':
      // Equoria-yqi49: a test run is recorded too, and moves nothing.
      if (after.action === 'testRun') {
        return `${actor} test ran held ${target}`;
      }
      return `${actor} settled held ${target}`;
    case 'payroll.diagnose':
      // Equoria-brh8c: a payroll test run is recorded too, and moves nothing.
      if (after.action === 'testRun') {
        return `${actor} test ran the failed payroll of ${target}`;
      }
      return `${actor} re-ran the failed payroll of ${target}`;
    case 'words.manage': {
      const before = entry.before ?? {};
      const list = wordListWords[String(after.list ?? before.list)] ?? 'a word list';
      if (after.removed === true) {
        return `${actor} removed “${String(before.word ?? '')}” from ${list}`;
      }
      return `${actor} added “${String(after.word ?? '')}” to ${list}`;
    }
    case 'clubs.create':
      return `${actor} created the club “${String(after.name ?? '')}”`;
    case 'premium.membership':
      return premiumLedgerWords(actor, target, entry.before ?? {}, after);
    case 'premium.tokens':
      return tokenLedgerWords(actor, target, after);
    case 'report.review':
      if (after.status === 'resolved') {
        return `${actor} resolved forum ${target}`;
      }
      return `${actor} dismissed forum ${target}`;
    case 'thread.pin':
      if (after.isPinned === true) {
        return `${actor} pinned ${target}`;
      }
      return `${actor} unpinned ${target}`;
    default:
      // A staff tool the ledger has no sentence for yet: never show its stored code.
      return `${actor} took a staff action on ${target}`;
  }
}

export interface StaffActionLogProps {
  /** The reader's own account id, so their entries read "You". */
  selfId: string | undefined;
  /** True when the reader may list staff names (roles.manage). */
  canSeeNames: boolean;
  /** True when the reader sees every steward's entries (log.view.all) and may filter them. */
  canFilter: boolean;
  /** The server says this browser must check in again. */
  onCheckinRequired: () => void;
}

export function StaffActionLog({
  selfId,
  canSeeNames,
  canFilter,
  onCheckinRequired,
}: StaffActionLogProps) {
  const [actorId, setActorId] = useState('');
  const [capability, setCapability] = useState('');
  const log = useStaffLog(canFilter ? { actorId, capability } : {});
  const staff = useStaffList(canSeeNames);
  // The steward filter offers everyone who has written to the ledger, not
  // only today's staff, so a revoked or erased steward can still be chosen.
  const actors = useStaffLogActors(canFilter);

  const checkinLapsed = isCheckinRequired(log.error);
  useEffect(() => {
    if (checkinLapsed) {
      onCheckinRequired();
    }
  }, [checkinLapsed, onCheckinRequired]);

  const names = new Map((staff.data?.staff ?? []).map((member) => [member.id, member.username]));
  const nameOf: NameOf = (id) => names.get(id);
  // Only a loaded list can say someone is no longer on staff; while it loads,
  // or for a reader who may not see it, the role wording stands.
  const isFormer: IsFormer = (id) => staff.data !== undefined && !names.has(id);

  let body: React.ReactNode;
  if (log.isPending) {
    body = <SectionLoading label="Loading the ledger" />;
  } else if (!log.data) {
    const { title, message, retryable } = userMessageFor(log.error);
    body = (
      <ErrorState
        title={title}
        message={message}
        retry={retryable ? { label: 'Try Again', onClick: () => void log.refetch() } : undefined}
      />
    );
  } else {
    const entries = log.data.pages.flatMap((page) => page.entries);
    body =
      entries.length === 0 ? (
        <EmptyState
          variant="first-use"
          title={actorId || capability ? 'No entries match' : 'The ledger is empty'}
          description={
            actorId || capability
              ? 'No steward action matches this filter.'
              : 'Every staff action is written here as it happens.'
          }
        />
      ) : (
        <>
          <ol className="divide-y divide-[var(--border-muted)]">
            {entries.map((entry) => (
              <li key={entry.id} className="py-3">
                <p className="text-[var(--text-primary)]">
                  {describeEntry(entry, selfId, nameOf, isFormer)}.
                </p>
                {entry.outcome === 'failed' && (
                  <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-role-danger">
                    <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    It did not go through.
                  </p>
                )}
                {entry.reason && (
                  <p className="mt-1 text-sm text-role-secondary">Reason: {entry.reason}</p>
                )}
                <p className="mt-1 text-sm text-role-secondary">
                  <time dateTime={entry.createdAt}>
                    {formatDateTime(entry.createdAt, staffTimeOptions)}
                  </time>
                </p>
              </li>
            ))}
          </ol>
          {log.hasNextPage && (
            <div className="mt-3 flex flex-col items-start gap-2">
              <Button
                variant="outline"
                onClick={() => void log.fetchNextPage()}
                pending={log.isFetchingNextPage}
              >
                Show older entries
              </Button>
              {log.isFetchNextPageError && <InlineError message={staffErrorMessage(log.error)} />}
            </div>
          )}
        </>
      );
  }

  return (
    <StaffSection
      title="Ledger"
      intro="The permanent record of staff actions, newest first, in game time."
    >
      {canFilter && (
        <p className="mb-4 flex flex-wrap items-center gap-2 text-role-secondary">
          Show entries by
          <Select
            aria-label="Steward"
            value={actorId}
            onChange={(event) => setActorId(event.target.value)}
            className="w-auto max-w-full"
            disabled={!actors.data}
            aria-busy={actors.isPending}
            options={[
              { value: '', label: actors.isPending ? 'loading the stewards…' : 'any steward' },
              ...(actors.data?.actors ?? []).map((actor) => ({
                value: actor.id,
                label: actorLabel(actor, isFormer),
              })),
            ]}
          />
          for
          <Select
            aria-label="Action"
            value={capability}
            onChange={(event) => setCapability(event.target.value)}
            className="w-auto max-w-full"
            options={actionOptions}
          />
          {actors.isError && (
            <span className="flex flex-wrap items-center gap-2">
              <InlineError message={staffErrorMessage(actors.error)} />
              <Button
                variant="outline"
                size="sm"
                onClick={() => void actors.refetch()}
                pending={actors.isFetching}
              >
                Try again
              </Button>
            </span>
          )}
        </p>
      )}
      {log.isRefetchError && (
        <RefreshFailedNotice
          what="the ledger"
          error={log.error}
          onRetry={() => void log.refetch()}
          pending={log.isRefetching}
        />
      )}
      {body}
    </StaffSection>
  );
}

export default StaffActionLog;

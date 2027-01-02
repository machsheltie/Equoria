/**
 * The scheduled jobs and live connections in the Owner's Server Health
 * (Equoria-s6cd0, owner ruling 2026-10-28 q158). They were admin tools; q158
 * put every server diagnostic in the Steward's Office for the Owner alone.
 *
 * Rendered only inside StaffServerHealth, which the office shows only to a
 * steward holding server.health.view. Read when she opens the office or
 * presses Refresh. Shows names, times and outcomes only: no error text, run
 * summaries or server details, which stay in the server's logs.
 */

import React, { useEffect, useId } from 'react';
import { Button } from '@/components/ui/button';
import { ErrorState, SectionLoading } from '@/components/ui/state';
import { isCheckinRequired } from '@/hooks/api/useStaff';
import {
  useServerJobHealth,
  useServerJobStatus,
  useServerLiveConnections,
} from '@/hooks/api/useStaffServerJobs';
import type { ServerJobHealthEntry, ServerJobStatus } from '@/lib/api/staffServerJobs';
import { formatDateTime } from '@/lib/formatDate';
import { userMessageFor } from '@/lib/http/userMessage';
import { staffTimeOptions } from './staffMessages';
import StaffSection from './StaffSection';
import {
  connectionWords,
  errorCountWords,
  jobName,
  jobState,
  runOutcome,
  schedulerWords,
  serverCopiesWords,
} from './serverHealthWords';

const when = (at: string | null) => formatDateTime(at, staffTimeOptions);

function useCheckinLapse(errors: unknown[], onCheckinRequired: () => void) {
  const lapsed = errors.some(isCheckinRequired);
  useEffect(() => {
    if (lapsed) {
      onCheckinRequired();
    }
  }, [lapsed, onCheckinRequired]);
}

function lastRunWords(entry: ServerJobHealthEntry): string {
  if (entry.status === 'running') {
    return `Started ${when(entry.lastStartedAt)}; not finished yet.`;
  }
  // After a restart the latest run is the one on record (Equoria-cmuj7).
  const { status, lastFinishedAt } = entry.latestRun ?? entry;
  if (!lastFinishedAt) {
    return 'It has not run since the server last started.';
  }
  return `Last finished ${when(lastFinishedAt)}: it ${runOutcome(status)}.`;
}

function JobRow({
  code,
  entry,
  state,
}: {
  code: string;
  entry: ServerJobHealthEntry | undefined;
  state: ServerJobStatus['jobs'][string] | undefined;
}) {
  const headingId = useId();
  const runs = entry?.recentRuns ?? [];
  return (
    <li aria-labelledby={headingId} className="py-2 text-sm">
      <h3 id={headingId} className="text-[var(--text-primary)]">
        {jobName(code)}
      </h3>
      <p className="text-role-secondary">{jobState(state)}</p>
      {entry && <p className="text-[var(--text-primary)]">{lastRunWords(entry)}</p>}
      {entry?.stale && <p className="text-[var(--text-primary)]">Overdue.</p>}
      {entry &&
        (runs.length === 0 ? (
          <p className="text-role-secondary">No runs on record.</p>
        ) : (
          <>
            <p className="mt-1 text-role-secondary">Recent runs:</p>
            <ol className="list-disc pl-5 text-role-secondary">
              {runs.map((run) => (
                <li key={run.id}>
                  {when(run.startedAt)}: {runOutcome(run.status)}
                  {errorCountWords(run.errorsCount)}
                </li>
              ))}
            </ol>
          </>
        ))}
    </li>
  );
}

export interface StaffServerSectionProps {
  onCheckinRequired: () => void;
}

/** Whether the scheduler is running, and each job's state, last run and recent runs. */
export function StaffServerJobs({ onCheckinRequired }: StaffServerSectionProps) {
  const status = useServerJobStatus();
  const health = useServerJobHealth();
  useCheckinLapse([status.error, health.error], onCheckinRequired);

  let body: React.ReactNode;
  if (status.isPending || health.isPending) {
    body = <SectionLoading label="Reading the scheduled jobs" />;
  } else if (status.isError || health.isError) {
    const { title, message, retryable } = userMessageFor(status.error ?? health.error);
    const retry = () => {
      if (status.isError) void status.refetch();
      if (health.isError) void health.refetch();
    };
    body = (
      <ErrorState
        title={title}
        message={message}
        retry={retryable ? { label: 'Try Again', onClick: retry } : undefined}
      />
    );
  } else {
    const { jobStatus } = status.data;
    const { jobHealth } = health.data;
    const codes = [...new Set([...Object.keys(jobHealth.jobs), ...Object.keys(jobStatus.jobs)])];
    body = (
      <>
        <div className="mb-3">
          <Button
            variant="secondary"
            size="sm"
            pending={status.isFetching || health.isFetching}
            onClick={() => {
              void status.refetch();
              void health.refetch();
            }}
          >
            Refresh
          </Button>
        </div>
        <p className="text-sm text-[var(--text-primary)]">
          {schedulerWords(jobStatus.serviceRunning, jobStatus.totalJobs)}
        </p>
        {codes.length === 0 ? (
          <p className="mt-1 text-sm text-role-secondary">No scheduled jobs are registered.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-[var(--text-primary)]">
              {jobHealth.anyStale
                ? 'Some jobs are overdue: they have not finished in time.'
                : 'Every job has finished in time.'}
            </p>
            <ul className="mt-2 divide-y divide-[var(--border-muted)]">
              {codes.map((code) => (
                <JobRow
                  key={code}
                  code={code}
                  entry={jobHealth.jobs[code]}
                  state={jobStatus.jobs[code]}
                />
              ))}
            </ul>
          </>
        )}
      </>
    );
  }

  return (
    <StaffSection
      title="Scheduled jobs"
      intro="The game's timed jobs, such as shows, birthdays and wages: whether each is waiting, when it last finished, and its last few runs."
    >
      {body}
    </StaffSection>
  );
}

/** How many live update connections are open, and whether more than one server is running. */
export function StaffLiveConnections({ onCheckinRequired }: StaffServerSectionProps) {
  const live = useServerLiveConnections();
  useCheckinLapse([live.error], onCheckinRequired);

  let body: React.ReactNode;
  if (live.isPending) {
    body = <SectionLoading label="Reading the live connections" />;
  } else if (live.isError) {
    const { title, message, retryable } = userMessageFor(live.error);
    body = (
      <ErrorState
        title={title}
        message={message}
        retry={retryable ? { label: 'Try Again', onClick: () => void live.refetch() } : undefined}
      />
    );
  } else {
    const { total, userCount, maxPerUser, multiInstance } = live.data.liveConnections;
    body = (
      <>
        <div className="mb-3">
          <Button
            variant="secondary"
            size="sm"
            pending={live.isFetching}
            onClick={() => void live.refetch()}
          >
            Refresh
          </Button>
        </div>
        <p className="text-sm text-[var(--text-primary)]">
          {connectionWords(total, userCount, maxPerUser)}
        </p>
        <p className="mt-1 text-sm text-[var(--text-primary)]">
          {serverCopiesWords(multiInstance?.multiInstance === true)}
        </p>
      </>
    );
  }

  return (
    <StaffSection
      title="Live connections"
      intro="Players' open connections for live updates, right now."
    >
      {body}
    </StaffSection>
  );
}

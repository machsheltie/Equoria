/**
 * GroomDetailPanel Component (Equoria-cbkw)
 *
 * Renders the groom's assignment history and discoveries. The groom reputation /
 * performance scores were retired (owner ruling 2026-10-27, q128, Equoria-q4dko).
 *  - GroomAssignmentLog: past-assignment history (milestonesCompleted,
 *    traitsShaped chips) written on each unassign. xpGained is not shown:
 *    grooms are fixed NPCs with no XP (Equoria-dea06).
 *
 * Data sources (Equoria-wb7z backend half):
 *  - GET /api/v1/grooms/:id/assignment-logs  → assignment history
 *
 * The panel is lazy: hooks are only enabled when `enabled` is true, so a
 * dashboard with N grooms does not fire 2N requests until a panel is opened.
 */

import React from 'react';
import { formatDate } from '@/lib/formatDate';
import { History } from 'lucide-react';
import { useGroomAssignmentLogs, useGroomProfile } from '../../hooks/api/useGrooms';
import StaffDiscoveryPanel from '@/components/common/StaffDiscoveryPanel';

interface GroomDetailPanelProps {
  groomId: number;
  /** Only fetch when the panel is actually expanded. */
  enabled: boolean;
}

const GroomDetailPanel: React.FC<GroomDetailPanelProps> = ({ groomId, enabled }) => {
  const {
    data: logs,
    isLoading: logsLoading,
    error: logsError,
  } = useGroomAssignmentLogs(groomId, { enabled });
  // Equoria-xlw03 — what this groom has revealed of its hidden items.
  const {
    data: profile,
    isLoading: profileLoading,
    error: profileError,
  } = useGroomProfile(groomId, { enabled });

  return (
    <div
      className="mt-3 rounded-lg border border-[rgba(37,99,235,0.3)] bg-[rgba(15,35,70,0.5)] p-4 space-y-5"
      data-testid={`groom-detail-panel-${groomId}`}
      aria-label={`Assignment history and discoveries for groom ${groomId}`}
    >
      {/* ---- Assignment history ---- */}
      <section data-testid={`groom-assignment-log-section-${groomId}`}>
        <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-3 flex items-center gap-1">
          <History className="w-3 h-3" aria-hidden="true" />
          Assignment History
        </h4>

        {logsLoading && (
          <p
            className="text-xs text-slate-400 italic"
            data-testid={`groom-logs-loading-${groomId}`}
          >
            Loading assignment history…
          </p>
        )}

        {!logsLoading && logsError && (
          <p className="text-xs text-red-400" data-testid={`groom-logs-error-${groomId}`}>
            Could not load assignment history.
          </p>
        )}

        {!logsLoading && !logsError && (logs?.length ?? 0) === 0 && (
          <p className="text-xs text-slate-400 italic" data-testid={`groom-logs-empty-${groomId}`}>
            No past assignments recorded for this groom yet.
          </p>
        )}

        {!logsLoading && !logsError && (logs?.length ?? 0) > 0 && (
          <ul className="space-y-2" data-testid={`groom-logs-list-${groomId}`}>
            {logs!.map((log) => (
              <li
                key={log.id}
                className="rounded-lg p-3 border border-[rgba(37,99,235,0.2)] bg-[rgba(15,35,70,0.4)]"
                data-testid={`groom-log-${log.id}`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-bold text-[rgb(220,235,255)]">
                    {log.horse?.name ?? `Horse #${log.horseId}`}
                  </span>
                  <span className="text-[10px] text-[rgb(100,130,165)]">
                    {/* Equoria-2dnd2: shared util (guard + canonical format). */}
                    {formatDate(log.assignedAt)}
                    {log.unassignedAt ? ` → ${formatDate(log.unassignedAt)}` : ' → active'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-3 text-xs text-slate-400">
                  <span data-testid={`groom-log-milestones-${log.id}`}>
                    Milestones: {log.milestonesCompleted}
                  </span>
                </div>
                {log.traitsShaped.length > 0 && (
                  <div
                    className="flex flex-wrap gap-1 mt-2"
                    data-testid={`groom-log-traits-${log.id}`}
                  >
                    {log.traitsShaped.map((trait) => (
                      <span
                        key={trait}
                        className="px-2 py-0.5 text-[10px] rounded-full bg-[rgba(16,185,129,0.12)] text-[rgb(16,185,129)] border border-[rgba(16,185,129,0.25)]"
                      >
                        {trait}
                      </span>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ---- Discoveries (Equoria-xlw03) ---- */}
      <section data-testid={`groom-discovery-section-${groomId}`}>
        {profileLoading && <p className="text-xs text-slate-400 italic">Loading discoveries…</p>}
        {!profileLoading && (profileError || !profile?.growth) && (
          <p className="text-xs text-red-400" data-testid={`groom-discovery-error-${groomId}`}>
            Could not load discoveries.
          </p>
        )}
        {!profileLoading && !profileError && profile?.growth && (
          <StaffDiscoveryPanel growth={profile.growth} staffKind="groom" />
        )}
      </section>
    </div>
  );
};

export default GroomDetailPanel;

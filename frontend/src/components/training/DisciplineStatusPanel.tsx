import { useTrainingOverview } from '@/hooks/api/useTraining';
import { useHorse } from '@/hooks/api/useHorses';
import { userMessageFor } from '@/lib/http/userMessage';
import { disciplineLabel } from '@/lib/utils/training-utils';
import { formatDateTime } from '@/lib/formatDate';
import type { DisciplineStatus } from '@/lib/api/types';

interface DisciplineStatusPanelProps {
  horseId?: number;
}

/**
 * A discipline's readiness line (Equoria-6m8zv): the cooldown while it runs,
 * otherwise the server's verdict. A horse the server refuses (too young,
 * retired, Bad health, no trainer) shows why, never "Ready to train".
 */
function readinessLabel(entry: DisciplineStatus): string {
  if (entry.nextEligibleDate) return `Cooldown until ${formatDateTime(entry.nextEligibleDate)}`;
  if (entry.eligible === false) return entry.reason || 'Cannot train right now';
  return 'Ready to train';
}

/**
 * Live discipline status snapshot on Training Grounds (Equoria-0fzdj.3).
 *
 * Keeps current discipline scores (from Horse.disciplineScores via useHorse),
 * server eligibility verdict, and next training date (via useTrainingOverview)
 * after the player-facing Training History report was retired.
 */
const DisciplineStatusPanel = ({ horseId }: DisciplineStatusPanelProps) => {
  const { data, isLoading, error } = useTrainingOverview(horseId || 0);
  const { data: horse } = useHorse(horseId || 0);

  if (!horseId) {
    return (
      <div className="rounded-md border border-[var(--glass-border)] bg-[var(--role-neutral-bg)] px-4 py-3 text-sm text-role-secondary shadow-sm">
        Select a horse above to view discipline status and training availability.
      </div>
    );
  }

  return (
    <div className="rounded-md border border-[var(--glass-border)] bg-[var(--role-neutral-bg)] p-4 shadow-sm">
      <h4 className="text-base font-semibold text-[var(--text-primary)]">Discipline Status</h4>
      <p className="text-sm text-role-secondary">
        Snapshot of each discipline for this horse. Updates after every session.
      </p>

      {isLoading && <div className="mt-2 text-sm text-role-secondary">Loading status…</div>}
      {error && (
        <div className="mt-2 rounded-md border border-[var(--role-warning-border)] bg-[var(--role-warning-bg)] px-3 py-2 text-sm text-[var(--role-warning-text)]">
          {userMessageFor(error).message}
        </div>
      )}

      <div className="mt-3 grid gap-2 md:grid-cols-2">
        {data?.map((entry) => (
          <div
            key={`${entry.discipline}-${entry.nextEligibleDate ?? 'ready'}`}
            className="rounded-lg border border-[var(--glass-border)] bg-[var(--role-neutral-bg)] px-3 py-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                {disciplineLabel(entry.discipline)}
              </span>
              <span className="text-xs text-role-secondary">
                Training score: {horse?.disciplineScores?.[entry.discipline] ?? '—'}
              </span>
            </div>
            <div className="text-xs text-role-secondary">{readinessLabel(entry)}</div>
          </div>
        ))}

        {!isLoading && !error && (!data || data.length === 0) && (
          <div className="rounded-md border border-[var(--glass-border)] bg-[var(--role-neutral-bg)] px-3 py-2 text-sm text-role-secondary">
            No discipline data available yet.
          </div>
        )}
      </div>
    </div>
  );
};

export default DisciplineStatusPanel;

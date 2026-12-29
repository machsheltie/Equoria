/**
 * DisciplineSelector (Epic 26-1 rebuild)
 *
 * Celestial Night styled discipline picker for the training flow.
 * Features:
 *  - One flat alphabetical list of all 24 disciplines
 *  - The primary/secondary/tertiary stats each discipline uses
 *
 * Owner ruling 2026-10-07 (Stacey): the game never recommends or ranks
 * disciplines for a horse, and shows no predicted gain ranges (training is +5,
 * plus 1 with a revealed Eager Learner, and now and then plus 1 with a trainer
 * of two or more stars). The "Recommended for this horse" section, match-score
 * badges and per-stat gain ranges were removed.
 *  - Backward compatible: same selectedDiscipline / onDisciplineChange interface
 *
 * RELATIONSHIP TO DisciplinePicker (Equoria-nhic, 2026-05-15):
 * DisciplineSelector and the older DisciplinePicker live side-by-side
 * intentionally — they serve different UX surfaces (this one is the modal
 * TrainingSessionModal flow; DisciplinePicker is the horse-scoped tab on
 * HorseDetailPage). Both are load-bearing and both have test coverage.
 * Do NOT consolidate without a unified UX spec agreed up-front.
 *
 * Props:
 *  - selectedDiscipline: currently selected discipline string
 *  - onDisciplineChange: callback(discipline: string)
 *  - description?: helper text
 */

import React from 'react';
import { Lock } from 'lucide-react';

// ── Discipline stat map (mirrors backend/modules/competition/rules/disciplineRules.mjs) ───────────────────

export const disciplineStatMap: Record<string, [string, string, string]> = {
  'Western Pleasure': ['focus', 'obedience', 'precision'],
  Reining: ['agility', 'flexibility', 'precision'],
  Cutting: ['intelligence', 'focus', 'agility'],
  'Barrel Racing': ['speed', 'agility', 'flexibility'],
  Roping: ['precision', 'focus', 'strength'],
  'Team Penning': ['intelligence', 'agility', 'speed'],
  Rodeo: ['strength', 'agility', 'stamina'],
  Hunter: ['balance', 'precision', 'focus'],
  Saddleseat: ['flexibility', 'balance', 'strength'],
  Endurance: ['stamina', 'intelligence', 'focus'],
  Eventing: ['focus', 'stamina', 'intelligence'],
  Dressage: ['precision', 'flexibility', 'obedience'],
  'Show Jumping': ['strength', 'balance', 'intelligence'],
  Vaulting: ['balance', 'obedience', 'flexibility'],
  Polo: ['agility', 'intelligence', 'speed'],
  'Cross Country': ['stamina', 'strength', 'intelligence'],
  'Combined Driving': ['obedience', 'strength', 'stamina'],
  'Fine Harness': ['flexibility', 'precision', 'obedience'],
  Gaited: ['flexibility', 'balance', 'obedience'],
  Gymkhana: ['agility', 'speed', 'focus'],
  Steeplechase: ['stamina', 'speed', 'balance'],
  Racing: ['speed', 'stamina', 'strength'],
  'Harness Racing': ['speed', 'stamina', 'precision'],
  'Pleasure Driving': ['obedience', 'focus', 'balance'],
};

export const allDisciplines = Object.keys(disciplineStatMap).sort();

// ── Stat display label ────────────────────────────────────────────────────────

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ── Stat impact pill ─────────────────────────────────────────────────────────

function StatPill({ stat, tier }: { stat: string; tier: 'primary' | 'secondary' | 'tertiary' }) {
  const colorClass =
    tier === 'primary'
      ? 'bg-[var(--alpha-gold-ember-15)] border-[var(--alpha-gold-ember-40)] text-[var(--gold-primary)]'
      : tier === 'secondary'
        ? 'bg-[rgba(200,168,78,0.1)] border-[rgba(200,168,78,0.25)] text-[var(--gold-dim)]'
        : 'bg-[rgba(100,130,165,0.12)] border-[rgba(100,130,165,0.25)] text-[var(--text-muted)]';

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${colorClass} font-[var(--font-body)] whitespace-nowrap`}
      title={`${capitalize(stat)} (${tier})`}
    >
      {capitalize(stat)}
    </span>
  );
}

// ── Discipline option button ──────────────────────────────────────────────────

function DisciplineOption({
  discipline,
  isSelected,
  isIneligible,
  ineligibleReason,
  onSelect,
}: {
  discipline: string;
  isSelected: boolean;
  isIneligible?: boolean;
  ineligibleReason?: string;
  onSelect: () => void;
}) {
  const stats = disciplineStatMap[discipline];

  return (
    <button
      type="button"
      onClick={isIneligible ? undefined : onSelect}
      aria-pressed={isSelected}
      aria-disabled={isIneligible}
      title={isIneligible ? ineligibleReason : undefined}
      className={[
        'w-full text-left rounded-xl border p-3 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-night-sky)]',
        isIneligible
          ? 'border-[rgba(100,130,165,0.1)] bg-[rgba(10,22,50,0.2)] opacity-50 cursor-not-allowed'
          : isSelected
            ? 'border-[var(--gold-primary)] bg-[var(--alpha-gold-primary-10)] shadow-[0_0_12px_var(--alpha-gold-ember-15)]'
            : 'border-[rgba(100,130,165,0.2)] bg-[rgba(10,22,50,0.4)] hover:border-[var(--alpha-gold-ember-35)] hover:bg-[rgba(10,22,50,0.65)]',
      ].join(' ')}
    >
      <div className="flex items-center justify-between mb-2">
        <span
          className={`text-sm font-semibold font-[var(--font-body)] ${isIneligible ? 'text-[var(--text-muted)]' : 'text-[var(--text-primary)]'}`}
        >
          {isIneligible && (
            <Lock className="w-3 h-3 inline-block mr-1 -mt-0.5" aria-hidden="true" />
          )}
          {discipline}
        </span>
      </div>
      {isIneligible && ineligibleReason && (
        <p className="text-[10px] text-[var(--role-danger-text)] mb-1.5 font-[var(--font-body)]">
          {ineligibleReason}
        </p>
      )}
      {stats && (
        <div className="flex flex-wrap gap-1">
          <StatPill stat={stats[0]} tier="primary" />
          <StatPill stat={stats[1]} tier="secondary" />
          <StatPill stat={stats[2]} tier="tertiary" />
        </div>
      )}
    </button>
  );
}

// ── Main DisciplineSelector ───────────────────────────────────────────────────

interface DisciplineSelectorProps {
  selectedDiscipline: string;
  onDisciplineChange: (_discipline: string) => void;
  disciplines?: string[];
  description?: string;
  /** Disciplines the horse is ineligible for, with reason strings */
  ineligibleDisciplines?: Record<string, string>;
}

const DisciplineSelector: React.FC<DisciplineSelectorProps> = ({
  selectedDiscipline,
  onDisciplineChange,
  disciplines = allDisciplines,
  description,
  ineligibleDisciplines,
}) => {
  // One flat alphabetical list — no ranking, no recommended subset.
  const sorted = [...disciplines].sort();

  return (
    <div data-testid="discipline-selector">
      {/* Label */}
      <div className="mb-3">
        <label className="text-xs text-[var(--text-muted)] font-[var(--font-body)] uppercase tracking-widest">
          Discipline
        </label>
        {description && (
          <p className="mt-0.5 text-xs text-[var(--text-muted)] font-[var(--font-body)]">
            {description}
          </p>
        )}
      </div>

      {sorted.length > 0 && (
        <div className="space-y-2 max-h-64 overflow-y-auto scroll-area-celestial pr-1">
          {sorted.map((d) => (
            <DisciplineOption
              key={d}
              discipline={d}
              isSelected={selectedDiscipline === d}
              isIneligible={!!ineligibleDisciplines?.[d]}
              ineligibleReason={ineligibleDisciplines?.[d]}
              onSelect={() => onDisciplineChange(d)}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default DisciplineSelector;

/**
 * DisciplinePicker Component
 *
 * Grid-based interface for selecting training disciplines with:
 * - 24 disciplines organized into 4 categories (Western, English, Specialized, Racing)
 * - The horse's training score in each discipline (Equoria-wco76: named so,
 *   because Progression shows the full Discipline Score)
 * - The picked one is a pressed choice with a gilt tick (the horse page's
 *   shared horse-page-choice; styles/horsePage.css, horseTraining.css)
 * - Disabled state for cooldown disciplines
 * - Columns: 1 on a phone, 2 on a tablet, 4 on a computer
 *
 * Story 4-1: Training Session Interface - Task 3
 *
 * RELATIONSHIP TO DisciplineSelector (Equoria-nhic, 2026-05-15):
 * This component (DisciplinePicker) and its sibling DisciplineSelector
 * (Epic 26-1 rebuild) are intentionally separate surfaces, NOT migration
 * debt. They serve different UX contexts:
 *   - DisciplinePicker — inline/embedded use on the horse-scoped training
 *     tab (pages/horse-detail/TrainingTab.tsx). Shows the FULL 24-discipline
 *     grid with per-discipline current scores, optimized for picking a
 *     long-term training focus.
 *   - DisciplineSelector — modal/session use inside TrainingSessionModal.
 *     Shows the top-5 recommended disciplines first with stat-impact
 *     preview, optimized for a single-session pick.
 * Do NOT consolidate without first agreeing on a unified UX spec.
 */

import { getDisciplinesByCategory, scoreForDiscipline } from '../../lib/utils/training-utils.js';
import '@/styles/horsePage.css';
import '@/styles/horseTraining.css';

export interface DisciplinePickerProps {
  /**
   * Current discipline scores for the horse
   */
  disciplineScores: { [disciplineId: string]: number };

  /**
   * Currently selected discipline
   */
  selectedDiscipline: string | null;

  /**
   * Callback when discipline is selected
   */
  onSelectDiscipline: (_disciplineId: string) => void;

  /**
   * Disabled disciplines (e.g., on cooldown)
   */
  disabledDisciplines?: string[];

  /**
   * Loading state
   */
  isLoading?: boolean;

  /**
   * Optional CSS class
   */
  className?: string;
}

interface DisciplineCategoryProps {
  title: 'Western' | 'English' | 'Specialized' | 'Racing';
  selectedDiscipline: string | null;
  disciplineScores: { [disciplineId: string]: number };
  onSelectDiscipline: (_disciplineId: string) => void;
  disabledDisciplines: string[];
  isLoading: boolean;
}

/**
 * Single category section with discipline buttons
 */
const DisciplineCategory = ({
  title,
  selectedDiscipline,
  disciplineScores,
  onSelectDiscipline,
  disabledDisciplines,
  isLoading,
}: DisciplineCategoryProps) => {
  const disciplines = getDisciplinesByCategory(title);

  return (
    <div>
      {/* Category Header */}
      <h3 className="horse-page-subtitle">{title}</h3>

      {/* Discipline Buttons */}
      <ul className="horse-page-choices">
        {disciplines.map((discipline) => {
          const isSelected = selectedDiscipline === discipline.id;
          const isDisabled = disabledDisciplines.includes(discipline.id) || isLoading;
          const score = scoreForDiscipline(disciplineScores, discipline.id);

          return (
            <li key={discipline.id}>
              <button
                type="button"
                onClick={() => !isDisabled && onSelectDiscipline(discipline.id)}
                disabled={isDisabled}
                aria-label={`Select ${discipline.name} discipline, current training score: ${score}`}
                aria-pressed={isSelected}
                aria-disabled={isDisabled}
                aria-busy={(isSelected && isLoading) || undefined}
                className="horse-page-choice"
              >
                {discipline.name}
                <span className="horse-page-choice__note">Training score: {score}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

/**
 * Main DisciplinePicker Component
 */
const DisciplinePicker = ({
  disciplineScores,
  selectedDiscipline,
  onSelectDiscipline,
  disabledDisciplines = [],
  isLoading = false,
  className = '',
}: DisciplinePickerProps) => {
  return (
    <div className={`discipline-picker ${className}`.trim()} data-testid="discipline-picker">
      <div className="discipline-picker__groups">
        <DisciplineCategory
          title="Western"
          selectedDiscipline={selectedDiscipline}
          disciplineScores={disciplineScores}
          onSelectDiscipline={onSelectDiscipline}
          disabledDisciplines={disabledDisciplines}
          isLoading={isLoading}
        />
        <DisciplineCategory
          title="English"
          selectedDiscipline={selectedDiscipline}
          disciplineScores={disciplineScores}
          onSelectDiscipline={onSelectDiscipline}
          disabledDisciplines={disabledDisciplines}
          isLoading={isLoading}
        />
        <DisciplineCategory
          title="Specialized"
          selectedDiscipline={selectedDiscipline}
          disciplineScores={disciplineScores}
          onSelectDiscipline={onSelectDiscipline}
          disabledDisciplines={disabledDisciplines}
          isLoading={isLoading}
        />
        <DisciplineCategory
          title="Racing"
          selectedDiscipline={selectedDiscipline}
          disciplineScores={disciplineScores}
          onSelectDiscipline={onSelectDiscipline}
          disabledDisciplines={disabledDisciplines}
          isLoading={isLoading}
        />
      </div>

      {/* Loading Overlay */}
      {isLoading && (
        <div className="horse-page-loading" role="status" aria-live="polite">
          Loading disciplines...
        </div>
      )}
    </div>
  );
};

export default DisciplinePicker;

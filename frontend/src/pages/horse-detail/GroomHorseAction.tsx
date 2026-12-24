/**
 * GroomHorseAction: the daily "Groom Horse" press in the horse page's Quick
 * Actions bar (owner ruling 2026-10-28, Equoria-7dje4).
 *
 * Owner rulings: grooms never work on their own; the player presses
 * "Groom Horse" once a day (q67, 2026-10-20); one press, no confirm page, no
 * receipt (2026-10-26). Once a groom is assigned, the press lives in Quick
 * Actions; until then the bar offers "Assign Groom". Old contract, replaced by
 * Equoria-7dje4: a "Tonight's Care" block in the middle of the page
 * (CareArea).
 *
 * A foal under 3 has a short list of the day's activities, and the server
 * requires one. Pressing "Groom Horse" for a foal opens that list just above
 * the button, and choosing an activity grooms (pending owner question q264,
 * which may make the groom choose instead: FoalActivityPicker is the one
 * piece to swap). Labels come from the server as authored text; activity ids
 * and refusal codes are for logic only. The rules, the refusal words and the
 * #care focus are in useGroomAction, shared with the stall's Groom button.
 */

import React, { useLayoutEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { Brush } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/state';
import type { CareStatus } from '@/lib/api/groomCare';
import { showRefusal } from '@/lib/utils/showRefusal';
import { useGroomAction } from './useGroomAction';
import '@/styles/horseCare.css';

type Foal = NonNullable<CareStatus['foal']>;

/**
 * Stand the list over its button, kept inside the bar. The list is positioned
 * against the bar, because the sideways-scrolling row would cut it off.
 */
const placeOverButton = (list: HTMLElement, button: HTMLElement) => {
  const bar = list.offsetParent;
  if (!bar) return;
  const frame = bar.getBoundingClientRect();
  const box = button.getBoundingClientRect();
  const edge = list.offsetWidth / 2 + 8;
  const centre = box.left + box.width / 2 - frame.left;
  list.style.left = `${Math.min(Math.max(centre, edge), frame.width - edge)}px`;
};

/** Today's activities for a foal; choosing one grooms. */
const FoalActivityPicker: React.FC<{
  listRef: React.Ref<HTMLDivElement>;
  foal: Foal;
  horseName: string;
  disabled: boolean;
  onChoose: (activityId: string) => void;
}> = ({ listRef, foal, horseName, disabled, onChoose }) => (
  <div
    ref={listRef}
    className="groom-action__picker"
    role="group"
    aria-label={`Today's activity for ${horseName}`}
    data-testid="groom-activity-picker"
  >
    <p className="groom-action__picker-title">
      Day {foal.day}, {foal.band.label}. Choose today&rsquo;s activity:
    </p>
    <div className="groom-action__choices">
      {foal.activities.map((choice) => (
        <Button
          key={choice.id}
          type="button"
          variant="secondary"
          size="sm"
          disabled={disabled}
          onClick={() => onChoose(choice.id)}
        >
          {choice.label}
        </Button>
      ))}
    </div>
  </div>
);

const GroomHorseAction: React.FC<{ horseId: number; className?: string }> = ({
  horseId,
  className,
}) => {
  const navigate = useNavigate();
  const action = useGroomAction(horseId);
  const { pressRef, foal, openList, groomedToday, reason, refusal, careError } = action;
  const listRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (listRef.current && pressRef.current) placeOverButton(listRef.current, pressRef.current);
  });

  // No groom yet (or the status read says so): the bar offers Assign Groom.
  if (action.needsGroom) {
    return (
      <Button
        type="button"
        size="sm"
        className={className}
        onClick={() => navigate(`/grooms?horseId=${horseId}`)}
        title="Assign a groom to this horse"
        data-testid="action-assign-groom"
      >
        <Brush className="w-3.5 h-3.5" />
        Assign Groom
      </Button>
    );
  }

  return (
    <div className="groom-action">
      {openList && (
        <FoalActivityPicker
          listRef={listRef}
          foal={openList}
          horseName={action.horseName}
          disabled={action.pending}
          onChoose={action.choose}
        />
      )}
      <Button
        ref={pressRef}
        type="button"
        size="sm"
        className={className}
        onClick={action.press}
        disabled={action.disabled}
        pending={action.pending}
        aria-expanded={foal ? action.listOpen : undefined}
        title={reason ?? 'Groom this horse'}
        data-testid="action-groom-horse"
      >
        <Brush className="w-3.5 h-3.5" />
        {groomedToday ? 'Groomed Today' : 'Groom Horse'}
      </Button>
      {careError && <InlineError message={careError} />}
      {careError && (
        <button
          type="button"
          className="groom-action__retry"
          onClick={action.retryCare}
          data-testid="groom-status-retry"
        >
          Try Again
        </button>
      )}
      {refusal && (
        <span ref={showRefusal} className="flex-shrink-0">
          <InlineError message={refusal} className="groom-action__error" />
        </span>
      )}
    </div>
  );
};

export default GroomHorseAction;

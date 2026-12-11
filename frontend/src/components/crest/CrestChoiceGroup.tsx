/**
 * CrestChoiceGroup (Equoria-e31ko.2; design draft CU-04): one choice, one radiogroup.
 * Arrow keys move and choose (skipping options that are switched off), Home and End
 * jump, and only the chosen option sits in the tab order. Every option shows its
 * authored name; a swatch never stands alone. A switched-off option says why in words.
 * A locked group (while a save is under way) changes nothing and says so to assistive tech.
 */

import { useId, useRef } from 'react';
import '@/styles/crest.css';

export interface CrestChoice {
  id: string | null;
  label: string;
  swatch?: string;
  /** When set, the option cannot be chosen and shows this reason. */
  disabledReason?: string;
}

export interface CrestChoiceGroupProps {
  label: string;
  choices: CrestChoice[];
  value: string | null;
  onChange: (id: string | null) => void;
  /** Nothing can be chosen while locked. */
  locked?: boolean;
}

export function CrestChoiceGroup({
  label,
  choices,
  value,
  onChange,
  locked = false,
}: CrestChoiceGroupProps) {
  const headingId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selected = choices.findIndex((choice) => choice.id === value);
  const firstEnabled = choices.findIndex((choice) => !choice.disabledReason);
  const tabStop = selected === -1 ? Math.max(firstEnabled, 0) : selected;

  function move(from: number, key: string) {
    if (locked) return false;
    const step =
      key === 'ArrowRight' || key === 'ArrowDown'
        ? 1
        : key === 'ArrowLeft' || key === 'ArrowUp'
          ? -1
          : 0;
    let next = -1;
    if (step !== 0) {
      for (let offset = 1; offset <= choices.length; offset += 1) {
        const index = (from + step * offset + choices.length * offset) % choices.length;
        if (!choices[index].disabledReason) {
          next = index;
          break;
        }
      }
    } else if (key === 'Home') {
      next = firstEnabled;
    } else if (key === 'End') {
      for (let index = choices.length - 1; index >= 0; index -= 1) {
        if (!choices[index].disabledReason) {
          next = index;
          break;
        }
      }
    } else {
      return false;
    }
    if (next === -1) return true;
    onChange(choices[next].id);
    refs.current[next]?.focus();
    return true;
  }

  return (
    <div className="crest-group">
      <h3 id={headingId} className="crest-group__title">
        {label}
      </h3>
      <div
        role="radiogroup"
        aria-labelledby={headingId}
        aria-disabled={locked || undefined}
        className="crest-group__options"
      >
        {choices.map((choice, index) => {
          const checked = index === selected;
          const off = Boolean(choice.disabledReason);
          return (
            <button
              key={choice.id ?? 'none'}
              ref={(element) => {
                refs.current[index] = element;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-disabled={off || undefined}
              tabIndex={index === tabStop ? 0 : -1}
              className="crest-option"
              data-checked={checked ? 'true' : 'false'}
              onClick={() => {
                if (!off && !locked) onChange(choice.id);
              }}
              onKeyDown={(event) => {
                if (move(index, event.key)) event.preventDefault();
              }}
            >
              {choice.swatch && (
                <span
                  className="crest-option__swatch"
                  style={{ backgroundColor: choice.swatch }}
                  aria-hidden="true"
                />
              )}
              <span className="crest-option__name">{choice.label}</span>
              {off && <span className="crest-option__reason">{choice.disabledReason}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default CrestChoiceGroup;

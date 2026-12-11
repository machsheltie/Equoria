/**
 * AvatarOptionGroup (Equoria-e31ko.1; design draft U-04): one choice, one radiogroup.
 * Arrow keys move and choose, Home and End jump, only the chosen option sits in the tab
 * order. Every option shows its authored name; a swatch never stands alone.
 */

import { useId, useRef } from 'react';
import type { AvatarOption } from '@/lib/api/avatar';
import '@/styles/avatar.css';

export interface AvatarOptionGroupProps {
  label: string;
  options: AvatarOption[];
  value: string | null;
  onChange: (id: string | null) => void;
  /** When set, a "none" choice (an optional piece) is offered with this name. */
  noneLabel?: string;
}

export function AvatarOptionGroup({
  label,
  options,
  value,
  onChange,
  noneLabel,
}: AvatarOptionGroupProps) {
  const headingId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const choices: { id: string | null; label: string; swatch?: string }[] = [
    ...(noneLabel ? [{ id: null, label: noneLabel }] : []),
    ...options,
  ];
  const selected = choices.findIndex((choice) => choice.id === value);
  const tabStop = selected === -1 ? 0 : selected;

  function move(from: number, key: string) {
    const last = choices.length - 1;
    let next: number;
    if (key === 'ArrowRight' || key === 'ArrowDown') next = from === last ? 0 : from + 1;
    else if (key === 'ArrowLeft' || key === 'ArrowUp') next = from === 0 ? last : from - 1;
    else if (key === 'Home') next = 0;
    else if (key === 'End') next = last;
    else return false;
    onChange(choices[next].id);
    refs.current[next]?.focus();
    return true;
  }

  return (
    <div className="avatar-group">
      <h3 id={headingId} className="avatar-group__title">
        {label}
      </h3>
      <div role="radiogroup" aria-labelledby={headingId} className="avatar-group__options">
        {choices.map((choice, index) => {
          const checked = index === selected;
          return (
            <button
              key={choice.id ?? 'none'}
              ref={(element) => {
                refs.current[index] = element;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={index === tabStop ? 0 : -1}
              className="avatar-option"
              data-checked={checked ? 'true' : 'false'}
              onClick={() => onChange(choice.id)}
              onKeyDown={(event) => {
                if (move(index, event.key)) event.preventDefault();
              }}
            >
              {choice.swatch && (
                <span
                  className="avatar-option__swatch"
                  style={{ backgroundColor: choice.swatch }}
                  aria-hidden="true"
                />
              )}
              <span className="avatar-option__name">{choice.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default AvatarOptionGroup;

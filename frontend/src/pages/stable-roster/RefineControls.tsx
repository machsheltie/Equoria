/**
 * RefineControls — the five filters, and nothing but them (Equoria-1sx3d.8;
 * Q-DESK-849 A), with the order and the search where Refine Roster holds them.
 *
 * Age and health are written out; breed, temperament and rider are drop-downs.
 * Each choice says how many horses it would leave. One that leaves none is
 * dimmed and still works, so the player can always see what to undo.
 */
import React from 'react';
import { horseSortOptions, type RosterChoices, type RosterFilterKey } from '@/lib/rosterOrder';
import type { RefineOption } from '@/lib/rosterRefine';

export interface RefineControlsProps {
  choices: RosterChoices;
  onChange: (choices: RosterChoices) => void;
  options: Record<RosterFilterKey, RefineOption[]>;
  /** Off until the horses are read: a count is then a dash, never 0. */
  isCounted: boolean;
  /** Portrait's order. The Ledger is sorted by its headings. */
  hasOrder: boolean;
  /** Phones only: a computer has the search in the utility row. */
  hasSearch: boolean;
  /** Riders are read on their own: still coming, failed, or in. */
  riders: { status: 'loading' | 'failed' | 'ready'; onRetry?: () => void };
  /** What stands under the last leaf's fields. */
  children?: React.ReactNode;
}

const horsesWord = (count: number) => (count === 1 ? 'horse' : 'horses');

interface FieldProps {
  label: string;
  value: string;
  options: { value: string; label: string; count?: number }[];
  onChange: (value: string) => void;
  /** Its words are short enough to stand beside its name on the board. */
  isShort?: boolean;
}

function RefineSelect({ label, value, options, onChange, isShort }: FieldProps) {
  const id = React.useId();
  return (
    <div className="refine-field" data-short={isShort || undefined}>
      <label className="horse-page-label" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        className="horse-page-field refine-field__box"
        value={value}
        data-chosen={(value !== '' && options[0].value === '') || undefined}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map(({ value: each, label: words, count }) => (
          <option key={each} value={each} data-none={count === 0 || undefined}>
            {count === undefined ? words : `${words} (${count.toLocaleString()})`}
          </option>
        ))}
      </select>
    </div>
  );
}

function RefineChoiceList({
  label,
  value,
  options,
  onChange,
  isCounted,
}: FieldProps & { options: RefineOption[]; isCounted: boolean }) {
  const id = React.useId();
  return (
    <fieldset className="refine-choices">
      <legend className="horse-page-label">{label}</legend>
      <div className="refine-choices__list">
        {options.map(({ value: each, label: words, count }, index) => {
          const countId = `${id}-${index}`;
          return (
            <label
              key={each}
              className="refine-choice"
              data-none={(isCounted && count === 0) || undefined}
            >
              <input
                type="radio"
                className="refine-choice__mark"
                name={id}
                value={each}
                checked={each === value}
                aria-describedby={countId}
                onChange={() => onChange(each)}
              />
              <span className="refine-choice__words">{words}</span>
              {/* Hidden from the name, so the choice is still "Under 3"; read after it. */}
              <span id={countId} className="refine-choice__count" aria-hidden="true">
                {isCounted ? (
                  <>
                    {count.toLocaleString()}{' '}
                    <span className="roster-spoken">{horsesWord(count)}</span>
                  </>
                ) : (
                  <>
                    <span aria-hidden="true">–</span>
                    <span className="roster-spoken">not counted yet</span>
                  </>
                )}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function RefineControls({
  choices,
  onChange,
  options,
  isCounted,
  hasOrder,
  hasSearch,
  riders,
  children,
}: RefineControlsProps) {
  const searchId = React.useId();
  const field = (key: RosterFilterKey) => ({
    value: choices.filters[key],
    onChange: (value: string) =>
      onChange({ ...choices, filters: { ...choices.filters, [key]: value } }),
  });
  /** A drop-down says each count in its words; with none yet, it leaves them out. */
  const listField = (key: RosterFilterKey) => ({
    ...field(key),
    options: options[key].map(({ value, label, count }) => ({
      value,
      label,
      count: isCounted ? count : undefined,
    })),
  });
  const choiceField = (key: RosterFilterKey) => ({
    ...field(key),
    options: options[key],
    isCounted,
  });

  return (
    <>
      <div className="refine-leaf refine-leaf--first">
        {hasSearch && (
          <div className="refine-field">
            <label className="horse-page-label" htmlFor={searchId}>
              Find a horse
            </label>
            <input
              id={searchId}
              type="search"
              className="horse-page-field refine-field__box"
              value={choices.search}
              onChange={(event) => onChange({ ...choices, search: event.target.value })}
            />
          </div>
        )}
        {hasOrder && (
          <RefineSelect
            label="Order"
            isShort
            value={choices.order}
            options={horseSortOptions}
            onChange={(order) => onChange({ ...choices, order })}
          />
        )}
        <RefineSelect label="Breed" {...listField('breed')} />
      </div>

      <div className="refine-leaf">
        <RefineChoiceList label="Age" {...choiceField('age')} />
        <RefineChoiceList label="Health and care" {...choiceField('health')} />
      </div>

      <div className="refine-leaf refine-leaf--flap">
        <RefineSelect label="Temperament" isShort {...listField('temperament')} />
        {riders.status === 'ready' ? (
          <RefineSelect label="Rider" isShort {...listField('rider')} />
        ) : (
          <div className="refine-field">
            <p className="horse-page-label">Rider</p>
            <p className="horse-page-quiet" role="status">
              {riders.status === 'loading'
                ? 'Fetching your riders…'
                : 'Your riders could not load.'}
            </p>
            {riders.status === 'failed' && riders.onRetry && (
              <button type="button" className="horse-page-button" onClick={riders.onRetry}>
                Try Again
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </>
  );
}

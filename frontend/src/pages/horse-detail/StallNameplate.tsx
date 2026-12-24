/**
 * StallNameplate: the brass plate on the stall door (Equoria-mz0at.12;
 * Q-DESK-922). The horse's name, then "Thoroughbred · 5 yrs · Stallion". The
 * owner has a pencil and writes the name on the plate itself; a visitor reads
 * whose horse it is. Health and other tags hang underneath.
 */

import React from 'react';
import { Pencil } from 'lucide-react';
import { horseAgeShort } from '@/lib/horseAgeWords';
import { horseNameMaxLength, isUnnamed } from '@/lib/horseNamePolicy';
import type { HorseRename } from './useHorseRename';
import '@/styles/horsePage.css';
import './HorseStall.css';

/** Past this many characters a name is lettered smaller, to fit in two lines. */
const longNameLength = 24;
/** Up to here a name may stand on one line of a phone's plate, beside the pencil. */
const oneLineLength = 12;

/**
 * How wide the longest word is, for the lettering to shrink until no word is
 * split: its letters, and how many of them are wide (m, w, and capitals after the
 * first letter). A hyphen ends a word, since a line may break after it.
 */
function longestWord(name: string) {
  const words = name.split(/\s+|(?<=-)/).map((word) => ({
    letters: [...word].length,
    wide: word.match(/[mwMW]|\B\p{Lu}/gu)?.length ?? 0,
  }));
  const width = ({ letters, wide }: (typeof words)[number]) => letters + wide;
  const { letters, wide } = words.reduce((a, b) => (width(b) > width(a) ? b : a));
  return { '--longest-word': Math.max(1, letters), '--wide-letters': wide } as React.CSSProperties;
}

interface StallNameplateProps {
  name: string;
  breed: string;
  sex: string;
  ageYears?: number;
  dateOfBirth?: string;
  /** Only when another player's horse is being visited. */
  ownerName?: string;
  /** null for a visitor: no pencil and no form. */
  rename: HorseRename | null;
  /** The tags. */
  children?: React.ReactNode;
}

/** The age as the plate shows it, and as a screen reader should say it. */
function ageOnPlate(ageYears: number | undefined, dateOfBirth: string | undefined) {
  const age = horseAgeShort(ageYears, dateOfBirth);
  if (age === '—') return null;
  // Three and over the age is a bare number; a younger horse's is already in words.
  if (!/^\d+$/.test(age)) return { shown: age, spoken: `aged ${age}` };
  if (age === '0') return { shown: 'under 1 yr', spoken: 'aged under 1' };
  return { shown: `${age} ${age === '1' ? 'yr' : 'yrs'}`, spoken: `aged ${age}` };
}

export function StallNameplate({
  name,
  breed,
  sex,
  ageYears,
  dateOfBirth,
  ownerName,
  rename,
  children,
}: StallNameplateProps) {
  const unnamed = isUnnamed(name);
  const editing = rename?.isEditing ?? false;
  const age = ageOnPlate(ageYears, dateOfBirth);
  const shownFacts = [breed, age?.shown, sex].filter(Boolean);
  const spokenFacts = [breed, age?.spoken, sex].filter(Boolean);

  return (
    <div className="stall-door">
      <div className={editing ? 'stall-nameplate stall-nameplate--editing' : 'stall-nameplate'}>
        {rename && editing ? (
          <RenameForm rename={rename} />
        ) : (
          <div className="stall-nameplate__heading">
            <h1
              className={[
                'stall-nameplate__name',
                name.length > longNameLength
                  ? 'stall-nameplate__name--long'
                  : name.length > oneLineLength && 'stall-nameplate__name--two-lines',
                unnamed && 'stall-nameplate__name--unnamed',
              ]
                .filter(Boolean)
                .join(' ')}
              style={longestWord(name)}
              data-testid={unnamed && rename ? 'horse-unnamed-title' : undefined}
            >
              {name}
            </h1>
            {rename && (
              <button
                ref={rename.pencilRef}
                type="button"
                className="horse-page-button horse-page-button--quiet stall-nameplate__pencil"
                aria-label={unnamed ? 'Name this horse' : 'Edit horse name'}
                onClick={rename.start}
              >
                <Pencil size={18} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
        {unnamed && rename && !editing && (
          <p className="stall-nameplate__invitation">
            She is waiting for a name — the pencil is yours whenever you are ready.
          </p>
        )}
        {shownFacts.length > 0 && (
          <>
            <p className="stall-nameplate__facts" aria-hidden="true">
              {shownFacts.join('\u00a0· ')}
            </p>
            <p className="horse-page-spoken">{spokenFacts.join(', ')}</p>
          </>
        )}
      </div>
      {ownerName && (
        <p className="stall-door__owner" data-testid="horse-owner-line">
          Owned by {ownerName}
        </p>
      )}
      {children && <div className="stall-door__tags">{children}</div>}
    </div>
  );
}

function RenameForm({ rename }: { rename: HorseRename }) {
  return (
    <form
      className="stall-nameplate__form"
      onSubmit={rename.submit}
      data-testid="horse-rename-form"
    >
      <input
        type="text"
        className="horse-page-field"
        value={rename.editName}
        onChange={(event) => rename.change(event.target.value)}
        autoFocus
        maxLength={horseNameMaxLength}
        aria-label="Horse name"
        aria-describedby={
          rename.error ? 'horse-rename-counter horse-rename-error' : 'horse-rename-counter'
        }
        aria-invalid={rename.error !== null}
      />
      <p id="horse-rename-counter" className="horse-page-quiet" data-testid="horse-rename-counter">
        {rename.charactersLeft} of {horseNameMaxLength} characters left
      </p>
      {rename.error && (
        <p
          id="horse-rename-error"
          className="horse-page-quiet horse-page-tone--danger"
          role="alert"
        >
          {rename.error}
        </p>
      )}
      <div className="stall-nameplate__buttons">
        <button
          type="submit"
          className="horse-page-button horse-page-button--primary"
          disabled={rename.isSaving}
          aria-busy={rename.isSaving}
        >
          {rename.isSaving ? 'Saving...' : 'Save'}
        </button>
        <button
          type="button"
          className="horse-page-button horse-page-button--quiet"
          onClick={rename.cancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

/**
 * StableHorseCard — one horse on the stable page (Equoria-7ho8q.6.5), from Stacey's
 * approved pictures (Q-DESK-1108 A): its name, breed, age and color, the horse in a
 * gold arch with at most one state on its foot, and how lately it was fed, groomed
 * and shod. A blue heart says it needs care of any kind, the vet included.
 *
 * The whole card is one link with nothing else to press in it. It stands in a
 * `stable-cards` list, which sets how many go across.
 *
 * No page uses it yet; Equoria-7ho8q.6.9 does.
 */
import { memo, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { HorseListItemDto } from '@/lib/api-client';
import { careMarks, type CareKind, type CareMark } from '@/lib/careMarks';
import { colorWithShade } from '@/lib/coatColor';
import { isBadHealth } from '@/lib/healthWords';
import { daysPerGameYear, horseAgeDays, horseAgeShort } from '@/lib/horseAgeWords';
import { isUnnamed } from '@/lib/horseNamePolicy';
import type { RosterTrainableHorse } from '@/lib/rosterStates';
import { isFemaleHorseSex, isMaleHorseSex } from '@/lib/utils';
import { horseNeedsCare } from '@/lib/utils/care-status-utils';
import { HorseArch } from './horseArch';
import { statePill, type StatePillKind } from './statePill';

const markLabels: Record<Exclude<CareKind, 'vetted'>, string> = {
  fed: 'Fed',
  groomed: 'Groomed',
  shod: 'Shod',
};

const needWords: Record<CareKind, string> = {
  fed: 'feed',
  groomed: 'grooming',
  shod: 'shoes',
  vetted: 'a vet visit',
};

/** "Fed today", "Groomed 2 days ago", "Not shod yet". */
function markWords(label: string, days: number | null): string {
  if (days === null) return `Not ${label.toLowerCase()} yet`;
  if (days === 0) return `${label} today`;
  return days === 1 ? `${label} yesterday` : `${label} ${days} days ago`;
}

/** A horse's age for the card and aloud; a newborn's in days. Null when not known. */
function ageWords(horse: HorseListItemDto, now: number) {
  const today = new Date(now);
  const days = horseAgeDays(horse.dateOfBirth, today);
  // The years are the server's, from when it sent the list: a foal may have turned one since.
  const years = horse.ageYears || Math.floor((days ?? 0) / daysPerGameYear);
  if (years > 0)
    return { shown: `${years}y`, spoken: `${years} ${years === 1 ? 'year' : 'years'}` };
  if (days === null) return null;
  const words = horseAgeShort(years, horse.dateOfBirth, today);
  return { shown: words, spoken: words };
}

/** About how wide a name is, in letters' heights, so it can be sized to its card. */
function nameWidth(name: string): number {
  let width = 0;
  for (const letter of name) {
    if (/[mw]/i.test(letter)) width += 1.08;
    else if (/[\p{Lu}\d]/u.test(letter)) width += 0.8;
    else width += /[ijlt'’ .-]/.test(letter) ? 0.38 : 0.65;
  }
  return Math.round(width * 100) / 100;
}

const pillIcons: Record<StatePillKind, ReactNode> = {
  foal: (
    <path d="M10.7 7.5C6.5 9.5 4.7 12.5 5 16c.3 3.5 3 5.8 6.8 5.8 4 0 7-2.5 7-6.2 0-3-1.6-5.3-4.4-8M12.5 2.1a2.9 2.9 0 1 0 0 5.8 2.9 2.9 0 0 0 0-5.8M8 16.5c.8-1.5 2.4-1.9 3.6-1 .3-1.8 1.3-3 3.3-3.3.6 3.5-.2 7.3-3.2 7.3-2 0-3.5-1.2-3.7-3z" />
  ),
  request: <path d="M3 5.5h18v13H3zM3.5 6.5l8.5 7 8.5-7" />,
  train: <path d="M4 4.5V20M20 4.5V20M4 8l16 9M20 8 4 17" />,
  stud: <path d="M14 10a5.6 5.6 0 1 0 0 8 5.6 5.6 0 0 0 0-8l6-6M15 4h5v5" />,
  rest: <path d="M20 14.7A8.5 8.5 0 0 1 9.3 4a8.5 8.5 0 1 0 10.7 10.7z" />,
  retired: <path d="M12 3c.6 5.5 3 8.4 9 9-6 .6-8.4 3.5-9 9-.6-5.5-3-8.4-9-9 6-.6 8.4-3.5 9-9z" />,
};

function SexSign({ sex }: { sex: string }) {
  const female = isFemaleHorseSex(sex);
  if (!female && !isMaleHorseSex(sex)) return null;
  return (
    <svg className="stable-card__sex" viewBox="0 0 20 22">
      <path
        d={
          female
            ? 'M10 1.7a5.3 5.3 0 1 0 0 10.6 5.3 5.3 0 0 0 0-10.6M10 12.3V21M6.3 17h7.4'
            : 'M8 7.8a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11M12 9.3l6-6M13 3h5.2v5.2'
        }
      />
    </svg>
  );
}

function Mark({ mark, label }: { mark: CareMark; label: string }) {
  return (
    <span className="stable-card__mark" data-kind={mark.kind}>
      <span className="stable-card__label">{label}</span>
      <span
        className="stable-card__dots"
        data-dots={mark.dots}
        style={{ '--dots': mark.dots } as CSSProperties}
      >
        {mark.dots > 0 && <span className="stable-card__lit" />}
      </span>
    </span>
  );
}

export interface StableHorseCardProps {
  horse: HorseListItemDto;
  /** The horse's own row of GET /training/trainable; left out until it is known. */
  trainable?: RosterTrainableHorse;
  /**
   * The moment to count days from. A card is drawn again only when what it is given
   * changes, so the page gives every card one moment and moves it on as days pass.
   */
  now: number;
}

export const StableHorseCard = memo(function StableHorseCard({
  horse,
  trainable,
  now,
}: StableHorseCardProps) {
  const marks = careMarks(horse, now);
  const shownMarks = marks.flatMap((mark) =>
    mark.kind === 'vetted' ? [] : [{ mark, label: markLabels[mark.kind] }]
  );
  const pill = statePill(horse, trainable, now);
  const age = ageWords(horse, now);
  const breed = horse.breed?.name;
  const colorName = horse.phenotype?.colorName;
  const color = colorName ? colorWithShade(colorName, horse.phenotype?.shade) : null;
  const needsCare = horseNeedsCare(horse, now);
  const needs = marks.filter((mark) => mark.isDue).map((mark) => needWords[mark.kind]);
  const isWinner = horse.hasChampionship === true;
  const marksId = `stable-card-${horse.id}-marks`;

  const spoken = [
    horse.name,
    horse.sex?.toLowerCase(),
    age?.spoken,
    breed,
    color,
    isWinner && 'Show winner',
    pill?.spoken,
    needsCare && isBadHealth(horse.displayedHealth) && 'Bad health',
    needs.length > 0 && `needs ${needs.join(', ')}`,
  ].filter(Boolean);

  return (
    <Link
      to={`/horses/${horse.id}`}
      className={isWinner ? 'stable-card stable-card--winner' : 'stable-card'}
      data-testid="horse-card"
      aria-describedby={shownMarks.length > 0 ? marksId : undefined}
    >
      <span className="stable-card__spoken">{spoken.join(', ')}</span>
      {shownMarks.length > 0 && (
        <span id={marksId} className="stable-card__spoken" aria-hidden="true">
          {shownMarks.map(({ mark, label }) => `${markWords(label, mark.days)}.`).join(' ')}
        </span>
      )}

      <span className="stable-card__title" aria-hidden="true">
        <span
          className="stable-card__name"
          data-unnamed={isUnnamed(horse.name) || undefined}
          style={{ '--name-width': nameWidth(horse.name) } as CSSProperties}
        >
          {horse.name}
        </span>
        <SexSign sex={horse.sex} />
      </span>
      <span className="stable-card__facts" aria-hidden="true">
        <span>{[breed, age?.shown].filter(Boolean).join(' · ')}</span>
        <span className="stable-card__color">
          <span>{color}</span>
          {needsCare && (
            <svg className="stable-card__heart" viewBox="0 0 24 24">
              <path d="M12 20.8C5.8 16 2.5 12.8 2.5 8.7c0-3 2.2-5 4.8-5 1.9 0 3.7 1 4.7 2.9 1-1.9 2.8-2.9 4.7-2.9 2.6 0 4.8 2 4.8 5 0 4.1-3.3 7.3-9.5 12.1z" />
            </svg>
          )}
        </span>
      </span>

      <span className="stable-card__frame" aria-hidden="true">
        <HorseArch horse={horse} className="stable-card__arch" />
        {/* data-long: "Foaling Imminent" and "Request Waiting", drawn smaller */}
        {pill && (
          <span
            className="stable-card__pill"
            data-kind={pill.kind}
            data-long={pill.words.length > 14 || undefined}
          >
            <svg viewBox="0 0 24 24">{pillIcons[pill.kind]}</svg>
            {pill.words}
          </span>
        )}
      </span>

      {shownMarks.length > 0 ? (
        <span className="stable-card__marks" aria-hidden="true">
          {shownMarks.map(({ mark, label }) => (
            <Mark key={mark.kind} mark={mark} label={label} />
          ))}
        </span>
      ) : (
        <span className="stable-card__quiet" aria-hidden="true" />
      )}
    </Link>
  );
});

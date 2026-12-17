/**
 * PrestigeSection — the horse's honours on its page (Equoria-2eylq, owner
 * ruling Q-DESK-850 A): the Prestige it has earned, what each kind of
 * competition added, and the shows that earned it, newest first. No rank (ranks
 * do not exist yet, Equoria-jyf8c.1) and no breeder or earlier-owner story
 * (Q-DESK-852 C). Owner only: the page never mounts it for a visitor.
 *
 * Reads as a short passage of honours, not a metrics card: one sentence-sized
 * total, the types it came from, then the roll of shows. Authored CSS in
 * PrestigeSection.css.
 */

import { formatDate } from '@/lib/formatDate';
import { competitionDisciplineLabel } from '@/lib/utils/training-utils';
import { useHorsePrestige } from '@/lib/api/horsePrestige';
import './PrestigeSection.css';

function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) {
    return `${n}th`;
  }
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
}

/** A conformation or parade show is its own kind; a ridden show is its discipline. */
function typeLabel(showType: string, discipline: string): string {
  return showType === 'conformation' || showType === 'parade'
    ? competitionDisciplineLabel(showType)
    : competitionDisciplineLabel(discipline);
}

export default function PrestigeSection({ horseId }: { horseId: number }) {
  const { data, isPending, isError, refetch, isFetching } = useHorsePrestige(horseId);

  if (isPending) {
    return (
      <p className="prestige-honours__message" role="status">
        Loading Prestige…
      </p>
    );
  }

  if (isError) {
    return (
      <div className="prestige-honours__message" role="alert">
        <p>This horse&rsquo;s Prestige could not be loaded.</p>
        <button
          type="button"
          className="prestige-honours__button"
          onClick={() => refetch()}
          disabled={isFetching}
        >
          Try again
        </button>
      </div>
    );
  }

  if (data.total === 0 && data.shows.length === 0) {
    return (
      <section className="prestige-honours" aria-labelledby="prestige-honours-title">
        <h3 id="prestige-honours-title" className="prestige-honours__title">
          Prestige
        </h3>
        <p className="prestige-honours__empty">
          No Prestige earned yet. It comes from placing in shows with a full field.
        </p>
      </section>
    );
  }

  return (
    <section className="prestige-honours" aria-labelledby="prestige-honours-title">
      <h3 id="prestige-honours-title" className="prestige-honours__title">
        Prestige
      </h3>
      <p className="prestige-honours__total">
        <span className="prestige-honours__figure">{data.total}</span> Prestige earned in all
      </p>
      {data.byType.length > 0 && (
        <ul className="prestige-honours__types" aria-label="Prestige by competition type">
          {data.byType.map((t) => (
            <li key={`${t.showType}:${t.discipline}`}>
              <span className="prestige-honours__type">{typeLabel(t.showType, t.discipline)}</span>{' '}
              <span className="prestige-honours__amount">{t.prestige}</span>
            </li>
          ))}
        </ul>
      )}
      <h4 className="prestige-honours__subtitle">Earned at</h4>
      <ol className="prestige-honours__roll" aria-label="Shows that earned Prestige">
        {data.shows.map((s) => (
          <li key={s.showId} className="prestige-honours__show">
            <span className="prestige-honours__date">
              {formatDate(s.settledAt, undefined, '—')}
            </span>
            <span className="prestige-honours__name">{s.showName ?? '—'}</span>
            <span className="prestige-honours__kind">
              {typeLabel(s.showType, s.discipline)}, {ordinal(s.placement)}
            </span>
            <span className="prestige-honours__earned">+{s.prestigeAwarded}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * PrestigeSection — the horse's honours on its page (Equoria-2eylq, owner
 * ruling Q-DESK-850 A): the Prestige it has earned, what each kind of
 * competition added, the titles it has won (Equoria-jyf8c.9) and the shows that
 * earned it, newest first. No rank (Equoria-jyf8c.6) and no breeder or
 * earlier-owner story (Q-DESK-852 C). Visitors see it too (Q-DESK-918 B).
 *
 * Reads as a short passage of honours, not a metrics card: one sentence-sized
 * total, the types it came from, then the rolls of titles and shows. Authored
 * CSS in PrestigeSection.css.
 */

import { formatDate } from '@/lib/formatDate';
import { prestigeTypeLabel, titleShowWords, titleWords } from '@/lib/utils/prestigeWords';
import { useHorsePrestige, type HorsePrestigeRecord } from '@/lib/api/horsePrestige';
import './PrestigeSection.css';

function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) {
    return `${n}th`;
  }
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
}

const amount = (points: number) => points.toLocaleString('en-US');

/**
 * One line for each kind of competition, in the order sent. The server lists Parades by riding
 * discipline; to players they are one kind.
 */
function linesByType({ byType }: HorsePrestigeRecord) {
  const lines = new Map<string, number>();
  for (const type of byType) {
    const label = prestigeTypeLabel(type);
    lines.set(label, (lines.get(label) ?? 0) + type.prestige);
  }
  return [...lines].map(([label, prestige]) => ({ label, prestige }));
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

  const types = linesByType(data);
  const titles = data.titles ?? [];
  return (
    <section className="prestige-honours" aria-labelledby="prestige-honours-title">
      <h3 id="prestige-honours-title" className="prestige-honours__title">
        Prestige
      </h3>
      <p className="prestige-honours__total">
        <span className="prestige-honours__figure">{amount(data.total)}</span> Prestige earned in
        all
      </p>
      {types.length > 0 && (
        <ul className="prestige-honours__types" aria-label="Prestige by competition type">
          {types.map(({ label, prestige }) => (
            <li key={label}>
              <span className="prestige-honours__type">{label}</span>{' '}
              <span className="prestige-honours__amount">{amount(prestige)}</span>
            </li>
          ))}
        </ul>
      )}
      {titles.length > 0 && (
        <>
          <h4 className="prestige-honours__subtitle">Titles won</h4>
          <ol className="prestige-honours__roll" aria-label="Titles won">
            {titles.map((title) => (
              <li key={title.showId} className="prestige-honours__show">
                <span className="prestige-honours__date">
                  {formatDate(title.awardedAt, undefined, '—')}
                </span>
                <span className="prestige-honours__name">{titleWords(title)}</span>
                <span className="prestige-honours__kind">{titleShowWords(title)}</span>
                <span className="prestige-honours__earned">+{amount(title.prestigeAwarded)}</span>
              </li>
            ))}
          </ol>
        </>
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
              {prestigeTypeLabel(s)}, {ordinal(s.placement)}
            </span>
            <span className="prestige-honours__earned">+{amount(s.prestigeAwarded)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

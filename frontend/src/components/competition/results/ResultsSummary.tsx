/**
 * The summary block of CompetitionResultsModal (Equoria-a1thh): the discipline,
 * date and participant line, and the prize-pool distribution. Presentational
 * only.
 */

import { Trophy, Calendar, Users } from 'lucide-react';
import Currency from '@/components/ui/Currency';
import { formatDate } from '@/lib/formatDate';
import { competitionDisciplineLabel } from '@/lib/utils/training-utils';
import type { CompetitionResults } from '@/lib/api/competitionResults';
import '@/styles/conformationShows.css';

interface ResultsSummaryProps {
  results: CompetitionResults | null;
}

export default function ResultsSummary({ results }: ResultsSummaryProps) {
  // Fewer than three horses in a conformation show share its whole pool, so the usual
  // 50/30/20 would be untrue beside what they were paid.
  const namesShares =
    results?.showType !== 'conformation' || typeof results.prizeDistribution?.third === 'number';

  return (
    <>
      {/* Subtitle row: discipline, date, participants */}
      <div className="flex items-center gap-4 flex-wrap -mt-2">
        <span
          className="inline-block px-3 py-1 bg-[rgba(37,99,235,0.1)] text-blue-400 text-sm font-medium rounded-full border border-blue-500/30"
          data-testid="competition-discipline"
        >
          {results?.discipline ? competitionDisciplineLabel(results.discipline) : '—'}
        </span>
        <div className="flex items-center text-sm text-slate-400" data-testid="competition-date">
          <Calendar className="h-4 w-4 mr-1" aria-hidden="true" />
          {results?.date ? formatDate(results.date) : '—'}
        </div>
        {/* The count is read from the results, so there is none until they are in. */}
        {!results?.resultsPending && (
          <div className="flex items-center text-sm text-slate-400">
            <Users className="h-4 w-4 mr-1" aria-hidden="true" />
            <span data-testid="total-participants">{results?.totalParticipants || 0}</span>
            <span className="ml-1">participants</span>
          </div>
        )}
      </div>

      {/* Prize Distribution */}
      {/* Shows that pay no prize money (free conformation shows) have no pool to show. */}
      {results && results.prizePool !== null && (
        <div
          className="bg-[var(--alpha-gold-primary-10)] border border-amber-500/20 rounded-lg p-4"
          data-testid="prize-distribution"
        >
          <div className="flex items-center mb-3">
            <Trophy className="h-5 w-5 text-amber-500 mr-2" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[rgb(220,235,255)]">
              Prize Pool: <Currency amount={results.prizePool} />
            </h3>
          </div>
          {!results.prizeDistribution && (
            <p className="results-class-shares">
              Each class shares out the entry fees of its own horses.
            </p>
          )}
          {results.prizeDistribution && (
            <div className="grid grid-cols-3 gap-4">
              <div className="text-center" data-testid="prize-1st">
                <div className="text-lg font-bold text-amber-400">1st</div>
                {namesShares && <div className="text-sm text-slate-400">50%</div>}
                <div className="font-semibold text-[rgb(220,235,255)]">
                  <Currency amount={results.prizeDistribution.first ?? Number.NaN} />
                </div>
              </div>
              <div className="text-center" data-testid="prize-2nd">
                <div className="text-lg font-bold text-slate-400">2nd</div>
                {namesShares && <div className="text-sm text-slate-400">30%</div>}
                <div className="font-semibold text-[rgb(220,235,255)]">
                  <Currency amount={results.prizeDistribution.second ?? Number.NaN} />
                </div>
              </div>
              <div className="text-center" data-testid="prize-3rd">
                <div className="text-lg font-bold text-orange-600">3rd</div>
                {namesShares && <div className="text-sm text-slate-400">20%</div>}
                <div className="font-semibold text-orange-600">
                  <Currency amount={results.prizeDistribution.third ?? Number.NaN} />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}

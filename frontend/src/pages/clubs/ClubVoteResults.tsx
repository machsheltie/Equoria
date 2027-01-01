/**
 * ClubVoteResults (Equoria-wy2jn): a club's finished President votes, one line per month, newest
 * first. It names the winner and the winner's votes; nothing says how any member voted.
 */

import React, { useRef } from 'react';
import { SectionLoading } from '@/components/ui/state';
import { useClubVoteResults } from '@/hooks/api/useClubs';
import type { PresidentVoteResult } from '@/lib/api/clubs';
import { ClubQueryError } from './ClubQueryError';
import { ClubsMore } from './ClubsMore';
import { voteMonth } from './clubVoteDates';

function outcomeLine(
  { winnerName, votes, runoff, presidentStayed }: PresidentVoteResult,
  clubName: string
) {
  if (winnerName === null) {
    const why = runoff ? 'Nobody was left in the run-off' : 'No votes';
    if (presidentStayed === false) return `${why}, so nobody was elected.`;
    return `${why}, so the president of ${clubName} stayed.`;
  }
  const won = runoff ? `${winnerName} won the run-off` : `${winnerName} won`;
  if (votes === null) return `${won}.`;
  return `${won} with ${votes} ${votes === 1 ? 'vote' : 'votes'}.`;
}

export const ClubVoteResults: React.FC<{ clubId: number; clubName: string }> = ({
  clubId,
  clubName,
}) => {
  const query = useClubVoteResults(clubId);
  const results = query.data?.results;
  const listRef = useRef<HTMLUListElement>(null);

  return (
    <div className="mt-3" data-testid={`club-${clubId}-past-votes`}>
      <h4 className="text-xs text-role-muted mb-1">Past President votes</h4>
      {!results && query.isError ? (
        <ClubQueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : !results ? (
        <SectionLoading label={`Loading past votes in ${clubName}`} minHeight="48px" />
      ) : results.length === 0 ? (
        <p className="text-xs text-role-muted">No President vote has finished yet.</p>
      ) : (
        <>
          <ul ref={listRef} className="divide-y divide-[var(--glass-border)]">
            {results.map((result) => (
              <li
                key={result.electionId}
                tabIndex={-1}
                data-entry-id={result.electionId}
                className="flex flex-wrap gap-x-3 py-2 text-xs"
              >
                <span className="text-role-muted w-28 flex-shrink-0">
                  {voteMonth(result.month)}
                </span>
                <span className="text-role-secondary flex-1 min-w-[12rem] break-words">
                  {outcomeLine(result, clubName)}
                </span>
              </li>
            ))}
          </ul>
          <ClubsMore
            hasMore={query.hasNextPage}
            failed={query.isFetchNextPageError}
            error={query.error}
            pending={query.isFetchingNextPage}
            onMore={() => query.fetchNextPage()}
            idsByPage={query.data?.idsByPage ?? []}
            listRef={listRef}
            noun="past votes"
            testId={`club-${clubId}-past-votes-more`}
          />
        </>
      )}
    </div>
  );
};

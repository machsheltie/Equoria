/**
 * ClubElectionsSection (extracted from ClubsPage — ClubsPage split under Equoria-m0ye2)
 *
 * For a single club: the running President vote, then the past ones (Equoria-wy2jn). The game
 * opens each vote itself, so there is nothing here to start one (Q-DESK-1002); with none open the
 * section says when the next one opens. Loading, a failed fetch (error with retry) and a
 * successful empty list are three different states (Equoria-1rsb7).
 */

import React from 'react';
import { useClubElections } from '@/hooks/api/useClubs';
import { SectionLoading } from '@/components/ui/state';
import { ElectionCard } from './ElectionCard';
import { ClubQueryError } from './ClubQueryError';
import { ClubVoteResults } from './ClubVoteResults';
import { nextVoteDay } from './clubVoteDates';

export const ClubElectionsSection: React.FC<{
  clubId: number;
  clubName: string;
  isMember: boolean;
}> = ({ clubId, clubName, isMember }) => {
  const query = useClubElections(clubId);

  // One vote runs per club at a time and the list is newest first, so the running one is on the
  // first page. A background refetch that fails keeps what is already on screen.
  const active = query.data?.elections.filter((e) => e.status !== 'closed');

  return (
    <div className="mb-6">
      <h3 className="text-xs text-role-secondary mb-2 font-medium break-words">{clubName}</h3>
      {!active && query.isError ? (
        <ClubQueryError error={query.error} onRetry={() => void query.refetch()} />
      ) : !active ? (
        <SectionLoading label={`Loading elections in ${clubName}`} minHeight="48px" />
      ) : active.length === 0 ? (
        <p className="text-xs text-role-muted">The next President vote opens on {nextVoteDay()}.</p>
      ) : (
        active.map((election) => (
          <ElectionCard key={election.id} election={election} isMember={isMember} />
        ))
      )}
      <ClubVoteResults clubId={clubId} clubName={clubName} />
    </div>
  );
};

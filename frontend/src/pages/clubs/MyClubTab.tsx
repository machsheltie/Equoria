/**
 * MyClubTab (extracted from ClubsPage — ClubsPage split under Equoria-m0ye2)
 *
 * The "My Club" tab: the player's memberships, active elections per joined
 * club, the largest clubs by members (the club board ranked
 * by wins is on the Leaderboards page), and the transfer-leadership modal
 * (president only).
 *
 * Migrated to canonical primitives (Equoria-o5hub community lane):
 * Surface panels, EmptyState, role-token colors. Nothing here founds a club:
 * only the Owner creates them, in the Steward's Office (Equoria-nsgsk).
 */

import React, { useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Crown, Vote, BarChart3, Trophy, ArrowRightLeft, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Surface } from '@/components/ui/Surface';
import EmptyState from '@/components/ui/EmptyState';
import { ErrorState, SectionLoading } from '@/components/ui/state';
import { userMessageFor } from '@/lib/http/userMessage';
import { clubParadeKey, useClubs, useMyClubs } from '@/hooks/api/useClubs';
import { forgetRefusal } from '@/hooks/api/useUnseenSuccess';
import { ClubsMore } from './ClubsMore';
import type { ClubMembership } from '@/lib/api-client';
import type { ClubParadeInput } from '@/lib/api/clubs';
import { clubIcon } from './constants';
import { noPresidentYet } from './clubMessages';
import { ClubElectionsSection } from './ClubElectionsSection';
import { TransferLeadershipModal } from './TransferLeadershipModal';
import { ClubParadeForm } from './ClubParadeForm';
import './ClubsByMembers.css';

/** A failed club query: class-mapped copy, with a retry only where retrying can help. */
const MyClubsError: React.FC<{ error: unknown; onRetry: () => void }> = ({ error, onRetry }) => {
  const { title, message, retryable } = userMessageFor(error);
  return (
    <ErrorState
      title={title}
      message={message}
      retry={retryable ? { label: 'Try Again', onClick: onRetry } : undefined}
    />
  );
};

export const MyClubTab: React.FC = () => {
  const myClubsQuery = useMyClubs();
  const myMemberships = myClubsQuery.data?.memberships ?? [];
  // Same query as the page header's count (shared cache entry, one request).
  const allClubsQuery = useClubs();
  const allClubs = allClubsQuery.data?.clubs ?? [];

  const [transferMembership, setTransferMembership] = useState<ClubMembership | null>(null);
  // The club whose Parade form is open (president only).
  const [paradeClubId, setParadeClubId] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  /** Opens that club's Parade form, or shuts it if it is the open one. */
  const toggleParade = (clubId: number) => {
    // The form being put away takes the refusal it showed with it (Equoria-6ntwu).
    if (paradeClubId !== null)
      forgetRefusal<ClubParadeInput>(
        queryClient,
        clubParadeKey,
        (sent) => sent.clubId === paradeClubId
      );
    setParadeClubId(paradeClubId === clubId ? null : clubId);
  };

  // Gather all clubIds the user is in
  const myClubIds = new Set(myMemberships.map((m) => m.club.id));

  return (
    <div data-testid="my-club-tab">
      {/* My Memberships — LOADING → ERROR → EMPTY → data (§1) */}
      {myClubsQuery.isPending ? (
        <SectionLoading label="Loading your clubs" minHeight="96px" />
      ) : myClubsQuery.isError && !myClubsQuery.data ? (
        <MyClubsError error={myClubsQuery.error} onRetry={() => myClubsQuery.refetch()} />
      ) : myMemberships.length > 0 ? (
        <div className="mb-8">
          <h2 className="text-sm font-semibold text-role-secondary uppercase tracking-wide mb-4 flex items-center gap-2">
            <Crown className="w-4 h-4" aria-hidden="true" />
            My Clubs
          </h2>
          <div ref={listRef} className="space-y-3">
            {myMemberships.map((m) => (
              <div key={m.id} tabIndex={-1} data-entry-id={m.id}>
                <Surface
                  variant="panel"
                  className="flex flex-wrap items-center gap-3"
                  data-testid={`my-club-${m.club.id}`}
                >
                  <span className="text-xl" aria-hidden="true">
                    {clubIcon(m.club)}
                  </span>
                  <div className="my-club-name">
                    <div className="text-sm font-medium text-role-primary break-words">
                      {m.club.name}
                    </div>
                    <div className="text-xs text-role-muted capitalize">{m.role}</div>
                    {!m.club.leader && (
                      <div className="text-xs text-role-muted break-words">{noPresidentYet}</div>
                    )}
                  </div>
                  {m.role === 'president' && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="my-club-president-action my-club-parade-action"
                      onClick={() => toggleParade(m.club.id)}
                      aria-expanded={paradeClubId === m.club.id}
                      data-testid={`club-parade-toggle-${m.club.id}`}
                    >
                      <Sparkles className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                      Hold a Parade
                    </Button>
                  )}
                  {m.role === 'president' && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="my-club-president-action"
                      onClick={() => setTransferMembership(m)}
                      data-testid={`transfer-leadership-btn-${m.club.id}`}
                      title="Transfer Leadership"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5 mr-1" />
                      Transfer
                    </Button>
                  )}
                </Surface>
                {paradeClubId === m.club.id && (
                  <ClubParadeForm membership={m} onClose={() => setParadeClubId(null)} />
                )}
              </div>
            ))}
          </div>
          <ClubsMore
            hasMore={myClubsQuery.hasNextPage}
            failed={myClubsQuery.isFetchNextPageError}
            error={myClubsQuery.error}
            pending={myClubsQuery.isFetchingNextPage}
            onMore={() => myClubsQuery.fetchNextPage()}
            idsByPage={myClubsQuery.data?.idsByPage ?? []}
            listRef={listRef}
            noun="of your clubs"
            testId="my-clubs-more"
          />
        </div>
      ) : (
        <div className="mb-8">
          <EmptyState
            variant="first-use"
            icon={<Crown className="h-8 w-8 text-[var(--gold-400)]" aria-hidden="true" />}
            title="Club Governance"
            description="You haven't joined a club yet. Pick one from the club lists."
          />
        </div>
      )}

      {/* Active Elections for each joined club */}
      {myMemberships.length > 0 && (
        <div className="mb-8">
          <h2 className="text-sm font-semibold text-role-secondary uppercase tracking-wide mb-4 flex items-center gap-2">
            <Vote className="w-4 h-4" aria-hidden="true" />
            Elections
          </h2>
          {myMemberships.map((m) => (
            <ClubElectionsSection
              key={m.id}
              clubId={m.club.id}
              clubName={m.club.name}
              isMember={myClubIds.has(m.club.id)}
            />
          ))}
        </div>
      )}

      {/* The largest clubs. */}
      <div>
        <h2 className="text-sm font-semibold text-role-secondary uppercase tracking-wide mb-4 flex items-center gap-2">
          <BarChart3 className="w-4 h-4" aria-hidden="true" />
          Clubs by members
        </h2>
        <Link className="clubs-by-wins-link" to="/leaderboards?category=club-wins">
          See clubs ranked by wins
        </Link>
        {allClubsQuery.isPending ? (
          <SectionLoading label="Loading clubs by members" minHeight="96px" />
        ) : allClubsQuery.isError ? (
          <MyClubsError error={allClubsQuery.error} onRetry={() => allClubsQuery.refetch()} />
        ) : allClubs.length === 0 ? (
          <EmptyState
            variant="first-use"
            icon={<BarChart3 className="h-8 w-8 text-[var(--gold-400)]" aria-hidden="true" />}
            title="No clubs yet"
            description="This list fills in as clubs are founded and members join."
          />
        ) : (
          <div className="space-y-2">
            {[...allClubs]
              .sort((a, b) => b.memberCount - a.memberCount)
              .slice(0, 5)
              .map((club, idx) => (
                <Surface
                  key={club.id}
                  variant="panel"
                  className="flex items-center gap-3"
                  data-testid={`leaderboard-row-${club.id}`}
                >
                  <span className="w-6 text-center text-sm font-bold text-role-muted">
                    {idx + 1}
                  </span>
                  <span className="text-lg" aria-hidden="true">
                    {clubIcon(club)}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-role-primary break-words">
                      {club.name}
                    </div>
                    <div className="text-xs text-role-muted break-words">
                      {club.leader?.username ?? 'No president yet'} · {club.memberCount}{' '}
                      {club.memberCount === 1 ? 'member' : 'members'}
                    </div>
                  </div>
                  {idx === 0 && (
                    <Trophy className="w-4 h-4 text-[var(--gold-400)]" aria-hidden="true" />
                  )}
                </Surface>
              ))}
          </div>
        )}
      </div>

      {/* Transfer Leadership modal — rendered only for the president of a club */}
      {transferMembership && (
        <TransferLeadershipModal
          membership={transferMembership}
          onClose={() => setTransferMembership(null)}
        />
      )}
    </div>
  );
};

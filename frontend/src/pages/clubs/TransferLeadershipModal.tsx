/**
 * TransferLeadershipModal (extracted from ClubsPage — ClubsPage split under Equoria-m0ye2)
 *
 * President-only modal to transfer club leadership to another member. Loads
 * the club's members a page at a time (Equoria-1g867), excludes the current
 * president, and drives the transfer mutation with success / error states.
 * Members once loaded stay through a failed read, which says so in words.
 *
 * Migrated to GameDialog (canonical dialog base, DECISIONS.md §8) under the
 * Equoria-o5hub community lane — replaces the page-local fixed-inset overlay
 * and its nested backdrop-blur. Form control + states use the canonical
 * Select / InlineError / role tokens.
 */

import { actionMessageFor } from '@/lib/http/actionMessage';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  GameDialog,
  GameDialogContent,
  GameDialogHeader,
  GameDialogTitle,
  GameDialogDescription,
} from '@/components/ui/game';
import { Select } from '@/components/ui/form';
import { InlineError, SectionLoading } from '@/components/ui/state';
import { usePagedReads } from '@/hooks/api/pagedReads';
import { clubKey, useClub, useTransferLeadership } from '@/hooks/api/useClubs';
import type { ClubMembership } from '@/lib/api-client';
import type { ApiError } from '@/lib/http/types';
import { ClubQueryError } from './ClubQueryError';
import { ClubsMore } from './ClubsMore';

export const TransferLeadershipModal: React.FC<{
  membership: ClubMembership;
  onClose: () => void;
}> = ({ membership, onClose }) => {
  const clubQuery = useClub(membership.club.id);
  const { data: clubData } = clubQuery;
  const { rereadFailure, waiting, readOn } = usePagedReads(clubQuery, clubKey(membership.club.id));
  // The query keeps the last error while it loads again: a failure is told once a read is over.
  const isIdle = !clubQuery.isFetching;
  const selectRef = useRef<HTMLSelectElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const transferLeadership = useTransferLeadership();
  const [chosen, setChosen] = useState<{ id: string; username: string } | null>(null);
  // The member the server refused as not on its list: they have not necessarily left the club.
  const [unlistedId, setUnlistedId] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Members of the club excluding the current president
  const otherMembers = (clubData?.club?.members ?? []).filter(
    (m) => m.user.id !== membership.club.leader?.id
  );
  const isChosen = otherMembers.some((m) => m.user.id === chosen?.id);
  /** What the list has to say by itself: that who was chosen is gone, or that more members came. */
  const listWords =
    clubData && chosen && !isChosen
      ? // With pages unread, or a refusal that says only "not listed", they may still be a member.
        `${chosen.username} ${clubQuery.hasNextPage || chosen.id === unlistedId ? 'is no longer on this list' : 'has left the club'}.`
      : clubData && clubData.idsByPage.length > 1
        ? `${otherMembers.length} ${otherMembers.length === 1 ? 'member' : 'members'} shown.`
        : '';

  // The button pressed can go with the list, or before it comes: the keyboard stays in the window.
  const hasList = clubData !== undefined;
  const hasChoice = hasList && (otherMembers.length > 0 || clubQuery.hasNextPage);
  const had = useRef({ list: hasList, choice: hasChoice });
  useEffect(() => {
    const active = document.activeElement;
    if (hasList && active === bodyRef.current) selectRef.current?.focus();
    const wentAway = (had.current.list && !hasList) || (had.current.choice && !hasChoice);
    if (wentAway && active === document.body) bodyRef.current?.focus();
    had.current = { list: hasList, choice: hasChoice };
  }, [hasList, hasChoice]);

  const handleTransfer = async () => {
    if (!chosen || !isChosen) return;
    setErrorMsg('');
    try {
      await transferLeadership.mutateAsync({
        clubId: membership.club.id,
        newPresidentId: chosen.id,
      });
      setSuccessMsg('Leadership transferred successfully.');
    } catch (err: unknown) {
      const { statusCode, code } = err as Partial<ApiError>;
      if (code === 'memberNotListed') setUnlistedId(chosen.id);
      // The member or the club has changed since the list was read.
      if (statusCode === 404 || statusCode === 409) void clubQuery.refetch();
      const couldNot = "Leadership couldn't be transferred to that member.";
      setErrorMsg(
        actionMessageFor(err, {
          400: couldNot,
          403: "Only the club's president can transfer leadership.",
          404: couldNot,
          409: couldNot,
        })
      );
    }
  };

  return (
    <GameDialog open onOpenChange={(open) => !open && onClose()}>
      <GameDialogContent size="sm" data-testid="transfer-leadership-modal">
        <GameDialogHeader>
          <GameDialogTitle className="flex items-center gap-2 text-base">
            <ArrowRightLeft className="w-4 h-4" aria-hidden="true" />
            Transfer Leadership
          </GameDialogTitle>
          <GameDialogDescription>
            Select a member to become the new president of{' '}
            <span className="text-role-secondary font-medium">{membership.club.name}</span>.
          </GameDialogDescription>
        </GameDialogHeader>

        <div ref={bodyRef} tabIndex={-1} className="pt-4 focus:outline-none">
          {successMsg ? (
            <div
              role="status"
              className="rounded-[var(--radius-md)] bg-[var(--role-success-bg)] border border-[var(--role-success-border)] text-[var(--role-success-text)] text-sm p-3 mb-4"
            >
              {successMsg}
            </div>
          ) : (
            <>
              {errorMsg && <InlineError message={errorMsg} className="mb-3" />}

              {clubData && rereadFailure && !clubQuery.isRefetching && (
                <ClubQueryError
                  className="mb-3"
                  lead="This list may be out of date."
                  error={rereadFailure.error}
                  onRetry={() => {
                    void clubQuery.refetch();
                    // This button leaves with its words. With nobody to pick there is no list.
                    (selectRef.current ?? bodyRef.current)?.focus();
                  }}
                />
              )}

              {!clubData && clubQuery.isError ? (
                <ClubQueryError
                  error={clubQuery.error}
                  onRetry={() => {
                    void clubQuery.refetch();
                    // This button leaves too, and the list is not there yet.
                    bodyRef.current?.focus();
                  }}
                />
              ) : !clubData ? (
                <SectionLoading label="Loading members" minHeight="48px" />
              ) : otherMembers.length === 0 && !clubQuery.hasNextPage ? (
                <p className="text-xs text-role-muted">
                  No other members to transfer leadership to.
                </p>
              ) : (
                <Select
                  ref={selectRef}
                  value={isChosen ? chosen?.id : ''}
                  onChange={(e) =>
                    setChosen(otherMembers.find((m) => m.user.id === e.target.value)?.user ?? null)
                  }
                  data-testid="transfer-member-select"
                  aria-label="New president"
                >
                  <option value="">— Pick a member —</option>
                  {otherMembers.map((m) => (
                    <option key={m.user.id} value={m.user.id}>
                      {m.user.username} ({m.role})
                    </option>
                  ))}
                </Select>
              )}

              {clubData && (
                <p
                  role="status"
                  className={chosen && !isChosen ? 'mt-2 text-xs text-role-muted' : 'sr-only'}
                >
                  {listWords}
                </p>
              )}

              {clubData && (
                <ClubsMore
                  hasMore={clubQuery.hasNextPage}
                  failed={clubQuery.isFetchNextPageError && isIdle}
                  error={clubQuery.error}
                  pending={clubQuery.isFetchingNextPage || waiting === 'later'}
                  onMore={readOn('later', clubQuery.fetchNextPage)}
                  idsByPage={clubData.idsByPage}
                  listRef={selectRef}
                  standInRef={selectRef}
                  noun="members"
                  testId="transfer-members-more"
                />
              )}

              <div className="mt-4 flex gap-3 justify-end">
                <Button type="button" variant="secondary" size="sm" onClick={onClose}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!isChosen || transferLeadership.isPending}
                  onClick={handleTransfer}
                  data-testid="transfer-confirm-btn"
                >
                  {transferLeadership.isPending ? 'Transferring…' : 'Confirm Transfer'}
                </Button>
              </div>
            </>
          )}

          {successMsg && (
            <div className="flex justify-end">
              <Button type="button" size="sm" onClick={onClose}>
                Close
              </Button>
            </div>
          )}
        </div>
      </GameDialogContent>
    </GameDialog>
  );
};

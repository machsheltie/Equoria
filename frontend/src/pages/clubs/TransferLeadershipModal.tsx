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
import React, { useRef, useState } from 'react';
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
import { useClub, useTransferLeadership } from '@/hooks/api/useClubs';
import type { ClubMembership } from '@/lib/api-client';
import { ClubQueryError } from './ClubQueryError';
import { ClubsMore } from './ClubsMore';

export const TransferLeadershipModal: React.FC<{
  membership: ClubMembership;
  onClose: () => void;
}> = ({ membership, onClose }) => {
  const clubQuery = useClub(membership.club.id);
  const { data: clubData } = clubQuery;
  // The query keeps the last error while it loads again: a failure is told once a read is over.
  const isIdle = !clubQuery.isFetching;
  const selectRef = useRef<HTMLSelectElement>(null);
  const transferLeadership = useTransferLeadership();
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Members of the club excluding the current president
  const otherMembers = (clubData?.club?.members ?? []).filter(
    (m) => m.user.id !== membership.club.leader?.id
  );
  const isChosen = otherMembers.some((m) => m.user.id === selectedMemberId);

  const handleTransfer = async () => {
    if (!isChosen) return;
    setErrorMsg('');
    try {
      await transferLeadership.mutateAsync({
        clubId: membership.club.id,
        newPresidentId: selectedMemberId,
      });
      setSuccessMsg('Leadership transferred successfully.');
    } catch (err: unknown) {
      const couldNot =
        "Leadership couldn't be transferred to that member. Reload the club and try again.";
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

        <div className="pt-4">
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

              {clubData && clubQuery.isRefetchError && isIdle && (
                <ClubQueryError
                  className="mb-3"
                  lead="This list may be out of date."
                  error={clubQuery.error}
                  onRetry={() => {
                    void clubQuery.refetch();
                    // This button leaves with its words.
                    selectRef.current?.focus();
                  }}
                />
              )}

              {!clubData && clubQuery.isError ? (
                <ClubQueryError error={clubQuery.error} onRetry={() => void clubQuery.refetch()} />
              ) : !clubData ? (
                <SectionLoading label="Loading members" minHeight="48px" />
              ) : otherMembers.length === 0 && !clubQuery.hasNextPage ? (
                <p className="text-xs text-role-muted">
                  No other members to transfer leadership to.
                </p>
              ) : (
                <Select
                  ref={selectRef}
                  value={selectedMemberId}
                  onChange={(e) => setSelectedMemberId(e.target.value)}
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
                <ClubsMore
                  hasMore={clubQuery.hasNextPage}
                  failed={clubQuery.isFetchNextPageError && isIdle}
                  error={clubQuery.error}
                  pending={clubQuery.isFetchingNextPage}
                  onMore={() => clubQuery.fetchNextPage()}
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

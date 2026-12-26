/**
 * RiderPickerModal — dialog that lists the user's riders and assigns
 * one to the given horse. Story 15-5.
 * Equoria-kdduk: extracted from HorseDetailPage.tsx.
 *
 * Design-system migration (Equoria-o5hub.20 / DECISIONS.md §8): the
 * page-local `fixed inset-0` overlay (with nested backdrop-blur) is
 * replaced by the canonical GameDialog. Riders are the horse page's ruled
 * choices (Equoria-mz0at.10); close is prevented while the assign mutation
 * is pending (pending-close rule, handoff §6.6).
 *
 * Feedback (owner ruling q173): success is the dialog closing and the horse's
 * Care Team line naming the rider; a refusal shows inside the dialog, under the
 * rider list, in mapped words. No pop-up.
 */

import React from 'react';
import { Link } from 'react-router';
import { InlineError } from '@/components/ui/state';
import {
  GameDialog,
  GameDialogContent,
  GameDialogHeader,
  GameDialogTitle,
} from '@/components/ui/game';
import { useAssignRider, type Rider } from '@/hooks/api/useRiders';
import {
  actionMessageFor,
  assignStaffRefusalCodes,
  assignStaffRefused,
} from '@/lib/http/actionMessage';
import { personalityLabel } from '@/lib/staffLabels';
import StaffLevelStars from '@/components/common/StaffLevelStars';
import '@/styles/horsePage.css';
import '@/styles/horseTackRoom.css';

interface RiderPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  horseId: number;
  horseName: string;
  riders: Rider[] | undefined;
  isLoading: boolean;
  /** Reads the riders again after a failed load. */
  onRetry?: () => void;
}

const RiderPickerModal: React.FC<RiderPickerModalProps> = ({
  isOpen,
  onClose,
  horseId,
  horseName,
  riders,
  isLoading,
  onRetry,
}) => {
  const assignRiderMutation = useAssignRider();
  // A refusal from an earlier visit must not greet the next opening.
  const { reset: resetAssign } = assignRiderMutation;
  React.useEffect(() => {
    if (!isOpen) resetAssign();
  }, [isOpen, resetAssign]);

  // Render nothing while closed (parity with the pre-migration overlay):
  // children of the dialog are evaluated eagerly during this component's
  // render, so the guard also avoids touching `riders` before it's needed.
  if (!isOpen) return null;

  return (
    <GameDialog
      open={isOpen}
      onOpenChange={(open) => {
        // Pending-close prevention: ignore close requests mid-assignment.
        if (!open && !assignRiderMutation.isPending) onClose();
      }}
    >
      <GameDialogContent size="sm" className="tack-dialog" data-testid="rider-picker-modal">
        <GameDialogHeader className="tack-dialog__header">
          <GameDialogTitle className="tack-dialog__title">
            Assign Rider to {horseName}
          </GameDialogTitle>
        </GameDialogHeader>
        {isLoading && <p className="horse-page-loading">Loading riders…</p>}
        {/* No list is a failed read, never "none hired" (Equoria-8ohk0). */}
        {!isLoading && !riders && (
          <div className="tack-dialog__empty">
            <InlineError message="Your riders could not be loaded." />
            {onRetry && (
              <button
                type="button"
                className="horse-page-button horse-page-button--primary"
                onClick={onRetry}
              >
                Try Again
              </button>
            )}
          </div>
        )}
        {!isLoading && riders?.length === 0 && (
          <div className="tack-dialog__empty">
            <p className="horse-page-quiet">No riders hired yet.</p>
            <Link
              to={`/riders?horseId=${horseId}`}
              onClick={onClose}
              className="horse-page-button horse-page-button--primary"
            >
              Browse Rider Marketplace
            </Link>
          </div>
        )}
        {riders && riders.length > 0 && (
          <ul className="horse-page-choices tack-dialog__list">
            {riders.map((rider: Rider) => (
              <li key={rider.id}>
                <button
                  type="button"
                  className="horse-page-choice"
                  disabled={assignRiderMutation.isPending}
                  aria-busy={
                    (assignRiderMutation.isPending &&
                      assignRiderMutation.variables?.riderId === rider.id) ||
                    undefined
                  }
                  onClick={() => {
                    assignRiderMutation.mutate(
                      { riderId: rider.id, horseId },
                      { onSuccess: () => onClose() }
                    );
                  }}
                >
                  <span className="tack-dialog__rider">
                    {rider.firstName} {rider.lastName}
                  </span>
                  <span className="horse-page-choice__note">
                    <StaffLevelStars level={rider.starLevel} /> ·{' '}
                    {personalityLabel(rider.personality)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {assignRiderMutation.isError && (
          <div className="tack-room__refusal">
            <InlineError
              message={`Failed to assign rider. ${actionMessageFor(assignRiderMutation.error, assignStaffRefused, assignStaffRefusalCodes(assignRiderMutation.error))}`}
            />
          </div>
        )}
        <button
          type="button"
          className="horse-page-button horse-page-button--quiet horse-page-button--wide tack-dialog__cancel"
          onClick={onClose}
          disabled={assignRiderMutation.isPending}
        >
          Cancel
        </button>
      </GameDialogContent>
    </GameDialog>
  );
};

export default RiderPickerModal;

/**
 * AssignGroomModal Component
 *
 * Modal for assigning a groom to a horse with the following features:
 * - Display horse information
 * - List available grooms with slot availability
 * - Allow groom selection with radio buttons
 * - Replace existing assignment option
 * - Validate assignment before submission
 * - Handle success/error states
 * - Accessibility support with ARIA labels and keyboard navigation
 *
 * Uses React Query for API integration with groom assignment endpoints
 *
 * Design-system migration (Equoria-o5hub.20 / DECISIONS.md §8): the local
 * `fixed inset-0` overlay is replaced by the canonical GameDialog (Radix
 * focus trap / Escape / scroll lock); controls use the canonical Select /
 * Textarea / Checkbox; status colors use role tokens; close is prevented
 * while the assign mutation is pending (handoff §6.6).
 *
 * Owner ruling 2026-10-28 (Equoria-ekrab): there is no priority level and no
 * notes field (both were invented); "Replace existing assignment" stays. The
 * dialog closes the moment Assign Groom is pressed and the page updates in
 * place. If the assignment is refused, the dialog comes back with the reason
 * beside the button and the player's choice kept. Old contract: a 1-5
 * priority select, a notes box, and a success banner held for 1.5 seconds.
 *
 * Owner rulings Q-DESK-505 (2026-12-07) and Q-DESK-517 B (2026-12-08,
 * Equoria-t8i6m): the screen shows nothing about fit, the groom's personality
 * included, until the groom's stars reveal it. Owner ruling Q-DESK-547 A
 * (2026-12-09, Equoria-07ymp): under the groom's name, one short line lists only
 * the revealed likes and dislikes that apply to this horse, in the profile's words
 * ("Willing (Strength)"); personality fit is never shown here, and a groom with
 * nothing revealed that applies shows no line. Old contract: a per-row synergy badge for a horse with
 * a temperament ('+25% bonding', later 'Personalities suit each other' /
 * 'Personalities clash'), fed by a `horseTemperament` prop.
 */

import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { User, AlertCircle } from 'lucide-react';
import { useAssignGroom, useGroomHorseSynergy } from '../../hooks/api/useGrooms';
import type { Groom } from '@/lib/api-client';
import {
  actionMessageFor,
  assignStaffRefusalCodes,
  assignStaffRefused,
} from '@/lib/http/actionMessage';
import { Button } from '@/components/ui/button';
import { Surface } from '@/components/ui/Surface';
import {
  GameDialog,
  GameDialogBody,
  GameDialogContent,
  GameDialogFooter,
  GameDialogHeader,
  GameDialogTitle,
} from '@/components/ui/game';
import { Checkbox } from '@/components/ui/form';
import StaffLevelStars from '@/components/common/StaffLevelStars';
import { staffLevelPhrase } from '@/lib/staffLevels';

interface AssignGroomModalProps {
  isOpen: boolean;
  onClose: () => void;
  horseId: number;
  horseName: string;
  onAssignmentComplete?: (_groom: { groomId: number; groomName: string }) => void;
  availableGrooms?: Groom[];
}

/**
 * Equoria-oiwo1: no place left. A number that did not arrive is not a free place.
 */
const hasNoPlace = (groom: Groom): boolean => !(groom.availableSlots > 0);

/** "3 slots available", or null when the number did not arrive. */
const slotsPhrase = (groom: Groom): string | null =>
  typeof groom.availableSlots === 'number'
    ? `${groom.availableSlots} ${groom.availableSlots === 1 ? 'slot' : 'slots'} available`
    : null;

/**
 * Q-DESK-547 A (Equoria-07ymp): the groom's revealed likes and dislikes that apply to
 * this horse, as one short line in the profile's words. Nothing while loading, when
 * the read fails, or when nothing revealed applies. Never the personality fit.
 */
const RevealedForHorse: React.FC<{ groomId: number; horseId: number }> = ({ groomId, horseId }) => {
  const { data } = useGroomHorseSynergy(groomId, horseId);
  const known = data?.known ?? [];
  if (known.length === 0) return null;
  return (
    <p className="text-sm text-role-secondary mb-2" data-testid="groom-row-revealed">
      {known.map((item) => `${item.label} (${item.note})`).join(', ')}
    </p>
  );
};

const AssignGroomModal: React.FC<AssignGroomModalProps> = ({
  isOpen,
  onClose,
  horseId,
  horseName,
  onAssignmentComplete,
  availableGrooms = [],
}) => {
  // State management
  const [selectedGroomId, setSelectedGroomId] = useState<number | null>(null);
  const [replacePrimary, setReplacePrimary] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  // Pressed Assign: the dialog is out of sight while the request runs.
  const [submitted, setSubmitted] = useState<boolean>(false);

  // Reset state when modal opens/closes
  useEffect(() => {
    if (!isOpen) {
      setSelectedGroomId(null);
      setReplacePrimary(false);
      setError(null);
      setSubmitted(false);
    }
  }, [isOpen]);

  // Assignment mutation using centralized hook
  const assignMutation = useAssignGroom();

  // Success: the page shows the groom in place; the dialog is already gone.
  const handleMutationSuccess = (groomId: number) => {
    const groomName = availableGrooms.find((g) => g.id === groomId)?.name ?? 'Your groom';
    onAssignmentComplete?.({ groomId, groomName });
    onClose();
  };

  // Refused: bring the dialog back with the reason, the choice kept.
  const handleMutationError = (err: unknown) => {
    // Class-mapped copy only: a server body can carry internals (§3).
    setError(actionMessageFor(err, assignStaffRefused, assignStaffRefusalCodes(err)));
    setSubmitted(false);
  };

  // Handle assignment submission
  const handleAssign = () => {
    if (!selectedGroomId) {
      setError('Please select a groom');
      return;
    }

    setError(null);
    setSubmitted(true);
    assignMutation.mutate(
      {
        groomId: selectedGroomId,
        horseId,
        replacePrimary,
      },
      {
        onSuccess: () => handleMutationSuccess(selectedGroomId),
        onError: handleMutationError,
      }
    );
  };

  // Get selected groom details
  const selectedGroom = availableGrooms.find((g) => g.id === selectedGroomId);

  // The list can be read again while the window is open, and the chosen groom can come back
  // full (Equoria-oiwo1). A shut radio cannot hold the keyboard: it moves to Cancel.
  const chosenIsFull = selectedGroom !== undefined && hasNoPlace(selectedGroom);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const held = document.activeElement;
    if (chosenIsFull && held instanceof HTMLInputElement && held.name === 'groom') {
      cancelRef.current?.focus();
    }
  }, [chosenIsFull]);

  return (
    <GameDialog
      open={isOpen && !submitted}
      onOpenChange={(open) => {
        // Pending-close prevention: ignore close requests mid-assignment.
        if (!open && !assignMutation.isPending) onClose();
      }}
    >
      <GameDialogContent
        size="md"
        aria-label="Assign groom to horse"
        data-testid="assign-groom-modal"
      >
        <GameDialogHeader>
          <GameDialogTitle className="text-2xl">Assign Groom</GameDialogTitle>
        </GameDialogHeader>

        <GameDialogBody className="max-h-[65vh]">
          {/* Horse Information — nested inside the overlay → Surface subtle */}
          <Surface variant="subtle" className="p-4 mb-6">
            <h3 className="text-lg font-semibold text-role-primary mb-2">Horse</h3>
            <p className="text-role-secondary">{horseName}</p>
          </Surface>

          {/* Error Message */}
          {error && (
            <div
              role="alert"
              className="bg-[var(--badge-danger-bg)] border border-[var(--role-danger-border)] rounded-[var(--radius-md)] p-4 mb-6 flex items-center"
            >
              <AlertCircle className="text-[var(--status-danger)] mr-3" size={20} />
              <p className="text-[var(--status-danger)]">{error}</p>
            </div>
          )}

          {/* Available Grooms */}
          <div className="mb-6">
            <h3 className="text-lg font-semibold text-role-primary mb-4">Select Groom</h3>

            {availableGrooms.length === 0 ? (
              <div className="text-center py-8 text-role-secondary">
                <User size={48} className="mx-auto mb-4 text-role-muted" />
                <p className="text-lg">No grooms available</p>
                <p className="text-sm mt-2">
                  Hire grooms from the marketplace to assign them to your horses.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {availableGrooms.map((groom) => (
                  <label
                    key={groom.id}
                    className={`block border rounded-[var(--radius-md)] p-4 cursor-pointer transition-all ${
                      selectedGroomId === groom.id && !hasNoPlace(groom)
                        ? 'border-[var(--gold-primary)] bg-[var(--btn-gold-bg)]'
                        : hasNoPlace(groom)
                          ? 'border-[var(--glass-border)] bg-[var(--glass-surface-subtle-bg)] cursor-not-allowed opacity-60'
                          : 'border-[var(--glass-border)] hover:border-[var(--gold-light)] hover:bg-[var(--glass-glow)]'
                    }`}
                  >
                    <div className="flex items-start">
                      <input
                        type="radio"
                        name="groom"
                        value={groom.id}
                        checked={selectedGroomId === groom.id}
                        onChange={() => setSelectedGroomId(groom.id)}
                        disabled={hasNoPlace(groom)}
                        className="mt-1 mr-3 shrink-0"
                        aria-label={`${groom.name} - ${staffLevelPhrase(groom.starLevel)} - ${slotsPhrase(groom) ?? 'slots unknown'}`}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-2">
                          <h4 className="font-semibold text-role-primary">{groom.name}</h4>
                          <div className="flex items-center gap-2">
                            <span className="text-sm text-role-secondary">
                              <StaffLevelStars level={groom.starLevel} />
                            </span>
                          </div>
                        </div>
                        <RevealedForHorse groomId={groom.id} horseId={horseId} />
                        <div className="text-sm text-role-secondary space-y-1">
                          <p>
                            <span className="font-medium">Experience:</span> {groom.experience}{' '}
                            years
                          </p>
                          {/* Equoria-fby1t: the player picking a groom sees how old
                              they are, in the same list of identity facts. */}
                          <p>
                            <span className="font-medium">Age:</span>{' '}
                            {typeof groom.ageYears === 'number'
                              ? `${groom.ageYears} years`
                              : 'Unknown'}
                          </p>
                          <p>
                            <span className="font-medium">Slots:</span>{' '}
                            <span
                              className={
                                hasNoPlace(groom)
                                  ? 'text-[var(--status-danger)] font-semibold'
                                  : 'text-[var(--status-success)] font-semibold'
                              }
                            >
                              {slotsPhrase(groom) ?? 'Unknown'}
                            </span>
                            {typeof groom.currentAssignments === 'number' &&
                              typeof groom.maxAssignments === 'number' &&
                              ` (${groom.currentAssignments}/${groom.maxAssignments} assigned)`}
                          </p>
                        </div>
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Assignment Options */}
          {selectedGroom && (
            <div className="space-y-4 mb-2">
              <h3 className="text-lg font-semibold text-role-primary">Assignment Options</h3>

              {/* Replace existing assignment — canonical Radix Checkbox (D-13) */}
              <div className="flex items-start">
                <Checkbox
                  id="replacePrimary"
                  checked={replacePrimary}
                  onCheckedChange={(checked) => setReplacePrimary(checked === true)}
                  className="mt-1 mr-3"
                />
                <label htmlFor="replacePrimary" className="text-sm text-role-secondary">
                  <span className="font-medium text-role-primary">Replace existing assignment</span>
                  <p className="text-xs text-role-muted mt-1">
                    If this horse already has a groom, end that assignment
                  </p>
                </label>
              </div>
            </div>
          )}
        </GameDialogBody>

        {/* Footer — one gold primary (Assign Groom); Cancel secondary (D-08) */}
        <GameDialogFooter>
          <Button
            ref={cancelRef}
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={assignMutation.isPending}
            aria-label="Cancel"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleAssign}
            disabled={!selectedGroomId || chosenIsFull || assignMutation.isPending}
            aria-label="Assign groom"
          >
            {assignMutation.isPending ? 'Assigning...' : 'Assign Groom'}
          </Button>
        </GameDialogFooter>
      </GameDialogContent>
    </GameDialog>
  );
};

export default AssignGroomModal;

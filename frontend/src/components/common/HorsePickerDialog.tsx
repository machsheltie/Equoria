/**
 * "Select a Horse to Assign", for My Trainers and My Riders (Equoria-zygxz). GameDialog
 * moves the keyboard in, holds Tab, closes on Escape and Back, and gives the keyboard back.
 */

import React from 'react';
import { InlineError } from '@/components/ui/state';
import { Button } from '@/components/ui/button';
import {
  GameDialog,
  GameDialogContent,
  GameDialogHeader,
  GameDialogTitle,
} from '@/components/ui/game/GameDialog';
import { userMessageFor } from '@/lib/http/userMessage';
import { useRefusalFocus } from '@/hooks/useRefusalFocus';
import type { useHorses } from '@/hooks/api/useHorses';
import '@/styles/returningStaff.css';

interface HorsePickerDialogProps {
  open: boolean;
  onClose: () => void;
  /** An assignment is on its way: its answer shows here, so the window stays. */
  busy: boolean;
  horses: ReturnType<typeof useHorses>;
  isEmpty: boolean;
  /** The refusal of the last choice, already in player words. */
  refusal: string | null;
  /** The horses to choose from. */
  children: React.ReactNode;
}

const HorsePickerDialog: React.FC<HorsePickerDialogProps> = ({
  open,
  onClose,
  busy,
  horses,
  isEmpty,
  refusal,
  children,
}) => {
  const refusalRef = useRefusalFocus(refusal);
  return (
    <GameDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <GameDialogContent
        size="sm"
        noDescription
        className="horse-picker"
        data-testid="horse-picker-modal"
      >
        <GameDialogHeader>
          <GameDialogTitle>Select a Horse to Assign</GameDialogTitle>
        </GameDialogHeader>
        {horses.isLoading && <p className="horse-picker__quiet">Loading horses…</p>}
        {/* ERROR before EMPTY (§1): a failed fetch must not claim the player has no horses. */}
        {horses.isError && !horses.data && (
          <div className="horse-picker__failed">
            <InlineError message={userMessageFor(horses.error).message} />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void horses.refetch()}
            >
              Try Again
            </Button>
          </div>
        )}
        {horses.data && isEmpty && <p className="horse-picker__quiet">No horses available.</p>}
        <div className="horse-picker__choices">{children}</div>
        {/* q173: a refused assign shows here, beside the horse list, in plain words. */}
        {refusal && (
          <div ref={refusalRef} tabIndex={-1} className="horse-picker__refusal">
            <InlineError message={refusal} />
          </div>
        )}
        <Button
          type="button"
          variant="secondary"
          onClick={onClose}
          disabled={busy}
          className="horse-picker__cancel"
        >
          Cancel
        </Button>
      </GameDialogContent>
    </GameDialog>
  );
};

export default HorsePickerDialog;

/**
 * ConformationEntryModal (Equoria-e0cn)
 *
 * Surfaces the conformation show entry flow: pick a groom, read the class the
 * horse shows in and anything that keeps it out, and submit on one click. The
 * fee is on the button that takes it, with no confirm step or separate fee line
 * (owner ruling 2026-10-26). There is no class to pick: the server puts the horse
 * in one of four age classes by its age on show night (owner rulings Q-DESK-880
 * and Q-DESK-991), and this window says which before the fee is paid. The button
 * waits for that answer.
 *
 * Backend contract (controller: conformationShowController.mjs):
 *   GET  /api/v1/competition/conformation/eligibility/:horseId?showId=
 *   POST /api/v1/competition/conformation/enter { horseId, groomId, showId }
 *
 * Uses GameDialog (migrated from BaseModal — Equoria-o5hub.13, DECISIONS.md §8)
 * to inherit focus management, escape close, portal rendering, and ARIA roles
 * from Radix Dialog. Mutation + eligibility hooks live in
 * useConformationShow.ts. NO route-interception bypasses — the modal calls
 * the real API and renders backend-sourced eligibility reasons verbatim.
 */

import { actionMessageFor, enterShowRefused } from '@/lib/http/actionMessage';
import { type JSX, useRef, useState } from 'react';
import {
  GameDialog,
  GameDialogContent,
  GameDialogHeader,
  GameDialogTitle,
  GameDialogBody,
  GameDialogFooter,
} from '@/components/ui/game/GameDialog';
import { Button } from '@/components/ui/button';
import {
  useConformationEligibility,
  useEnterConformationShow,
} from '@/hooks/api/useConformationShow';
import { useUserGrooms } from '@/hooks/api/useGrooms';
import { useAuth } from '@/contexts/AuthContext';
import { personalityLabel } from '@/lib/staffLabels';
import { staffLevelPhrase } from '@/lib/staffLevels';
import { entryFeeLabel } from '@/lib/utils/entryFeeLabel';
import '@/styles/conformationShows.css';

export interface ConformationEntryModalProps {
  /** Whether the modal is open */
  isOpen: boolean;
  /** Callback when the modal is closed (cancel or successful entry) */
  onClose: () => void;
  /**
   * Show to enter — must be a conformation show. `entryFee` is the server's
   * configured fee, debited on entry (Equoria-mwjst) and shown on the button
   * that enters (Equoria-wgfbf).
   */
  show: { id: number; name: string; entryFee: number };
  /** Horse to enter */
  horse: { id: number; name: string; sex?: string };
  /** Optional success callback (entry created) */
  onSuccess?: () => void;
}

export default function ConformationEntryModal({
  isOpen,
  onClose,
  show,
  horse,
  onSuccess,
}: ConformationEntryModalProps): JSX.Element {
  const { user } = useAuth();
  const userId = user?.id;

  const [groomId, setGroomId] = useState<number | ''>('');
  const [formError, setFormError] = useState<string | null>(null);

  const eligibility = useConformationEligibility(isOpen ? horse.id : null, show.id);
  const grooms = useUserGrooms(userId ?? '');
  const enterMutation = useEnterConformationShow();
  // Set at the click itself: a second click can land before the button redraws as busy.
  const entering = useRef(false);

  const eligData = eligibility.data;
  const eligLoading = eligibility.isLoading;
  const eligError = eligibility.error;

  const handleSubmit = async () => {
    if (entering.current) return;
    setFormError(null);
    if (typeof groomId !== 'number') {
      setFormError('Select a groom to handle this entry.');
      return;
    }
    entering.current = true;
    try {
      await enterMutation.mutateAsync({
        horseId: horse.id,
        groomId,
        showId: show.id,
      });
      onSuccess?.();
      onClose();
    } catch (err: unknown) {
      setFormError(actionMessageFor(err, enterShowRefused));
    } finally {
      entering.current = false;
    }
  };

  // No fee is taken on an old or missing answer: the class must be on screen first.
  const readyToEnter = eligData?.eligible === true && !eligibility.isFetching && !eligError;
  const submitDisabled = enterMutation.isPending || !readyToEnter || typeof groomId !== 'number';

  return (
    <GameDialog
      open={isOpen}
      onOpenChange={(open) => {
        // Block closing while the entry mutation is pending (BaseModal parity)
        if (!open && !enterMutation.isPending) {
          onClose();
        }
      }}
    >
      <GameDialogContent
        size="md"
        data-testid="conformation-entry-modal"
        aria-describedby={undefined}
        onInteractOutside={(e) => {
          if (enterMutation.isPending) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (enterMutation.isPending) e.preventDefault();
        }}
      >
        <GameDialogHeader>
          <GameDialogTitle>{`Enter Conformation Show — ${show.name}`}</GameDialogTitle>
        </GameDialogHeader>

        <GameDialogBody>
          <div className="conformation-entry">
            {eligData?.ageClass ? (
              <p className="conformation-entry__class" data-testid="conformation-class">
                <strong className="conformation-entry__horse">{horse.name}</strong>{' '}
                {eligData.movesUpAtAge != null &&
                  `turns ${eligData.movesUpAtAge} by show night and `}
                {eligData.eligible ? 'will' : 'would'} show with the{' '}
                <strong>{eligData.ageClass}</strong>.
              </p>
            ) : (
              <p className="conformation-entry__class">
                <strong className="conformation-entry__horse">{horse.name}</strong>
              </p>
            )}

            {eligLoading && (
              <p className="conformation-entry__quiet" role="status">
                Looking up {horse.name}&rsquo;s class&hellip;
              </p>
            )}

            {eligError && (
              <div className="conformation-entry__refusal" role="alert">
                <p>We couldn&rsquo;t check whether {horse.name} can enter.</p>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void eligibility.refetch()}
                  pending={eligibility.isFetching}
                >
                  Try again
                </Button>
              </div>
            )}

            {eligData && (
              <div
                data-testid="conformation-eligibility-summary"
                className="conformation-entry__verdict"
                data-eligible={eligData.eligible ? 'yes' : 'no'}
              >
                <p className="conformation-entry__verdict-word">
                  {eligData.eligible ? 'Eligible to enter' : 'Not eligible'}
                </p>
                {(!eligData.eligible || eligData.warnings.length > 0) && (
                  <ul>
                    {!eligData.groomAssigned && <li>No groom is assigned to {horse.name} yet.</li>}
                    {eligData.errors.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                    {eligData.warnings.map((w) => (
                      <li key={w}>Warning: {w}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div>
              <label className="conformation-entry__groom-label" htmlFor="conformation-groom">
                Groom
              </label>
              <select
                id="conformation-groom"
                value={groomId === '' ? '' : String(groomId)}
                onChange={(e) => setGroomId(e.target.value === '' ? '' : Number(e.target.value))}
                disabled={enterMutation.isPending || grooms.isLoading}
                className="conformation-entry__groom"
                data-testid="conformation-groom-select"
              >
                <option value="">Select a groom…</option>
                {(grooms.data ?? []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({staffLevelPhrase(g.starLevel)} · {personalityLabel(g.personality)})
                  </option>
                ))}
              </select>
              {grooms.data && grooms.data.length === 0 && (
                <p className="conformation-entry__quiet">
                  You have no grooms — hire one before entering a conformation show.
                </p>
              )}
            </div>

            {formError && (
              <p role="alert" className="conformation-entry__refusal">
                {formError}
              </p>
            )}
          </div>
        </GameDialogBody>

        {/* Action hierarchy (DECISIONS.md §5): one gold primary per surface —
            the entry button is primary; Cancel is secondary. Canonical Button
            `pending` renders the spinner while the mutation is in flight. */}
        <GameDialogFooter>
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={enterMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={submitDisabled}
            pending={enterMutation.isPending}
            data-testid="conformation-entry-submit"
          >
            {entryFeeLabel(show.entryFee)}
          </Button>
        </GameDialogFooter>
      </GameDialogContent>
    </GameDialog>
  );
}

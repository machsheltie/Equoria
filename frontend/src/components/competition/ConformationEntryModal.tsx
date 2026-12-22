/**
 * ConformationEntryModal (Equoria-e0cn)
 *
 * Surfaces the conformation show entry flow: pick a horse + groom, check
 * eligibility (warnings, blocking errors, ageClass, groomAssigned), and submit
 * on one click. The fee is on the button that takes it, with no confirm step or
 * separate fee line (owner ruling 2026-10-26). There is no class to pick:
 * conformation classes are not settled yet (owner ruling 2026-10-20, Equoria-mwjst).
 *
 * Backend contract (controller: conformationShowController.mjs):
 *   GET  /api/v1/competition/conformation/eligibility/:horseId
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

  const eligibility = useConformationEligibility(isOpen ? horse.id : null);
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

  const eligibilityBlocking = eligData != null && !eligData.eligible;
  const submitDisabled =
    enterMutation.isPending || eligLoading || eligibilityBlocking || typeof groomId !== 'number';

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
          <div className="space-y-4">
            <div className="text-sm text-gray-700">
              <strong>Horse:</strong> {horse.name}
            </div>

            {eligLoading && <p className="text-sm text-gray-500">Checking eligibility…</p>}

            {eligError && (
              <p
                role="alert"
                className="text-sm text-red-700 bg-red-50 border border-red-200 rounded p-2"
              >
                Failed to load eligibility — please retry.
              </p>
            )}

            {eligData && (
              <div
                data-testid="conformation-eligibility-summary"
                className={`text-sm rounded p-3 border ${
                  eligData.eligible
                    ? 'bg-green-50 border-green-200 text-green-800'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                <div className="font-semibold">
                  {eligData.eligible ? 'Eligible to enter' : 'Not eligible'}
                </div>
                <ul className="mt-1 list-disc list-inside">
                  <li>Age class: {eligData.ageClass}</li>
                  <li>Groom assigned: {eligData.groomAssigned ? 'Yes' : 'No'}</li>
                </ul>
                {eligData.errors.length > 0 && (
                  <ul className="mt-2 list-disc list-inside">
                    {eligData.errors.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                )}
                {eligData.warnings.length > 0 && (
                  <ul className="mt-2 list-disc list-inside text-amber-800">
                    {eligData.warnings.map((w) => (
                      <li key={w}>Warning: {w}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <label className="block">
              <span className="block text-sm font-medium text-gray-700">Groom</span>
              <select
                value={groomId === '' ? '' : String(groomId)}
                onChange={(e) => setGroomId(e.target.value === '' ? '' : Number(e.target.value))}
                disabled={enterMutation.isPending || grooms.isLoading}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-amber-500 focus:ring-amber-500 sm:text-sm"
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
                <p className="mt-1 text-xs text-amber-700">
                  You have no grooms — hire one before entering a conformation show.
                </p>
              )}
            </label>

            {formError && (
              <p
                role="alert"
                className="text-sm text-red-700 bg-red-50 border border-red-200 rounded p-2"
              >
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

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
 * The program of Qualifiers and Championships opens it with no horse yet: it then asks which
 * horse first (Equoria-3siaj.6).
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

import {
  actionMessageFor,
  enterShowRefusalCodes,
  enterShowRefused,
} from '@/lib/http/actionMessage';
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
import { useReturnFocus } from '@/hooks/useReturnFocus';
import BusyStatus from '@/components/common/BusyStatus';
import { ignoreHeldEnter } from '@/lib/utils/ignoreHeldEnter';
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
   * that enters (Equoria-wgfbf). `requirement` and `prizeNote` are the server's
   * words for a show that asks for a Prestige rank.
   */
  show: { id: number; name: string; entryFee: number; requirement?: string; prizeNote?: string };
  /** Horse to enter; null to ask for one of `horses` here */
  horse: { id: number; name: string; sex?: string } | null;
  /** The horses to choose from when `horse` is null */
  horses?: Array<{ id: number; name: string }>;
  /** Which of `horses` hold the rank the show asks for: they come first */
  rankedHorseIds?: number[];
  /** The Active barn `horses` come from, if there is one */
  activeBarn?: string | null;
  /** Optional success callback (entry created) */
  onSuccess?: () => void;
}

export default function ConformationEntryModal({
  isOpen,
  onClose,
  show,
  horse: givenHorse,
  horses = [],
  rankedHorseIds = [],
  activeBarn = null,
  onSuccess,
}: ConformationEntryModalProps): JSX.Element {
  const { user } = useAuth();
  const userId = user?.id;

  const [chosenHorseId, setChosenHorseId] = useState<number | null>(null);
  const horse = givenHorse ?? horses.find(({ id }) => id === chosenHorseId) ?? null;
  const horseGroups = [
    { label: 'Holds this rank', of: horses.filter(({ id }) => rankedHorseIds.includes(id)) },
    { label: 'Not at this rank yet', of: horses.filter(({ id }) => !rankedHorseIds.includes(id)) },
  ].filter((group) => group.of.length > 0);
  const [groomId, setGroomId] = useState<number | ''>('');
  const [formError, setFormError] = useState<string | null>(null);

  const eligibility = useConformationEligibility(isOpen && horse ? horse.id : null, show.id);
  const grooms = useUserGrooms(userId ?? '');
  const enterMutation = useEnterConformationShow();
  // Set at the click itself: a second click can land before the button redraws as busy.
  const entering = useRef(false);
  // After a no the keyboard rests on the refusal: the re-read may leave the button off
  // (Equoria-r4j5y). After a yes the window closes and hands it back to what opened it.
  const refusal = useRef<HTMLParagraphElement>(null);
  const focus = useReturnFocus(enterMutation.isPending, refusal);

  const eligData = eligibility.data;
  const eligLoading = eligibility.isLoading;
  const eligError = eligibility.error;

  const handleSubmit = async () => {
    if (entering.current || !horse) return;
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
      setFormError(actionMessageFor(err, enterShowRefused, enterShowRefusalCodes));
      // The horse may have changed since its answer was read.
      void eligibility.refetch();
      focus.refused();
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
          <GameDialogTitle>
            {show.requirement ? show.name : `Enter Conformation Show — ${show.name}`}
          </GameDialogTitle>
        </GameDialogHeader>

        <GameDialogBody>
          <div className="conformation-entry">
            {show.requirement && <p data-testid="conformation-requirement">{show.requirement}</p>}
            {show.prizeNote && <p>{show.prizeNote}</p>}

            {!givenHorse && (
              <div>
                <label className="conformation-entry__groom-label" htmlFor="conformation-horse">
                  Horse
                </label>
                <select
                  id="conformation-horse"
                  value={chosenHorseId ?? ''}
                  onChange={(e) => {
                    setChosenHorseId(e.target.value === '' ? null : Number(e.target.value));
                    setFormError(null);
                  }}
                  disabled={enterMutation.isPending || horses.length === 0}
                  className="conformation-entry__groom"
                  data-testid="conformation-entry-horse"
                >
                  <option value="">Choose a horse</option>
                  {horseGroups.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.of.map(({ id, name }) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                {horses.length === 0 && (
                  <p className="conformation-entry__quiet">
                    {activeBarn
                      ? `Your Active barn, ${activeBarn}, has no horses to enter.`
                      : 'There is no horse to choose here yet.'}
                  </p>
                )}
              </div>
            )}

            {horse && eligData?.ageClass ? (
              <p className="conformation-entry__class" data-testid="conformation-class">
                <strong className="conformation-entry__horse">{horse.name}</strong>{' '}
                {eligData.movesUpAtAge != null &&
                  `turns ${eligData.movesUpAtAge} by show night and `}
                {eligData.eligible ? 'will' : 'would'} show with the{' '}
                <strong>{eligData.ageClass}</strong>.
              </p>
            ) : (
              horse && (
                <p className="conformation-entry__class">
                  <strong className="conformation-entry__horse">{horse.name}</strong>
                </p>
              )
            )}

            {horse && eligLoading && (
              <p className="conformation-entry__quiet" role="status">
                Looking up {horse.name}&rsquo;s class&hellip;
              </p>
            )}

            {horse && eligError && (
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
              <p ref={refusal} tabIndex={-1} role="alert" className="conformation-entry__refusal">
                {formError}
              </p>
            )}
          </div>
        </GameDialogBody>

        {/* Action hierarchy (DECISIONS.md §5): one gold primary per surface —
            the entry button is primary; Cancel is secondary. Canonical Button
            `pending` renders the spinner while the mutation is in flight. */}
        <GameDialogFooter className="conformation-entry__actions">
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
            onClick={(event) => {
              focus.pressed(event.currentTarget);
              void handleSubmit();
            }}
            onKeyDown={ignoreHeldEnter}
            disabled={submitDisabled}
            pending={enterMutation.isPending}
            data-testid="conformation-entry-submit"
          >
            {entryFeeLabel(show.entryFee)}
          </Button>
          <BusyStatus busy={enterMutation.isPending} words="Sending your entry…" />
        </GameDialogFooter>
      </GameDialogContent>
    </GameDialog>
  );
}

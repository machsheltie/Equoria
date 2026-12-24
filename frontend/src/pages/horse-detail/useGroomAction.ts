/**
 * The daily groom press (Equoria-7dje4, Equoria-mz0at.4): one set of rules for
 * Quick Actions and the stall's Groom button.
 *
 * A foal under 3 has a short list of the day's activities, and the server
 * requires one: pressing Groom opens the list and choosing an activity grooms.
 * Home reminders link to the horse with #care; the press takes focus then, so
 * the player lands where she meant to.
 */

import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { useCareStatus, useGroomHorse } from '@/hooks/api/useGroomCare';
import { actionMessageFor } from '@/lib/http/actionMessage';
import { userMessageFor } from '@/lib/http/userMessage';

/** The refusal copy for the groom press, by the server's refusal code. */
const groomRefusalCopy = {
  activityRequired: "Choose today's activity first.",
  activityNotOffered: "That activity is not on today's list any more. Please choose again.",
  alreadyGroomedToday: 'This horse has already been groomed today.',
  noGroomAssigned: 'This horse needs a groom before it can be groomed.',
  groomCannotWork: 'The groom cannot work right now.',
};

export function useGroomAction(horseId: number) {
  const care = useCareStatus(horseId);
  const groom = useGroomHorse(horseId);
  const [listOpen, setListOpen] = useState(false);
  const pressRef = useRef<HTMLButtonElement>(null);
  const { hash } = useLocation();
  const careReady = care.isSuccess;

  // A home reminder opens this horse with #care: move focus to the press.
  useEffect(() => {
    if (hash === '#care' && careReady) pressRef.current?.focus();
  }, [hash, careReady]);

  const status = care.data;
  const foal = status?.foal ?? null;
  const groomedToday = status?.groomedToday === true;
  const canGroom = status?.canGroomToday === true;

  return {
    pressRef,
    /** No groom yet: offer Assign Groom instead. */
    needsGroom: care.isSuccess && status?.groom === null,
    groomedToday,
    disabled: !canGroom || care.isPending,
    pending: groom.isPending,
    /** A foal's activities for today; null for a grown horse. */
    foal,
    horseName: status?.horseName ?? '',
    listOpen,
    /** The list, while it is open and can still be chosen from. */
    openList: listOpen && canGroom ? foal : null,
    closeList: () => setListOpen(false),
    press: () => {
      groom.reset();
      if (foal) {
        setListOpen((open) => !open);
        return;
      }
      groom.mutate({});
    },
    choose: (activityId: string) =>
      groom.mutate({ activity: activityId }, { onSuccess: () => setListOpen(false) }),
    /** Why it cannot be pressed. */
    reason: groomedToday
      ? 'Groomed today. Come back tomorrow.'
      : (status?.refusal?.message ?? (care.isError ? 'Care status could not be read.' : null)),
    refusal: groom.isError ? actionMessageFor(groom.error, {}, groomRefusalCopy) : null,
    careError: care.isError ? userMessageFor(care.error).message : null,
    retryCare: () => care.refetch(),
  };
}

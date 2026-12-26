/**
 * A list that failed to load or reload: what is missing, with one Try Again beside it
 * (Equoria-srgmd). The message pressed under stays, button and all, until the answer.
 *
 * Keep it mounted and pass `message: null` when nothing is wrong.
 */

import React, { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/state';
import { focusInView } from '@/lib/focusInView';
import '@/styles/returningStaff.css';

interface ListReloadNoticeProps {
  message: string | null;
  /** Changes with every failure: a new failure is a new alert, heard again. */
  failure: number;
  /** Reads again; true when everything loaded. */
  onRetry: () => Promise<boolean>;
  /** Takes the keyboard's place when Try Again goes away (tabIndex -1). Never a button that pays. */
  placeRef: React.RefObject<HTMLElement | null>;
  testId: string;
}

const ListReloadNotice: React.FC<ListReloadNoticeProps> = ({
  message,
  failure,
  onRetry,
  placeRef,
  testId,
}) => {
  const [retrying, setRetrying] = useState<string | null>(null);
  const tryAgainRef = useRef<HTMLButtonElement>(null);
  const shown = retrying ?? message;

  const handleTryAgain = async () => {
    if (retrying) return;
    setRetrying(message);
    const loaded = await onRetry();
    // The button is about to go: its place goes to the words beside it, never to
    // Refresh, where a second Enter could pay.
    if (loaded && document.activeElement === tryAgainRef.current) focusInView(placeRef.current);
    setRetrying(null);
  };

  if (!shown) return null;
  return (
    <div data-testid={testId} className="returning-staff__reload">
      <InlineError key={failure} message={shown} />
      <Button
        ref={tryAgainRef}
        type="button"
        variant="secondary"
        size="sm"
        onClick={() => void handleTryAgain()}
        // Not `disabled`: that would drop the keyboard's place while the lists load.
        aria-disabled={retrying ? true : undefined}
        aria-busy={retrying ? true : undefined}
        className="returning-staff__try-again"
      >
        {retrying ? 'Trying Again...' : 'Try Again'}
      </Button>
    </div>
  );
};

export default ListReloadNotice;

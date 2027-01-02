/**
 * The buttons for one player, with the reason beside them when one fails (Equoria-korit.2).
 *
 * One click acts; nothing asks "are you sure". The pressed button is busy until the server
 * answers and keeps the focus meanwhile (Equoria-r4j5y). A keyboard player is never dropped at the
 * top of the page: a button that fails keeps the focus, one that is no longer offered hands it to
 * `fallback`, and after an answer the keyboard goes to the first new button.
 */

import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useFriendAction } from '@/hooks/api/useFriends';
import { useForgetOnPointerDown } from '@/hooks/useForgetOnPointerDown';
import type { FriendAction } from '@/lib/api/friends';
import { finalRefusals, refusalWords } from './friendWords';

const buttons: Record<
  FriendAction,
  { label: string; variant: 'secondary' | 'ghost'; name?: (_username: string) => string }
> = {
  ask: { label: 'Ask to be friends', variant: 'secondary' },
  accept: { label: 'Accept', variant: 'secondary', name: (username) => `Accept ${username}` },
  decline: { label: 'Decline', variant: 'ghost', name: (username) => `Decline ${username}` },
  withdraw: {
    label: 'Withdraw',
    variant: 'ghost',
    name: (username) => `Withdraw your request to ${username}`,
  },
  remove: { label: 'Remove', variant: 'ghost', name: (username) => `Remove ${username}` },
};

/**
 * How long a press counts for nothing after a line has changed. The lines close up and other
 * buttons move under the pointer: without this, a double click on Remove takes off two friends.
 */
const settleMs = 400;

/** These two say why the buttons changed, so they stay while the lists catch up. */
const explainingRefusals = new Set(['friendRequestGone', 'friendAlready']);

/** True when focus is on nothing, as after a focused button was disabled or taken away. */
export const focusIsLoose = () =>
  document.activeElement === null || document.activeElement === document.body;

/** A held Enter must not go on to press the button the focus moves to. */
const ignoreHeldKey = (event: React.KeyboardEvent) => {
  if (event.repeat) event.preventDefault();
};

export interface FriendActionsProps {
  username: string;
  offers: FriendAction[];
  /** When a line on this page last changed (performance.now), shared by all its lines. */
  changedAt: React.RefObject<number>;
  /** Runs when the server has done it, before the lists change. */
  onDone: (_action: FriendAction) => void;
  onRefused?: () => void;
  fallback: React.RefObject<HTMLElement | null>;
}

export function FriendActions({
  username,
  offers,
  changedAt,
  onDone,
  onRefused,
  fallback,
}: FriendActionsProps) {
  const pressed = useRef<{
    button: HTMLButtonElement;
    offer: FriendAction;
    byKeyboard: boolean;
  } | null>(null);
  /** No mouse or finger has touched the page since the press. */
  const stillHere = useRef(false);
  useForgetOnPointerDown(stillHere);
  const group = useRef<HTMLDivElement>(null);
  const action = useFriendAction(username, (done) => {
    changedAt.current = performance.now();
    onDone(done);
  });
  const { error, isPending, isSuccess, variables, reset } = action;
  const offered = offers.join(' ');
  /** The buttons that an explaining refusal is now shown under. */
  const explainedUnder = useRef<string | null>(null);

  // A refusal is about the button pressed. Once that button is gone the sentence is old, unless
  // it says why it went: that one stays until the buttons change once more.
  useEffect(() => {
    if (!error || variables === undefined) return;
    const gone = !offered.split(' ').includes(variables);
    if (!explainingRefusals.has(error.code ?? '')) {
      if (gone) reset();
    } else if (explainedUnder.current === null) {
      if (gone) explainedUnder.current = offered;
    } else if (offered !== explainedUnder.current) {
      reset();
    }
  }, [error, variables, offered, reset]);

  useEffect(() => {
    if (!error || !pressed.current) return;
    const { button } = pressed.current;
    pressed.current = null;
    // A button still on the page kept the focus while it was busy.
    if (!button.isConnected && stillHere.current && focusIsLoose()) {
      fallback.current?.focus({ preventScroll: true });
    }
  }, [error, fallback]);

  // The answer took the pressed button away: a keyboard player goes on to the first new one.
  useEffect(() => {
    const press = pressed.current;
    if (!press || isPending || !isSuccess || offered.split(' ').includes(press.offer)) return;
    pressed.current = null;
    if (!press.byKeyboard || !stillHere.current) return;
    const at = document.activeElement;
    if (focusIsLoose() || at === press.button || at === fallback.current) {
      (group.current?.querySelector('button') ?? fallback.current)?.focus({ preventScroll: true });
    }
  }, [isPending, isSuccess, offered, fallback]);

  const press = (offer: FriendAction, button: HTMLButtonElement, byKeyboard: boolean) => {
    if (performance.now() - changedAt.current < settleMs) return;
    pressed.current = { button, offer, byKeyboard };
    stillHere.current = true;
    explainedUnder.current = null;
    action.mutate(offer, { onError: (refused) => refused.code && onRefused?.() });
  };

  // `variables` is the button that failed. Once the lists offer another, that one is good.
  const spent =
    error !== null &&
    finalRefusals.has(error.code ?? '') &&
    variables !== undefined &&
    offers.includes(variables);

  return (
    <>
      {!spent && (
        <div ref={group} className="friend-actions">
          {offers.map((offer) => (
            <Button
              key={offer}
              type="button"
              variant={buttons[offer].variant}
              className={buttons[offer].variant === 'ghost' ? 'friend-actions__quiet' : undefined}
              disabled={isPending && variables !== offer}
              pending={isPending && variables === offer}
              keepFocusWhilePending
              aria-label={buttons[offer].name?.(username)}
              onClick={(event) => press(offer, event.currentTarget, event.detail === 0)}
              onKeyDown={ignoreHeldKey}
            >
              {buttons[offer].label}
            </Button>
          ))}
        </div>
      )}
      {error && (
        <p className="friend-refusal" role="alert">
          <AlertCircle className="friend-refusal__icon" aria-hidden="true" />
          <span>
            {refusalWords(error)}
            {error.code === 'friendYouBlocked' && (
              <>
                {' '}
                <Link to="/settings?section=blocked" className="friend-refusal__link">
                  Open Settings
                </Link>
              </>
            )}
          </span>
        </p>
      )}
    </>
  );
}

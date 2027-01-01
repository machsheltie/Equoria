/**
 * RecoveryAddressSection — "the way back in" (Finding 9, Equoria-6p398.11).
 *
 * Finding 5 (Equoria-6p398.5) made the email address what it always really was:
 * the account's recovery identity. Both ordinary write paths now answer 403, and
 * the address moves only through a staged request/confirm flow that had no
 * surface at all — while Settings still showed an editable Email input wired to
 * `useUpdateProfile`, a control that could no longer succeed.
 *
 * This is that surface, and it is deliberately NOT another form row. The
 * subject is the promise the flow keeps: *this is where Equoria writes to if you
 * are ever locked out, and it stays yours until a new one is confirmed*. So the
 * confirmed address stands as a fact first; changing it is a separate,
 * deliberate act behind a quiet disclosure — the same grammar the sibling
 * "Change Password" block in this panel already uses, so the Account panel keeps
 * one voice instead of gaining a second.
 *
 * Design notes:
 *  - The submit is a supporting action, not gold. `Save Changes` owns the
 *    Account panel's single gold primary (DESIGN.md, The One Gold Action Rule).
 *  - Feedback is Surface-Owned: failure is `InlineError` at the control, success
 *    is this section changing into its waiting state. No toast, no overlay
 *    (FRONTEND_ASYNC_STATE_DOCTRINE §3).
 *  - Fresh authentication is the current password alone: the one-time code box
 *    went with authenticator-app sign-in (owner ruling 2026-10-29, q305).
 */

import React, { useEffect, useRef, useState } from 'react';
import '@/styles/settings.css';
import { Mail, ShieldCheck, ShieldAlert, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, PasswordInput, FormField } from '@/components/ui/form';
import { InlineError, SectionLoading, ErrorState } from '@/components/ui/state';
import { useEmailChangeStatus, useRequestEmailChange } from '@/hooks/useAuth';
import { recoveryAddressMessage } from '@/lib/http/authErrorMessages';
import { emailSchema } from '@/lib/validation-schemas';

/** A field that cannot be typed in while the form sends looks like a disabled one. */
const sendingFieldLook = 'opacity-40 cursor-not-allowed';

/** Honest rendering of a server timestamp; never a plausible-looking guess. */
function formatLapses(value: string): string {
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return '—';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(parsed));
}

export const RecoveryAddressSection: React.FC = () => {
  const { data: status, isPending, isError, refetch } = useEmailChangeStatus();
  const {
    mutate: requestChange,
    data: staged,
    isPending: isSending,
    error: requestError,
  } = useRequestEmailChange();

  const [isChanging, setIsChanging] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [errorDismissed, setErrorDismissed] = useState(false);
  const openButton = useRef<HTMLButtonElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  /** The keyboard was in the form when a send put it away. */
  const sentByKeyboard = useRef(false);

  // The form goes after a send, and the keyboard to the button that takes its
  // place (Equoria-r4j5y).
  useEffect(() => {
    if (isChanging || !sentByKeyboard.current) return;
    sentByKeyboard.current = false;
    openButton.current?.focus();
  }, [isChanging]);

  /**
   * Clear a field's error the moment the player starts correcting it — leaving
   * it up while she retypes reads as though the correction were being rejected
   * too.
   */
  const clearFieldError = (field: string) =>
    setFieldErrors((previous) => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });

  /**
   * A locally staged change wins over the server read: the read may race the
   * mutation, and a surface that forgot what the player just did would be
   * lying about the state of her own account.
   */
  const waiting = staged
    ? {
        // The player just typed this address, so showing it back to her in full
        // tells her nothing she does not already know.
        email: staged.pendingEmail,
        expiresAt: staged.expiresAt,
        // The cooldown is not in the staging response, so it is read from the
        // status query — which `useRequestEmailChange` invalidates on success.
        // Because `waiting` is derived during render rather than captured at
        // staging time, the sentence appears as soon as that refetch lands,
        // instead of only after the player happens to reload the page.
        resendAvailableAt: status?.pending?.resendAvailableAt ?? null,
        noticeDelivered: staged.noticeDelivered,
      }
    : status?.pending
      ? {
          // A later read reports it MASKED, and the surface must not try to
          // reconstruct it — recognition is all this state needs.
          email: status.pending.maskedEmail,
          expiresAt: status.pending.expiresAt,
          resendAvailableAt: status.pending.resendAvailableAt,
          noticeDelivered: true,
        }
      : null;

  /** Clear the typed values and put the form away. */
  const clearForm = () => {
    setIsChanging(false);
    setNewEmail('');
    setPassword('');
    setFieldErrors({});
  };

  /**
   * Opening or cancelling the form hides the previous attempt's failure without
   * calling the mutation's `reset()`: reset would also drop `data`, and `data`
   * is the only record that a change was just staged while the status refetch
   * is still in flight. Dismissing is a view concern, so it lives in view state.
   */
  const cancelForm = () => {
    clearForm();
    setErrorDismissed(true);
  };

  /** Success: put the form away and keep what the mutation reported. */
  const finishForm = () => {
    const active = document.activeElement;
    sentByKeyboard.current =
      !!active &&
      !!submitButton.current?.form?.contains(active) &&
      active.matches(':focus-visible');
    clearForm();
  };

  const openForm = () => {
    setErrorDismissed(true);
    setFieldErrors({});
    setIsChanging(true);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (isSending) return; // one submit costs exactly one request

    const errors: Record<string, string> = {};
    const parsedEmail = emailSchema.safeParse(newEmail);
    if (!parsedEmail.success) {
      errors.email = parsedEmail.error.issues[0]?.message ?? 'Enter a valid email address.';
    } else if (status && parsedEmail.data === status.email.toLowerCase()) {
      errors.email = 'That is already the address on this account.';
    }
    if (password.length === 0) {
      errors.password = 'Enter your current Equoria password.';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setErrorDismissed(false);
    requestChange(
      {
        email: parsedEmail.success ? parsedEmail.data : newEmail,
        password,
      },
      { onSuccess: finishForm }
    );
  };

  const body = () => {
    if (isPending) {
      return <SectionLoading label="Reading your recovery address" />;
    }

    if (isError || !status) {
      return (
        <ErrorState
          title="Could not read your recovery address"
          message="We could not reach the stable just now. Nothing has changed."
          retry={{ label: 'Try Again', onClick: () => refetch() }}
        />
      );
    }

    return (
      <div className="settings-recovery__details">
        {/* The standing fact, not a form row. */}
        <div className="settings-recovery__address">
          <Mail className="settings-recovery__mail" aria-hidden="true" />
          <div className="settings-recovery__identity">
            <p className="settings-copy settings-recovery__email text-role-primary">
              {status.email}
            </p>
            {/* Never colour alone — icon and word together. */}
            <p className="settings-recovery__verification text-role-secondary">
              {status.emailVerified ? (
                <>
                  <ShieldCheck
                    className="settings-recovery__badge settings-recovery__badge--verified"
                    aria-hidden="true"
                  />
                  <span>Verified</span>
                </>
              ) : (
                <>
                  <ShieldAlert
                    className="settings-recovery__badge settings-recovery__badge--unverified"
                    aria-hidden="true"
                  />
                  <span>Not yet verified</span>
                </>
              )}
            </p>
          </div>
        </div>

        {waiting && (
          <div
            role="status"
            data-testid="recovery-address-waiting"
            className="settings-recovery__waiting"
          >
            <p className="settings-recovery__letter">
              <Clock
                className="settings-recovery__badge settings-recovery__clock"
                aria-hidden="true"
              />
              <span>
                A letter is waiting at{' '}
                <strong className="settings-recovery__email">{waiting.email}</strong>.
              </span>
            </p>
            <p className="settings-note text-role-secondary">
              Open it from that inbox to finish the move. Until you do,{' '}
              <span className="settings-recovery__email">{status.email}</span> is still your way
              back in.
            </p>
            <p className="settings-note text-role-secondary">
              The link lapses on {formatLapses(waiting.expiresAt)}.
            </p>
            {/* Both of these are real consequences the backend enforces, and a
                player only ever met them by accident before: the password paths
                revoke pending changes (`revokePendingEmailChanges`), and a
                second request inside the cooldown answers 429. Saying them here
                is the difference between a warning and a surprise. */}
            <p className="settings-note text-role-secondary">
              Changing your password cancels this move — do that instead if you did not ask for it.
            </p>
            {waiting.resendAvailableAt && (
              <p className="settings-note text-role-secondary">
                Need a new link? You can send one from {formatLapses(waiting.resendAvailableAt)}.
              </p>
            )}
            {!waiting.noticeDelivered && (
              <p className="settings-note text-role-secondary">
                We couldn&rsquo;t send the heads-up to your current address, but the change is
                waiting all the same.
              </p>
            )}
          </div>
        )}

        {!isChanging ? (
          <Button
            ref={openButton}
            type="button"
            variant="secondary"
            className="settings-panel__action"
            onClick={openForm}
          >
            {waiting ? 'Choose a different address' : 'Use a different address'}
          </Button>
        ) : (
          <form onSubmit={handleSubmit} className="settings-form" noValidate>
            <FormField
              label="New Email Address"
              htmlFor="recovery-new-email"
              description="We will send a confirmation there. Nothing moves until you open it."
              error={fieldErrors.email}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  name="newEmail"
                  type="email"
                  value={newEmail}
                  onChange={(event) => {
                    setNewEmail(event.target.value);
                    clearFieldError('email');
                  }}
                  // Not `disabled`, which would drop the keyboard from the field.
                  readOnly={isSending}
                  className={isSending ? sendingFieldLook : undefined}
                  autoComplete="email"
                  placeholder="you@example.com"
                />
              )}
            </FormField>

            <FormField
              label="Current Password"
              htmlFor="recovery-password"
              description="Proving it is you, right now — not just that you are signed in."
              error={fieldErrors.password}
            >
              {(fieldProps) => (
                <PasswordInput
                  {...fieldProps}
                  name="recoveryPassword"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    clearFieldError('password');
                  }}
                  readOnly={isSending}
                  className={isSending ? sendingFieldLook : undefined}
                  autoComplete="current-password"
                />
              )}
            </FormField>

            {requestError && !errorDismissed && (
              <InlineError
                message={
                  recoveryAddressMessage(requestError) ??
                  'That did not work. Check your details and try again.'
                }
                className="settings-recovery__error"
              />
            )}

            {/* Dismissive first, affirmative last — the panel's own order. */}
            <div className="settings-form__actions">
              <Button
                type="button"
                variant="outline"
                className="settings-panel__action"
                onClick={cancelForm}
                disabled={isSending}
              >
                Cancel
              </Button>
              <Button
                ref={submitButton}
                type="submit"
                variant="secondary"
                className="settings-panel__action"
                pending={isSending}
                keepFocusWhilePending
                data-testid="recovery-address-submit"
              >
                Send the Confirmation
              </Button>
            </div>
          </form>
        )}
      </div>
    );
  };

  return (
    <section
      aria-labelledby="recovery-address-heading"
      data-testid="settings-recovery-address"
      className="settings-recovery"
    >
      <div className="settings-recovery__heading">
        <h3 id="recovery-address-heading" className="type-label">
          The Way Back In
        </h3>
        <p className="settings-note text-role-secondary">
          If you are ever locked out, this is the address Equoria writes to. It stays yours until a
          new one is confirmed.
        </p>
      </div>
      {body()}
    </section>
  );
};

export default RecoveryAddressSection;

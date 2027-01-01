/**
 * AccountSection (extracted from SettingsPage — Equoria-qk3vi)
 *
 * Presentational Account-settings panel: username/email form and inline
 * change-password form. All state and mutation handlers live in the
 * SettingsPage container and are passed in as props, so behavior is
 * identical to the pre-split inline block.
 *
 * There is no delete-account control: players cannot delete their accounts
 * (owner ruling, Equoria-gfany). The former Danger Zone was removed.
 *
 * Design-system migration (Equoria-o5hub.22):
 * - Panel: Surface variant="panel" (was raw .glass-panel div).
 * - Fields: canonical Input/PasswordInput + FormField (was hand-rolled
 *   inputs with raw white/NN palette classes).
 * - Action hierarchy (DECISIONS.md §5): ONE gold primary per surface —
 *   "Save Changes". Password reveal/submit are secondary, password Cancel
 *   is outline.
 * - Headings: type-section-heading for the panel h2; type-label for
 *   subsection h3s; dividers use --glass-border.
 */

import React, { useLayoutEffect, useRef } from 'react';
import '@/styles/settings.css';
import { Button } from '@/components/ui/button';
import { Surface } from '@/components/ui/Surface';
import { Input, PasswordInput, FormField, Switch } from '@/components/ui/form';
import { InlineError } from '@/components/ui/state';
import { useForgetOnPointerDown } from '@/hooks/useForgetOnPointerDown';
import { RecoveryAddressSection } from './RecoveryAddressSection';

export interface AccountSectionProps {
  username: string;
  onUsernameChange: (_value: string) => void;
  onSaveAccount: () => void;
  isSavingAccount: boolean;
  /** True when there is nothing to save, so Save Changes cannot be pressed (q173). */
  saveAccountDisabled?: boolean;
  /** Authored copy for a refused account save, shown at Save Changes (q161). */
  saveAccountError?: string;

  /** False for staff: the setting is for players only, and the server refuses it. */
  offersEmailLoginCode?: boolean;
  emailLoginCodeEnabled?: boolean;
  onEmailLoginCodeChange?: (_enabled: boolean) => void;
  isUpdatingEmailLoginCode?: boolean;
  emailLoginCodeError?: string;
  emailLoginCodeSuccess?: string;

  showPasswordForm: boolean;
  onShowPasswordForm: () => void;
  oldPassword: string;
  newPassword: string;
  confirmPassword: string;
  onOldPasswordChange: (_value: string) => void;
  onNewPasswordChange: (_value: string) => void;
  onConfirmPasswordChange: (_value: string) => void;
  onChangePassword: (_e: React.FormEvent) => void;
  onResetPasswordForm: () => void;
  isChangingPassword: boolean;
  /** Authored copy for a refused password change, shown at the form (q161). */
  changePasswordError?: string;
}

export const AccountSection: React.FC<AccountSectionProps> = ({
  username,
  onUsernameChange,
  onSaveAccount,
  isSavingAccount,
  saveAccountDisabled = false,
  saveAccountError,
  offersEmailLoginCode = false,
  emailLoginCodeEnabled = false,
  onEmailLoginCodeChange = () => {},
  isUpdatingEmailLoginCode = false,
  emailLoginCodeError,
  emailLoginCodeSuccess,
  showPasswordForm,
  onShowPasswordForm,
  oldPassword,
  newPassword,
  confirmPassword,
  onOldPasswordChange,
  onNewPasswordChange,
  onConfirmPasswordChange,
  onChangePassword,
  onResetPasswordForm,
  isChangingPassword,
  changePasswordError,
}) => {
  const usernameField = useRef<HTMLInputElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  /** Save Changes was last pressed by keyboard: such a click counts no presses. */
  const savedByKeyboard = useRef(false);

  // After a save there is nothing left to save, so Save Changes is disabled and the
  // keyboard goes to the saved name (Equoria-r4j5y). A mouse press moves nothing; a
  // player who has moved elsewhere, also to blank page, stays there.
  useLayoutEffect(() => {
    if (isSavingAccount || !saveAccountDisabled || !savedByKeyboard.current) return;
    savedByKeyboard.current = false;
    const active = document.activeElement;
    // The browser has already taken the focus off the disabled button.
    if (active === saveButton.current || active === document.body) usernameField.current?.focus();
  }, [isSavingAccount, saveAccountDisabled]);
  useForgetOnPointerDown(savedByKeyboard);

  return (
    <Surface variant="panel" className="settings-panel" data-testid="settings-account">
      <h2 className="type-section-heading">Account Settings</h2>

      <div className="settings-account__profile">
        <FormField label="Username" htmlFor="settings-username">
          {(fieldProps) => (
            <Input
              {...fieldProps}
              ref={usernameField}
              type="text"
              value={username}
              onChange={(e) => onUsernameChange(e.target.value)}
              autoComplete="username"
            />
          )}
        </FormField>

        <Button
          ref={saveButton}
          type="button"
          className="settings-panel__action"
          onClick={(event) => {
            savedByKeyboard.current = event.detail === 0;
            onSaveAccount();
          }}
          pending={isSavingAccount}
          keepFocusWhilePending
          // The saved name can arrive before the save ends, and "nothing to save"
          // must not take the focus off a button that is still busy.
          disabled={saveAccountDisabled && !isSavingAccount}
          data-testid="settings-save-account"
        >
          Save Changes
        </Button>
        {saveAccountError && <InlineError message={saveAccountError} />}
      </div>

      {offersEmailLoginCode && (
        <div className="settings-account__group" data-testid="settings-email-login-code">
          <h3 className="type-label settings-account__code-heading">Email sign-in codes</h3>
          <p className="settings-account__code-copy text-role-secondary">
            Every time you sign in, we&apos;ll email you a short code to enter after your password.
          </p>
          <div className="settings-account__code-setting">
            <div>
              <p className="settings-switch__title text-role-primary">
                Require email sign-in codes
              </p>
              <p className="settings-note text-role-muted" aria-live="polite">
                Email sign-in codes are currently {emailLoginCodeEnabled ? 'on' : 'off'}.
              </p>
            </div>
            <Switch
              checked={emailLoginCodeEnabled}
              onCheckedChange={onEmailLoginCodeChange}
              disabled={isUpdatingEmailLoginCode}
              aria-label="Email sign-in codes"
            />
          </div>
          {isUpdatingEmailLoginCode && (
            <p role="status" className="settings-account__code-status text-role-secondary">
              Saving email sign-in codes…
            </p>
          )}
          {!isUpdatingEmailLoginCode && emailLoginCodeSuccess && (
            <p role="status" className="settings-account__code-status text-role-secondary">
              {emailLoginCodeSuccess}
            </p>
          )}
          {emailLoginCodeError && <InlineError message={emailLoginCodeError} />}
        </div>
      )}

      {/* The recovery address (Equoria-6p398.11). It owns its own server read and
        its own staged mutation, so it is composed here rather than threaded
        through this shell's props — no other section needs that state. It sits
        above Change Password because both are credentials-class acts and this is
        the one the removed Email field used to sit in. */}
      <div className="settings-account__group">
        <RecoveryAddressSection />
      </div>

      <div className="settings-account__group">
        <h3 className="type-label settings-account__password-heading">Change Password</h3>

        {!showPasswordForm ? (
          <Button
            type="button"
            variant="secondary"
            className="settings-panel__action"
            onClick={onShowPasswordForm}
            data-testid="settings-show-password-form"
          >
            Update Password
          </Button>
        ) : (
          <form
            onSubmit={onChangePassword}
            className="settings-form"
            data-testid="settings-password-form"
          >
            <FormField label="Current Password" htmlFor="settings-old-password">
              {(fieldProps) => (
                <PasswordInput
                  {...fieldProps}
                  value={oldPassword}
                  onChange={(e) => onOldPasswordChange(e.target.value)}
                  autoComplete="current-password"
                />
              )}
            </FormField>

            <FormField label="New Password (min 12 characters)" htmlFor="settings-new-password">
              {(fieldProps) => (
                <PasswordInput
                  {...fieldProps}
                  value={newPassword}
                  onChange={(e) => onNewPasswordChange(e.target.value)}
                  autoComplete="new-password"
                  minLength={12}
                />
              )}
            </FormField>

            <FormField label="Confirm New Password" htmlFor="settings-confirm-password">
              {(fieldProps) => (
                <PasswordInput
                  {...fieldProps}
                  value={confirmPassword}
                  onChange={(e) => onConfirmPasswordChange(e.target.value)}
                  autoComplete="new-password"
                  minLength={12}
                />
              )}
            </FormField>

            {/* Action placement aligned with the Profile edit form: dismissive
              action first, affirmative action last (closure gate §13.8). */}
            <div className="settings-form__actions">
              <Button
                type="button"
                variant="outline"
                className="settings-panel__action"
                onClick={onResetPasswordForm}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="secondary"
                className="settings-panel__action"
                pending={isChangingPassword}
                keepFocusWhilePending
                data-testid="settings-submit-password"
              >
                Change Password
              </Button>
            </div>
            {changePasswordError && <InlineError message={changePasswordError} />}
          </form>
        )}
      </div>
    </Surface>
  );
};

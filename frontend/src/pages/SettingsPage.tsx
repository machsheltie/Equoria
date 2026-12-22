/**
 * Settings Page
 *
 * Story 9B-4: Settings Page — account preferences and display settings for
 * the Equoria application.
 *
 * Sections:
 * 1. Account — username, recovery address, password change
 * 2. Display — accessibility preferences (applied by DisplayPreferencesApplier)
 * 3. Sound — sound-effects master toggle + previews
 * 4. Muted & Blocked — undo a mute or block (Equoria-10fyr; the section owns its query;
 *    `/settings?section=blocked` opens it)
 *
 * Owner ruling 2026-10-28 (q247, Equoria-apfwp): the Display switches work and
 * the Notifications switches are removed — nothing ever read them.
 *
 * Equoria-ocn9 (2026-04-23): Account section is no longer a façade.
 * - Inputs are controlled and seeded from useAuth().user.
 * - Save Changes calls useUpdateProfile() (PUT /api/v1/auth/profile).
 * - Update Password reveals an inline form and calls useChangePassword()
 *   (POST /api/v1/auth/change-password). On success the server invalidates all
 *   sessions; we sign the user out client-side to match.
 * - Equoria-gfany: there is no Delete Account control. Players cannot delete
 *   their accounts (owner ruling); the modal, hook and API call were removed
 *   and the server refuses both deletion routes.
 *
 * Equoria-qk3vi: decomposed under the 600-line cap. This file is now the
 * container — it owns ALL state, hooks, and mutation handlers and passes
 * them as props to presentational section components under `pages/settings/`
 * (AccountSection, DisplaySection, SoundSection).
 * Behavior is unchanged.
 */

import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, Settings } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import PageHeader from '@/components/layout/PageHeader';
import { PageContainer } from '@/components/layout/PageContainer';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { useUpdatePreferences } from '@/hooks/api/useUpdatePreferences';
import {
  useUpdateProfile,
  useChangePassword,
  useLogout,
  useUpdateEmailLoginCode,
} from '@/hooks/useAuth';
import { useSound } from '@/hooks/useSound';
import type { UserPreferences } from '@/lib/api-client';
import { sections, defaultPreferences, type DisplayKey } from './settings/constants';
import { AccountSection } from './settings/AccountSection';
import {
  actionMessageFor,
  changePasswordMessageFor,
  savePreferenceRefused,
  saveProfileRefused,
} from '@/lib/http/actionMessage';
import { emailLoginCodeMessage } from '@/lib/http/authErrorMessages';
import { DisplaySection } from './settings/DisplaySection';
import { SoundSection } from './settings/SoundSection';
import { BlockedPlayersSection } from './settings/BlockedPlayersSection';

const SettingsPage: React.FC = () => {
  // Equoria-10fyr: `?section=blocked` opens a section directly (the forum's
  // hidden-post note links to Muted & Blocked). Unknown values open Account.
  const [searchParams] = useSearchParams();
  const askedSection = searchParams.get('section');
  const [activeSection, setActiveSection] = useState<string>(() =>
    sections.some((section) => section.id === askedSection) ? (askedSection as string) : 'account'
  );

  const { user } = useAuth();
  const updatePreferences = useUpdatePreferences();
  const updateProfile = useUpdateProfile();
  const updateEmailLoginCode = useUpdateEmailLoginCode();
  const changePassword = useChangePassword();
  const logout = useLogout();
  const queryClient = useQueryClient();
  const { soundEnabled, setSoundEnabled, playSound } = useSound();

  // -------- Account form state (controlled, seeded from user) --------
  // Equoria-6p398.11 (Finding 9): `email` is gone from this form. The address is
  // the account's recovery identity and moves only through the staged
  // request/confirm flow (Finding 5) — `PUT /auth/profile` answers a changed
  // address with 403, so the old field could no longer succeed. The replacement
  // surface is `pages/settings/RecoveryAddressSection`, which owns its own state.
  const [username, setUsername] = useState<string>(user?.username ?? '');
  const [emailLoginCodeTarget, setEmailLoginCodeTarget] = useState<boolean | null>(null);
  const [emailLoginCodeSuccess, setEmailLoginCodeSuccess] = useState<string | null>(null);

  // Equoria-ocn9 review fix: re-sync the local form state from the server
  // ONLY when the local state still matches the value we last seeded.
  // Tracking the last-seeded value (not just "non-empty") fixes two bugs
  // the original `prev === ''` check produced:
  //   1. Clearing a field intentionally would be undone on the next user
  //      object refetch (focus refetch is common with React Query).
  //   2. After a save, server-side normalization (trim/lowercase) was
  //      never reflected back into the form, so subsequent saves
  //      re-submitted the user's un-normalized text indefinitely.
  // With this pattern: the form is always in sync with the server until
  // the user starts typing; once they type, the form holds their input
  // until they save (or until the user switches identity entirely).
  const lastSeededRef = useRef<{ username: string }>({
    username: user?.username ?? '',
  });
  useEffect(() => {
    if (!user) return;
    setUsername((prev) => (prev === lastSeededRef.current.username ? (user.username ?? '') : prev));
    lastSeededRef.current = {
      username: user.username ?? '',
    };
  }, [user]);

  // Owner ruling q173 (no pop-ups): with nothing changed, Save Changes is
  // disabled rather than answering with a "No changes to save" message.
  const accountUnchanged = !user || !username.trim() || username === user.username;

  const handleSaveAccount = () => {
    if (!user || accountUnchanged) return;
    // Success is the page itself: the saved username stays in the field and the
    // button goes back to disabled. A refusal is shown at Save Changes by
    // AccountSection (owner ruling 2026-10-28, q161), never the server's own
    // message.
    updateProfile.mutate({ username: username.trim() });
  };

  const handleEmailLoginCodeChange = (enabled: boolean) => {
    setEmailLoginCodeTarget(enabled);
    setEmailLoginCodeSuccess(null);
    updateEmailLoginCode.mutate(enabled, {
      onSuccess: (result) => {
        setEmailLoginCodeSuccess(
          `Email sign-in codes are now ${result.emailLoginCodeEnabled ? 'enabled' : 'disabled'}.`
        );
      },
    });
  };

  // -------- Password change form state --------
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  // A form the player has not filled in correctly is explained at the password
  // form itself (owner ruling q173: errors beside the action, no pop-ups).
  const [passwordFormError, setPasswordFormError] = useState<string | null>(null);

  const resetPasswordForm = () => {
    setOldPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordFormError(null);
    setShowPasswordForm(false);
  };

  const passwordProblem = (): string | null => {
    if (!oldPassword || !newPassword || !confirmPassword)
      return 'All password fields are required.';
    if (newPassword.length < 12) return 'New password must be at least 12 characters.';
    if (newPassword !== confirmPassword) return 'New password and confirmation do not match.';
    if (newPassword === oldPassword) return 'New password must differ from the current password.';
    return null;
  };

  const handleChangePassword = (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem();
    setPasswordFormError(problem);
    if (problem) {
      // An earlier server refusal must not sit beside the new explanation.
      changePassword.reset();
      return;
    }
    changePassword.mutate(
      { oldPassword, newPassword },
      {
        // Success is the page itself: the player is signed out and taken to
        // the login page (below). No pop-up.
        onSuccess: () => {
          resetPasswordForm();
          // Code-review chunk-A fix: cross-tab cache invalidation. The server
          // invalidates all sessions on password change, but other tabs in
          // this browser still hold cached identity / horse / balance data
          // in React Query until their next request 401s — a brief window
          // where stale PII is readable. Synchronously clear the cache and
          // dispatch a storage event so siblings detect the password change
          // immediately via window.addEventListener('storage', …).
          queryClient.clear();
          try {
            // setItem-then-removeItem fires a storage event in OTHER tabs
            // (the originating tab gets nothing). The flag value is
            // deliberately a timestamp so identical replays still trigger
            // the storage handler.
            const flagKey = 'equoria:forceLogoutAt';
            localStorage.setItem(flagKey, String(Date.now()));
            localStorage.removeItem(flagKey);
          } catch {
            // localStorage may be unavailable (quota / private mode); cache
            // clear above is the primary defense, the storage event is a
            // secondary nicety.
          }
          // Equoria-ocn9 review fix: the server invalidates all sessions on
          // a password change (CWE-613). The client must follow. Previously
          // we called `logout.mutate()` and left it at that — but if logout
          // failed (e.g. CSRF token already invalidated, network blip), the
          // user would be left in a zombie state: client thinks logged-in,
          // server returns 401 to every request, no recovery path.
          // Hard-redirect to /login regardless of mutate outcome.
          logout.mutate(undefined, {
            onSettled: () => {
              window.location.href = '/login';
            },
          });
        },
        // A refusal is shown at the password form (q161; Equoria-c1sg6).
      }
    );
  };

  // -------- Preferences (display + sound) --------
  const merged: UserPreferences = {
    ...defaultPreferences,
    ...(user?.preferences ?? {}),
  };

  // Sync server soundEnabled to localStorage on first load so the hook
  // and other in-memory consumers see the authoritative server value.
  const serverSoundEnabled = user?.preferences?.soundEnabled;
  const setSoundEnabledRef = setSoundEnabled;
  useEffect(() => {
    if (typeof serverSoundEnabled === 'boolean') {
      setSoundEnabledRef(serverSoundEnabled);
    }
  }, [serverSoundEnabled, setSoundEnabledRef]);

  const display = {
    reducedMotion: merged.reducedMotion,
    highContrast: merged.highContrast,
    compactCards: merged.compactCards,
  };

  // The switch whose save was refused, with authored copy shown beside it
  // (q161; Equoria-c1sg6), never the server's own message.
  const [preferenceError, setPreferenceError] = useState<{
    key: keyof UserPreferences;
    message: string;
  } | null>(null);

  const persist = (updates: Partial<UserPreferences>) => {
    const key = Object.keys(updates)[0] as keyof UserPreferences;
    setPreferenceError(null);
    updatePreferences.mutate(updates, {
      onError: (err) => {
        setPreferenceError({ key, message: actionMessageFor(err, savePreferenceRefused) });
      },
    });
  };

  const setDisp = (key: DisplayKey) => (val: boolean) => {
    persist({ [key]: val } as Partial<UserPreferences>);
  };

  return (
    <div className="min-h-screen" data-testid="settings-page">
      <PageContainer variant="content" padded={false} className="pb-12">
        <PageHeader
          title="Settings"
          subtitle="Manage your account preferences and application settings."
          icon={<Settings className="w-5 h-5 text-[var(--gold-400)]" aria-hidden="true" />}
          className="mb-6"
        />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          {/* Sidebar Nav */}
          <nav
            className="md:col-span-1 space-y-1"
            aria-label="Settings sections"
            data-testid="settings-nav"
          >
            {sections.map((section) => (
              <button
                key={section.id}
                onClick={() => setActiveSection(section.id)}
                aria-current={activeSection === section.id || undefined}
                className={cn(
                  'w-full flex items-center justify-between px-4 py-2.5 rounded-[var(--radius-md)] text-sm font-medium transition-all',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold-bright)]',
                  activeSection === section.id
                    ? 'bg-[var(--glass-bg)] text-[var(--gold-light)] border border-[var(--glass-border)]'
                    : 'text-role-secondary hover:text-[var(--text-primary)] hover:bg-[var(--glass-surface-subtle-bg)]'
                )}
                data-testid={`settings-nav-${section.id}`}
              >
                <span className="flex items-center gap-2">
                  {section.icon}
                  {section.title}
                </span>
                {activeSection === section.id && (
                  <ChevronRight className="w-3 h-3 text-[var(--gold-light)] opacity-60" />
                )}
              </button>
            ))}
          </nav>

          {/* Section Content */}
          <div className="md:col-span-3">
            {activeSection === 'account' && (
              <AccountSection
                username={username}
                onUsernameChange={setUsername}
                onSaveAccount={handleSaveAccount}
                isSavingAccount={updateProfile.isPending}
                saveAccountDisabled={accountUnchanged}
                saveAccountError={
                  updateProfile.isError
                    ? actionMessageFor(updateProfile.error, saveProfileRefused)
                    : undefined
                }
                offersEmailLoginCode={(user?.role ?? 'user') === 'user'}
                emailLoginCodeEnabled={user?.emailLoginCodeEnabled === true}
                onEmailLoginCodeChange={handleEmailLoginCodeChange}
                isUpdatingEmailLoginCode={updateEmailLoginCode.isPending}
                emailLoginCodeError={
                  updateEmailLoginCode.isError
                    ? (emailLoginCodeMessage(
                        updateEmailLoginCode.error,
                        emailLoginCodeTarget === true
                      ) ?? undefined)
                    : undefined
                }
                emailLoginCodeSuccess={emailLoginCodeSuccess ?? undefined}
                showPasswordForm={showPasswordForm}
                onShowPasswordForm={() => setShowPasswordForm(true)}
                oldPassword={oldPassword}
                newPassword={newPassword}
                confirmPassword={confirmPassword}
                onOldPasswordChange={setOldPassword}
                onNewPasswordChange={setNewPassword}
                onConfirmPasswordChange={setConfirmPassword}
                onChangePassword={handleChangePassword}
                onResetPasswordForm={resetPasswordForm}
                isChangingPassword={changePassword.isPending}
                changePasswordError={
                  passwordFormError ??
                  (changePassword.isError
                    ? changePasswordMessageFor(changePassword.error)
                    : undefined)
                }
              />
            )}

            {activeSection === 'display' && (
              <DisplaySection display={display} setDisp={setDisp} saveError={preferenceError} />
            )}

            {activeSection === 'sound' && (
              <SoundSection
                soundChecked={merged.soundEnabled ?? soundEnabled}
                soundEnabled={soundEnabled}
                onToggleSound={(val) => {
                  setSoundEnabled(val);
                  persist({ soundEnabled: val });
                  // Play a sample click so the user hears the change take effect
                  if (val) {
                    playSound('click');
                  }
                }}
                playSound={playSound}
                saveError={
                  preferenceError?.key === 'soundEnabled' ? preferenceError.message : undefined
                }
              />
            )}

            {activeSection === 'blocked' && <BlockedPlayersSection />}
          </div>
        </div>
      </PageContainer>
    </div>
  );
};

export default SettingsPage;

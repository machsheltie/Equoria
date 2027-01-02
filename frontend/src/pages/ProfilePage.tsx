/**
 * Profile Page — Celestial Night design
 *
 * Allows users to view and edit their profile information.
 * Uses Zod validation and the dark Celestial Night visual style.
 *
 * Story 2.1: Profile Management - AC-1 through AC-6
 *
 * Design-system migration (Equoria-o5hub.22):
 * - PageHero → PageHeader (operational/management page, no location artwork).
 * - Local max-w-md/px-* wrapper → PageContainer variant="narrow" (DECISIONS §1;
 *   gutters belong to the DashboardLayout shell).
 * - One mega glass-panel containing nested cards → per-section Surface panels;
 *   the subtle wrapper around ActivityFeed was removed
 *   because that component (and StatisticsCard) renders its own framed
 *   items — wrapping them was card-in-card.
 * - Loading → PageLoading; error → ErrorState with a real retry (refetch).
 * - celestial-input × 2 → canonical Input/Textarea + FormField (validation
 *   timing, name attrs, autocomplete, length limits, and counter preserved —
 *   the e2e contract in tests/e2e/profile-edit.spec.ts depends on them).
 * - Balance → canonical Currency (variant="balance").
 * - Page-local copyright footer removed — the DashboardLayout shell owns the
 *   app footer; the duplicate was an auth-layout leftover.
 *
 * Equoria-kgush (owner ruling 2026-10-28, q250): the player's page and her
 * stable's page are one page. The stable has its own name, edited here beside
 * the username; saving it never renames the account. A failed save is shown
 * at the form.
 *
 * Equoria-b2nbt: only the boxes she has changed are held here, and only they are
 * saved. The others show what was last read, which the server may have passed.
 * A failed re-read leaves the form standing.
 *
 * Equoria-8hdvd: after a save with no answer this page reads the profile again at
 * once, and again at Cancel or an unchanged Save while it is not sure.
 */

import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { User, FileText, Save, X, Home } from 'lucide-react';
import PageHeader from '@/components/layout/PageHeader';
import { AvatarEntryLink } from '@/components/avatar/AvatarEntryLink';
import { CrestEntryLink } from '@/components/crest/CrestEntryLink';
import { PageContainer } from '@/components/layout/PageContainer';
import { Surface } from '@/components/ui/Surface';
import { PageLoading, ErrorState, InlineError } from '@/components/ui/state';
import Currency from '@/components/ui/Currency';
import { Input, Textarea, FormField } from '@/components/ui/form';
import XPLevelDisplay from '../components/common/XPLevelDisplay';
import StatisticsCard from '../components/common/StatisticsCard';
import ActivityFeed from '../components/common/ActivityFeed';
import { StatisticType } from '../lib/statistics-utils';
import { ActivityType, type Activity } from '../lib/activity-utils';
import { profileSchema, type ProfileFormData } from '../lib/validation-schemas';
import { uiText } from '../lib/constants';
import {
  bioMaxLength,
  stableNameMaxLength,
  stableNameMinLength,
  usernameMaxLength,
  usernameMinLength,
} from '../constants/profileTextLimits';
import { characterCount, stableNameCount } from '../lib/utils/textLength';
import { useLimitedText } from '../hooks/useLimitedText';
import { useProfile, useUpdateProfile } from '../hooks/useAuth';
import { readUnsureProfile } from '../lib/utils/profileCache';
import type { ApiError } from '@/lib/http/types';
import { userMessageFor } from '@/lib/http/userMessage';
import { actionMessageFor, notSavedWords, saveProfileRefused } from '@/lib/http/actionMessage';
import { Button } from '@/components/ui/button';
import { useActivityFeed, useUserProgress } from '../hooks/api/useUserProgress';
import { useUserCompetitionStats } from '../hooks/api/useUserCompetitionStats';

/** The server's own length refusals. They have no code, and no other server text is shown. */
const lengthReasons = [
  `Bio must be ${bioMaxLength} characters or less`,
  `Username must be between ${usernameMinLength} and ${usernameMaxLength} characters`,
  `Stable name must be between ${stableNameMinLength} and ${stableNameMaxLength} characters`,
];

type TypedText = { playerId?: string; fields: Partial<ProfileFormData> };

function whyNotSaved(error: ApiError | null): string {
  const reason = lengthReasons.find((known) => known === error?.message);
  return reason ? `${reason}.` : actionMessageFor(error, saveProfileRefused);
}

const ProfilePage: React.FC = () => {
  const { data: profileData, isLoading, isError, refetch } = useProfile();
  const {
    mutate: updateProfile,
    isPending,
    isError: isSaveError,
    error: saveError,
    reset: resetSave,
  } = useUpdateProfile();
  const queryClient = useQueryClient();
  const userId = profileData?.user?.id ?? 0;
  const {
    data: activityItems = [],
    isLoading: isActivityLoading,
    isError: isActivityError,
    error: activityError,
  } = useActivityFeed(userId);
  const {
    data: progressData,
    isLoading: isProgressLoading,
    isError: isProgressError,
    error: progressError,
    refetch: refetchProgress,
    isFetching: isProgressFetching,
  } = useUserProgress(userId);
  // Competitions WON come from the competition-stats endpoint (`totalWins`);
  // /progress only carries entries (`totalCompetitions`) — Equoria-4z3i9.
  const {
    data: competitionStats,
    isLoading: isWinsLoading,
    error: winsError,
    refetch: refetchWins,
  } = useUserCompetitionStats(profileData?.user?.id ?? null);

  const playerId = profileData?.user?.id;
  const stored: ProfileFormData = {
    username: profileData?.user?.username || '',
    bio: profileData?.user?.bio || '',
    stableName: profileData?.user?.stableName ?? '',
  };
  // Only what she changed, and whose it is: another player's page never shows it.
  const [typed, setTyped] = useState<TypedText>({ fields: {} });
  const changed = typed.playerId === playerId ? typed.fields : {};
  const formData: ProfileFormData = { ...stored, ...changed };
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  const setField = (name: keyof ProfileFormData, value: string) => {
    // While a save is on its way, or after one that got no answer, the server may hold
    // another text than the one read last: then what she types is hers, whatever it says.
    const isUnsure = isPending || isProfileUnsure();
    setTyped((prev) => {
      const fields = { ...(prev.playerId === playerId ? prev.fields : {}), [name]: value };
      // A box put back as it was is unchanged again.
      if (value === stored[name] && !isUnsure) delete fields[name];
      return { playerId, fields };
    });
    if (validationErrors[name]) {
      setValidationErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };
  // Equoria-usyx5: the bio and the stable name stop where the server does, emoji included.
  const bioBox = useLimitedText(formData.bio ?? '', (text) => setField('bio', text), bioMaxLength);
  const stableNameBox = useLimitedText(
    formData.stableName ?? '',
    (text) => setField('stableName', text),
    stableNameMaxLength,
    stableNameCount
  );

  /** True while a save that got no answer may have changed what the server holds. */
  const isProfileUnsure = () => Boolean(queryClient.getQueryState(['profile'])?.isInvalidated);
  /** A press that sends nothing reads the profile again while it is unsure. */
  const readAgainIfUnsure = () => {
    if (isProfileUnsure()) void queryClient.refetchQueries({ queryKey: ['profile'], exact: true });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const result = profileSchema.safeParse(formData);
    if (!result.success) {
      const errors: Record<string, string> = {};
      result.error.issues.forEach((issue) => {
        if (issue.path[0]) {
          errors[issue.path[0] as string] = issue.message;
        }
      });
      setValidationErrors(errors);
      return;
    }
    // Only the boxes she changed: sent along, an untouched one could put older text over
    // what she has saved elsewhere. An empty stable name leaves the name as it is; it is
    // never sent as the username (Equoria-kgush).
    const updates: Partial<ProfileFormData> = Object.fromEntries(
      Object.entries(result.data).filter(
        ([name, value]) => name in changed && (name !== 'stableName' || value)
      )
    );
    if (Object.keys(updates).length === 0) {
      resetSave();
      setTyped({ fields: {} });
      readAgainIfUnsure();
      return;
    }
    const sent = formData;
    updateProfile(updates, {
      // Saved boxes show the server's own form of the text. One changed since stays.
      onSuccess: () =>
        setTyped((prev) => ({
          ...prev,
          fields: Object.fromEntries(
            Object.entries(prev.fields).filter(
              ([name, value]) => value !== sent[name as keyof ProfileFormData]
            )
          ),
        })),
      // The save got no answer: this page is open, so it reads the profile at once.
      onError: () => {
        if (isProfileUnsure()) void readUnsureProfile(queryClient);
      },
    });
  };

  const handleCancel = () => {
    setTyped({ fields: {} });
    setValidationErrors({});
    resetSave();
    readAgainIfUnsure();
  };

  const bioCharactersRemaining = bioMaxLength - characterCount(formData.bio ?? '');
  const activities: Activity[] = activityItems.map((activity) => {
    const type = Object.values(ActivityType).includes(activity.type as ActivityType)
      ? (activity.type as ActivityType)
      : ActivityType.achievement;
    return {
      id: String(activity.id),
      type,
      timestamp: activity.timestamp,
      data: { ...activity.metadata, description: activity.description },
    };
  });

  // Equoria-oey96.2: breedingCount + winRate are typed fields on UserProgress.
  // Until progressData exists the cards render their skeleton (see below), so
  // the `?? 0` here is never shown; a failed request replaces the cards with an
  // error (Equoria-rbso5) instead of letting zeros pose as real stats.
  const breedingCount = progressData?.breedingCount ?? 0;
  const winRate = progressData?.winRate ?? 0;
  const progressPending = isProgressLoading || (!progressData && !isProgressError);

  // ── Loading ───────────────────────────────────────────────────────────
  if (isLoading) {
    return <PageLoading label="Loading profile…" />;
  }

  // ── Error ─────────────────────────────────────────────────────────────
  // Only with no profile at all: a failed re-read keeps the form and its text.
  if (isError && !profileData) {
    return (
      <ErrorState
        severity="page"
        title="Could not load profile"
        message="Failed to load profile. Please try again."
        retry={{ label: 'Try Again', onClick: () => refetch() }}
      />
    );
  }

  return (
    <div className="min-h-screen">
      <PageContainer variant="narrow" padded={false} className="pb-8">
        <PageHeader
          title={uiText.profile.title}
          subtitle="View and edit your profile information"
          icon={<User className="w-5 h-5 text-[var(--gold-400)]" aria-hidden="true" />}
          className="mb-6"
        />

        <div className="space-y-5">
          {/* Identity panel: avatar, email, XP, balance */}
          <Surface variant="panel" className="space-y-5" data-testid="profile-identity-panel">
            {/* Avatar + subtitle */}
            <div className="text-center space-y-2">
              <div className="flex justify-center">
                <div
                  className="w-16 h-16 rounded-full flex items-center justify-center magical-glow"
                  style={{
                    background:
                      'linear-gradient(135deg, var(--gold-primary) 0%, var(--gold-dim) 100%)',
                  }}
                >
                  <User className="w-8 h-8 text-role-inverse" />
                </div>
              </div>
              <p className="text-xs text-role-secondary">{uiText.profile.subtitle}</p>
              <AvatarEntryLink />
              <CrestEntryLink />
            </div>

            {/* Owner ruling q173: success is the page showing the saved values; a
                refusal shows under the Save button. No pop-up. */}

            {/* The stable's own name (Equoria-kgush): this page is the stable's page */}
            <Surface variant="subtle" className="px-3 py-2" data-testid="profile-stable-row">
              <p className="type-label mb-0.5">Stable</p>
              <p className="text-sm text-role-primary break-words">
                {profileData?.user?.stableName || 'Not yet named'}
              </p>
            </Surface>

            {/* Email (read-only) */}
            <Surface variant="subtle" className="px-3 py-2" data-testid="profile-email-row">
              <p className="type-label mb-0.5">Email</p>
              <p className="text-sm text-role-primary break-words">{profileData?.user?.email}</p>
            </Surface>

            {/* XP & Level */}
            <Surface variant="subtle" className="px-3 py-2" data-testid="profile-xp-row">
              <XPLevelDisplay
                xp={profileData?.user?.xp}
                level={profileData?.user?.level}
                size="md"
              />
            </Surface>

            {/* Currency — canonical Currency component (DECISIONS §9) */}
            <Surface
              variant="subtle"
              className="px-3 py-2 flex items-center justify-between gap-3"
              data-testid="profile-balance-row"
            >
              <span className="type-label">Balance</span>
              <Currency
                amount={
                  typeof profileData?.user?.money === 'number' ? profileData.user.money : Number.NaN
                }
                variant="balance"
              />
            </Surface>
          </Surface>

          {/* Statistics — StatisticsCard renders its own framed card, so the
              grid sits on the page band (no wrapping panel = no card-in-card) */}
          <section className="space-y-2" aria-label="Game statistics">
            <h2 className="type-label">Game Statistics</h2>
            {isProgressError ? (
              <div className="flex flex-wrap items-center gap-3">
                <InlineError
                  message={`Your game statistics could not be loaded. ${userMessageFor(progressError).message}`}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void refetchProgress()}
                  pending={isProgressFetching}
                >
                  Try again
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <StatisticsCard
                  value={progressData?.totalHorses ?? 0}
                  label="Horses Owned"
                  type={StatisticType.horsesOwned}
                  size="sm"
                  isLoading={progressPending}
                />
                {winsError && !competitionStats ? (
                  // A failed read is not zero wins: say so, and offer the retry.
                  <Surface variant="subtle" className="p-3 space-y-2">
                    <InlineError message={userMessageFor(winsError).message} />
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void refetchWins()}
                    >
                      Try Again
                    </Button>
                  </Surface>
                ) : (
                  <StatisticsCard
                    value={competitionStats?.totalWins ?? 0}
                    label="Competitions Won"
                    type={StatisticType.competitionsWon}
                    size="sm"
                    isLoading={isWinsLoading}
                  />
                )}
                <StatisticsCard
                  value={breedingCount}
                  label="Foals in your stable"
                  type={StatisticType.breedingCount}
                  size="sm"
                  isLoading={progressPending}
                />
                <StatisticsCard
                  value={winRate}
                  label="Win Rate"
                  type={StatisticType.winRate}
                  size="sm"
                  isLoading={progressPending}
                />
              </div>
            )}
          </section>

          {/* Activity Feed — items render their own cards; no extra frame */}
          <section aria-label="Recent activity">
            <ActivityFeed
              activities={activities}
              title="Recent Activity"
              maxItems={3}
              showViewAll
              size="sm"
              isLoading={isActivityLoading}
              emptyMessage={isActivityError ? userMessageFor(activityError).message : undefined}
            />
          </section>

          {/* Edit form */}
          <Surface variant="panel" data-testid="profile-edit-panel">
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Display Name */}
              <FormField
                label={uiText.profile.displayNameLabel}
                htmlFor="username"
                error={validationErrors.username}
              >
                {(fieldProps) => (
                  <div className="relative">
                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-role-muted pointer-events-none" />
                    <Input
                      {...fieldProps}
                      name="username"
                      type="text"
                      placeholder={uiText.profile.displayNamePlaceholder}
                      value={formData.username}
                      onChange={(e) => setField('username', e.target.value)}
                      autoComplete="username"
                      className="pl-10"
                    />
                  </div>
                )}
              </FormField>

              {/* Stable Name — the stable's own name, never the username (Equoria-kgush) */}
              <FormField
                label="Stable Name"
                htmlFor="stableName"
                error={validationErrors.stableName}
              >
                {(fieldProps) => (
                  <div className="relative">
                    <Home className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-role-muted pointer-events-none" />
                    <Input
                      {...fieldProps}
                      name="stableName"
                      type="text"
                      placeholder="Name your stable"
                      value={formData.stableName ?? ''}
                      {...stableNameBox}
                      autoComplete="off"
                      className="pl-10"
                    />
                  </div>
                )}
              </FormField>

              {/* Bio */}
              <div className="space-y-1">
                <FormField
                  label={uiText.profile.bioLabel}
                  htmlFor="bio"
                  error={validationErrors.bio}
                >
                  {(fieldProps) => (
                    <div className="relative">
                      <FileText className="absolute left-3.5 top-3 w-4 h-4 text-role-muted pointer-events-none" />
                      <Textarea
                        {...fieldProps}
                        name="bio"
                        placeholder={uiText.profile.bioPlaceholder}
                        value={formData.bio || ''}
                        {...bioBox}
                        rows={4}
                        className="pl-10 min-h-[100px]"
                      />
                    </div>
                  )}
                </FormField>
                <p className="text-xs text-role-secondary text-right">
                  {uiText.profile.charactersRemaining(bioCharactersRemaining)}
                </p>
              </div>

              {/* Action buttons — one gold primary (Save); Cancel is secondary */}
              <div className="flex gap-3 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  className="flex-1"
                  onClick={handleCancel}
                  disabled={isPending}
                >
                  <X className="w-4 h-4" />
                  {uiText.profile.cancelButton}
                </Button>
                <Button
                  type="submit"
                  className="flex-1"
                  pending={isPending}
                  disabled={Object.keys(validationErrors).length > 0}
                >
                  <Save className="w-4 h-4" />
                  {uiText.profile.saveButton}
                </Button>
              </div>
              {isSaveError && (
                <InlineError
                  message={`${notSavedWords('Your profile', saveError)} ${whyNotSaved(saveError)}`}
                />
              )}
            </form>
          </Surface>
        </div>
      </PageContainer>
    </div>
  );
};

export default ProfilePage;

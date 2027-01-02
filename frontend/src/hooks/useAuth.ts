/**
 * Authentication Hooks using React Query
 *
 * Provides hooks for login, register, logout, and profile management
 * Uses httpOnly cookies for secure authentication (no localStorage)
 */

import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { QueryClient, QueryFunctionContext } from '@tanstack/react-query';
import {
  isOldAnswer,
  isPageOfAnother,
  leaveToOtherPlayer,
  noteSignedIn,
  noteSignedOut,
  playerOnPage,
  signedInPlayer,
} from '@/lib/keptPage';
import { isAnswerLost, saveInTime } from '@/lib/http/answerInTime';
import { dropSignOut } from '@/lib/pendingSignOut';
import { claimRosterPlace } from '@/lib/rosterPlace';
import { endSession, isSignInOverError } from '@/lib/sessionEnd';
import { askSignOut, askUnnamedSignOut, finishSignOut, isSignOutCardUp } from '@/lib/signOut';
import type { SignOutResult } from '@/lib/signOut';
import { commitProfile, dropProfileReads, keepProgress } from '@/lib/utils/profileCache';
import { authApi, ApiError } from '../lib/api-client';
import type {
  AuthenticatedSessionResult,
  EmailChangeConfirmResult,
  EmailChangeRequestCredentials,
  EmailChangeRequestResult,
  EmailChangeStatus,
  LoginResult,
} from '../lib/api/auth';

/**
 * Available user roles in the system.
 * Hierarchy: owner (Head Admin) > admin > moderator > user (Equoria-4tleh).
 * The server decides every permission; these only shape the UI.
 */
export type UserRole = 'user' | 'owner' | 'admin' | 'moderator';

/**
 * User data shape
 */
export interface User {
  // Backend Prisma: User.id is String @id @default(uuid()) — the auth user id
  // is a UUID string at runtime, NOT a numeric DB int (Equoria-ai6pw).
  id: string;
  username: string;
  email: string;
  firstName?: string;
  lastName?: string;
  /** User bio for profile (max 500 characters) */
  bio?: string;
  /**
   * The stable's own name, separate from the username (Equoria-kgush, owner
   * ruling 2026-10-28 q250). Null until the player names her stable.
   */
  stableName?: string | null;
  /** URL to user's avatar image */
  avatarUrl?: string;
  money?: number;
  level?: number;
  xp?: number;
  /** User's role for access control. Defaults to 'user' if not set. */
  role?: UserRole;
  /**
   * Whether the player has confirmed her email (Equoria-voasj). Until she does,
   * the server refuses all play and the client keeps her on /verify-email.
   */
  emailVerified?: boolean;
  /** True only from the local copy's server, which does not ask for a confirmed email (Equoria-8czo4). */
  emailCheckSkipped?: boolean;
  /** Whether this player asks for an emailed code on eligible sign-ins. */
  emailLoginCodeEnabled?: boolean;
  /** Whether the player has completed the new-user onboarding wizard. Undefined for legacy accounts. */
  completedOnboarding?: boolean;
  /** Current step in the 10-step onboarding spotlight tour (0 = not started, 1-10 = in progress, 10 = complete). */
  onboardingStep?: number;
  /** Whether the one-time welcome note has been shown (Equoria-kd2dd). Always a boolean from the server. */
  welcomeSeen?: boolean;
  /**
   * Whether the scene of a horse's first Championship win waits for this player (Equoria-km1aw).
   * Only the profile answer says it; absent (just signed in) means not known yet.
   */
  championshipSceneWaiting?: boolean;
  /** Whether the dressing room is open (Equoria-gjkrh). Only the profile answer says it. */
  avatarRoomOpen?: boolean;
  /** Backend-persisted notification preferences (see SettingsPage). */
  notifications?: Record<string, boolean | string | number> | null;
  /** Backend-persisted display/accessibility preferences (see SettingsPage). */
  display?: Record<string, boolean | string | number> | null;
  /** Persisted user preferences surfaced on /settings. Story 21S-5. */
  preferences?: Partial<import('@/lib/api-client').UserPreferences>;
}

/**
 * Login credentials
 */
export interface LoginCredentials {
  email: string;
  password: string;
}

/**
 * Registration data
 */
export interface RegisterData {
  username: string;
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
  // Equoria-iqzn / Equoria-9tlha: collected at registration for the
  // server-authoritative COPPA age gate. ISO date string (YYYY-MM-DD).
  dateOfBirth?: string;
}

/**
 * Ask the server who is signed in, and tell all that is kept for one player only.
 *
 * An answer, or a refusal, that arrives after somebody signed in or out in another
 * tab is about the sign-in before: it is thrown away with all else this page has
 * read, and the server is asked again (Equoria-qzsgh). That needs the name to have
 * changed meanwhile, so it ends.
 *
 * The signal is read only after the answer: read earlier it would cancel the
 * request on unmount. Aborted means she was signed out on this page.
 */
async function readProfile(context: QueryFunctionContext): Promise<{ user: User }> {
  const startAgain = () =>
    context.client.resetQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'profile' });
  // Another tab may remove the name while this one asks: she was signed in all the same.
  const wasSignedIn = signedInPlayer() !== null;
  for (;;) {
    const asker = signedInPlayer();
    try {
      const profile = await authApi.getProfile();
      if (context.signal.aborted) return profile;
      const playerId = profile?.user?.id;
      if (isOldAnswer(asker, playerId)) {
        void startAgain();
        continue;
      }
      if (playerId) {
        const onPage = playerOnPage();
        claimRosterPlace(playerId);
        noteSignedIn(playerId);
        // An open page of another player: all else on it is still hers (Equoria-111ea).
        if (onPage !== null && onPage !== playerId) leaveToOtherPlayer();
      }
      // It says what the status route would say (Equoria-gjkrh): kept there too.
      const { emailVerified, email } = profile?.user ?? {};
      if (typeof emailVerified === 'boolean') {
        context.client.setQueryData(['verificationStatus'], { verified: emailVerified, email });
      }
      return profile;
    } catch (error) {
      if (context.signal.aborted) throw error;
      if (isOldAnswer(asker)) {
        // With no asker she has just signed in here: nothing read before is another's.
        if (asker !== null) void startAgain();
        continue;
      }
      // Also on a page that never had a player: the browser must not go on naming her.
      if (!isSignInOverError(error)) throw error;
      noteSignedOut(asker);
      throw wasSignedIn ? { ...(error as ApiError), wasSignedIn } : error;
    }
  }
}

/**
 * Hook to get current user profile
 * Automatically uses httpOnly cookies
 */
export function useProfile() {
  return useQuery<{ user: User }, ApiError>({
    queryKey: ['profile'],
    queryFn: readProfile,
    // Only this query has the rule: any other useQuery or fetchQuery on ['profile'] must
    // carry it too, or it is off for everyone. Read the profile through this hook.
    structuralSharing: keepProgress,
    retry: false, // Don't retry on 401
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}

/**
 * Somebody signs in on a page where another player still is: that player's sign-in
 * ends here first, with everything read for her (Equoria-111ea).
 */
function endOtherPlayersSignIn(queryClient: QueryClient, playerId: string): void {
  const onPage = playerOnPage();
  if (onPage !== null && onPage !== playerId) endSession(queryClient, 'signed-out-elsewhere');
}

/** Seed the identity and verification caches after a session is issued. */
async function seedAuthenticatedSession(
  queryClient: QueryClient,
  result: Pick<AuthenticatedSessionResult, 'user'>
): Promise<void> {
  dropSignOut(); // a log-out from before is no longer wanted (Equoria-vsjlv)
  endOtherPlayersSignIn(queryClient, result.user.id);
  // Synchronously replace cached profile/verification truth before a page
  // navigates so guards never act on a prior account in the same tab.
  // AuthProvider names her in the browser as soon as she is on the page.
  claimRosterPlace(result.user.id);
  queryClient.setQueryData<{ user: User } | undefined>(['profile'], (prev) =>
    prev?.user?.id === result.user.id
      ? { ...prev, user: { ...prev.user, ...result.user } }
      : { user: result.user }
  );
  queryClient.setQueryData(['verificationStatus'], undefined);
  void queryClient.invalidateQueries({ queryKey: ['profile'] });
  void queryClient.resetQueries({ queryKey: ['verificationStatus'] });
  // The cache tells the page on a timer: wait, or the next page still sees nobody signed in.
  await new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Hook to login user. Resolves to the session; the profile is refetched.
 */
export function useLogin() {
  const queryClient = useQueryClient();

  return useMutation<LoginResult, ApiError, LoginCredentials>({
    mutationFn: authApi.login,
    onSuccess: async (result) => {
      if (result.status !== 'authenticated') return;
      await seedAuthenticatedSession(queryClient, result);
    },
  });
}

/** Hook to finish a password login with the emailed sign-in code. */
export function useVerifyLoginCode() {
  const queryClient = useQueryClient();

  return useMutation<
    AuthenticatedSessionResult,
    ApiError,
    { challengeToken: string; code: string }
  >({
    mutationFn: authApi.verifyLoginCode,
    onSuccess: async (result) => {
      await seedAuthenticatedSession(queryClient, result);
    },
  });
}

/** Hook to update the player's email sign-in code preference. */
export function useUpdateEmailLoginCode() {
  const queryClient = useQueryClient();

  return useMutation<{ emailLoginCodeEnabled: boolean }, ApiError, boolean>({
    mutationFn: authApi.updateEmailLoginCode,
    onSuccess: (result) => {
      queryClient.setQueryData<{ user: User } | undefined>(['profile'], (old) =>
        old?.user
          ? { ...old, user: { ...old.user, emailLoginCodeEnabled: result.emailLoginCodeEnabled } }
          : old
      );
    },
  });
}

/**
 * Hook to register new user
 * Sets httpOnly cookies automatically
 */
export function useRegister() {
  const queryClient = useQueryClient();

  return useMutation<{ user: User; sessionIssued?: boolean }, ApiError, RegisterData>({
    mutationFn: authApi.register,
    onSuccess: async (result) => {
      // Equoria-nqky1: only seed cached profile when registration opened a session.
      if (result.sessionIssued !== false && result.user) {
        await seedAuthenticatedSession(queryClient, result);
        return;
      }
      queryClient.setQueryData(['verificationStatus'], undefined);
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
      void queryClient.resetQueries({ queryKey: ['verificationStatus'] });
    },
  });
}

/**
 * Log Out (Equoria-vsjlv). Only the server can remove the sign-in cookies, so the login
 * page opens when it says they are gone, or that the sign-in is over. Until then the
 * page stays hers; if it fails, components/auth/SignOutGate.tsx takes over in every tab.
 */
export function useLogout() {
  const queryClient = useQueryClient();

  return useMutation<SignOutResult, never>({
    networkMode: 'always', // offline it fails at once instead of waiting unseen
    mutationFn: async () => {
      // An old tab must not end the sign-in of the player who came after her.
      if (isPageOfAnother()) return 'differentPlayer';
      const playerId = playerOnPage();
      return playerId === null ? askUnnamedSignOut() : askSignOut(playerId);
    },
    onSuccess: (result) => {
      // With the card up this page is gone, and the card ends the log-out.
      if (isSignOutCardUp()) return;
      if (result === 'finished') finishSignOut(queryClient);
      // Opens for whoever is signed in now; if nobody is, the login page.
      else if (result === 'differentPlayer' || result === 'gone') leaveToOtherPlayer();
    },
  });
}

/**
 * Hook to update user profile
 */
export function useUpdateProfile() {
  const queryClient = useQueryClient();

  return useMutation<{ user: User }, ApiError, Partial<User>>({
    // Offline it fails at once, and is not sent later by itself (Equoria-erliz).
    networkMode: 'always',
    mutationFn: (updates) => saveInTime((signal) => authApi.updateProfile(updates, signal)),
    onError: async (error) => {
      // With no answer the server may still have kept it: what was read before is no
      // longer sure, and is read again at the next chance. A read under way may be from
      // before the save (Equoria-b2nbt): it is dropped and asked again at once.
      if (!isAnswerLost(error)) return;
      const dropped = await dropProfileReads(queryClient);
      void queryClient.invalidateQueries({
        queryKey: ['profile'],
        refetchType: dropped ? 'active' : 'none',
      });
      void queryClient.invalidateQueries({
        queryKey: ['users', 'publicProfile'],
        refetchType: 'none',
      });
    },
    onSuccess: async (data) => {
      // The PUT response only carries id/username/email/bio/notifications/display
      // (backend profileController.mjs updateProfile), not money/role/level/
      // onboarding/preferences. Replacing the cache wholesale with that partial
      // object zeroed the balance and dropped role/onboarding until the next
      // 5-minute refetch (Equoria-bvddn.28). Merge the response fields into the
      // existing cached user instead, so fields the endpoint doesn't return
      // survive untouched.
      // Saved by a player who is gone since (Equoria-qzsgh): nothing to merge into.
      // A read asked for before the save must not put the old text back (Equoria-b2nbt):
      // `commitProfile` drops it and asks again.
      await commitProfile(
        queryClient,
        data.user,
        () => queryClient.getQueryData<{ user?: User }>(['profile'])?.user?.id === data.user.id
      );
      // Her public page shows the stable name too.
      queryClient.invalidateQueries({ queryKey: ['users', 'publicProfile'] });
      // q173: the saved values on the page are the feedback; no pop-up. Each
      // consumer shows a refusal beside its own Save button.
    },
  });
}

/**
 * Hook to check if user is authenticated
 * Uses profile query status
 */
export function useIsAuthenticated() {
  const { data, isSuccess } = useProfile();
  return isSuccess && !!data?.user;
}

/**
 * Hook to verify email with token
 * Token comes from email verification link
 */
export function useVerifyEmail() {
  const queryClient = useQueryClient();

  return useMutation<
    { verified: boolean; user: { id: string; email: string; username: string } },
    ApiError,
    string
  >({
    mutationFn: authApi.verifyEmail,
    onSuccess: async () => {
      // Get the updated verification status. The emailed link asks for the profile as it
      // opens: that first read may be from before, and only dropping it asks again.
      await dropProfileReads(queryClient);
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      queryClient.invalidateQueries({ queryKey: ['verificationStatus'] });
    },
  });
}

/**
 * Hook to resend verification email
 * Requires authentication
 */
export function useResendVerification() {
  return useMutation<{ emailSent: boolean; expiresAt: string }, ApiError>({
    mutationFn: authApi.resendVerification,
  });
}

/**
 * Hook to get email verification status
 * Requires authentication
 *
 * `enabled` once the page knows its player, never beside the profile read: asked
 * before, the answer could be another player's (Equoria-111ea).
 */
export function useVerificationStatus(enabled: boolean) {
  return useQuery<{ verified: boolean; email: string; verifiedAt: string | null }, ApiError>({
    queryKey: ['verificationStatus'],
    queryFn: authApi.getVerificationStatus,
    enabled,
    retry: false,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}

/**
 * Whether the player's email is confirmed, and which address. The profile answer says both
 * (Equoria-gjkrh): the status route is asked only when it does not.
 */
export function useEmailConfirmation(user: User | null) {
  const profileSays = typeof user?.emailVerified === 'boolean';
  const { data } = useVerificationStatus(!!user && !profileSays);
  return profileSays
    ? { confirmed: user?.emailVerified, email: user?.email ?? null }
    : { confirmed: data?.verified, email: data?.email ?? null };
}

/**
 * Hook to request password reset email.
 */
export function useForgotPassword() {
  return useMutation<{ message: string }, ApiError, string>({
    mutationFn: authApi.forgotPassword,
  });
}

/**
 * Hook to reset password with token.
 */
export function useResetPassword() {
  return useMutation<{ message: string }, ApiError, { token: string; newPassword: string }>({
    mutationFn: ({ token, newPassword }) => authApi.resetPassword(token, newPassword),
  });
}

/**
 * Hook to change password for authenticated user.
 * Invalidates all sessions on success.
 */
export function useChangePassword() {
  return useMutation<{ message: string }, ApiError, { oldPassword: string; newPassword: string }>({
    mutationFn: ({ oldPassword, newPassword }) => authApi.changePassword(oldPassword, newPassword),
  });
}

/** Query key for the recovery-address read, shared by its consumers. */
export const emailChangeStatusKey = ['emailChangeStatus'] as const;

/**
 * Hook to read the signed-in account's recovery-address state
 * (Finding 9, Equoria-6p398.11).
 *
 * The surface needs this BEFORE it can ask for anything: a wrong password and a
 * missing second factor are both a bare 401 on the request endpoint, so whether
 * to show a code field cannot be inferred from a failure. It also carries the
 * live pending replacement, which is what makes a reloaded surface honest
 * instead of blank.
 *
 * `staleTime: 0` deliberately: a staged change must be visible on the next read
 * rather than after a cache window.
 */
export function useEmailChangeStatus(enabled = true) {
  return useQuery<EmailChangeStatus, ApiError>({
    queryKey: emailChangeStatusKey,
    queryFn: authApi.getEmailChangeStatus,
    retry: false,
    staleTime: 0,
    enabled,
  });
}

/**
 * Hook to stage a replacement recovery address.
 *
 * Success is NOT an identity change — nothing has moved yet — so the profile
 * cache is left alone. Only the recovery-address read is refreshed, which is
 * what turns the surface into its "a letter is waiting" state.
 */
export function useRequestEmailChange() {
  const queryClient = useQueryClient();

  return useMutation<EmailChangeRequestResult, ApiError, EmailChangeRequestCredentials>({
    mutationFn: authApi.requestEmailChange,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: emailChangeStatusKey });
    },
  });
}

/**
 * A short, NON-SECRET discriminator for a confirmation token.
 *
 * The token itself must never become a React Query cache key: a key is retained
 * for the entry's whole lifetime, is enumerable through the cache, and an
 * interrupted fetch would leave a still-live secret sitting in it. This is a
 * 32-bit FNV-1a fold — one-way in the only sense that matters here (it keeps at
 * most 32 bits of a 256-bit token, so it identifies "this link" without being
 * usable as one), and it is synchronous, which `crypto.subtle.digest` is not.
 *
 * A digest is used rather than a per-page-load id precisely because it is
 * STABLE: the same link re-opened (a browser Back, a remount) finds the answer it
 * already has. The cache key alone does not prevent a second use, because the
 * cache is emptied when a sign-in ends; `confirmLinkOnce` does.
 */
function tokenFingerprint(token: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/** What came of each emailed link opened on this page, by `tokenFingerprint`. */
const linkAnswers = new Map<string, Promise<EmailChangeConfirmResult>>();

/**
 * Spend a confirmation link once, however often it is asked for (Equoria-iqdk2).
 *
 * A confirmed change ends every sign-in, which empties the query cache, and so does
 * a change of player. The link is then asked for again although it is used, so its
 * answer is kept here, outside the cache, for as long as the page lasts. Only the
 * fingerprint and the answer are kept, never the token. A request that failed is
 * forgotten: a later visit may ask again.
 */
function confirmLinkOnce(token: string): Promise<EmailChangeConfirmResult> {
  const link = tokenFingerprint(token);
  const asked = linkAnswers.get(link);
  if (asked) return asked;
  const answer = authApi.confirmEmailChange(token);
  linkAnswers.set(link, answer);
  answer.catch(() => linkAnswers.delete(link));
  return answer;
}

/**
 * Hook to confirm a staged recovery address from the emailed link.
 *
 * Modelled as a ONE-SHOT QUERY rather than a mutation, deliberately. The
 * endpoint is a `GET` whose authority is the token in the URL, so "fetch it
 * once and show what came back" is exactly a query's shape — no imperative
 * trigger, no effect firing a mutation on mount, and the four representable
 * states come straight from the query.
 *
 * The token travels in the CLOSURE, never in the key (see `tokenFingerprint`).
 * Every refetch trigger is disabled because the link is single-use (a query that
 * starts again after its cache was emptied is served by `confirmLinkOnce`), and
 * `gcTime` is left bounded rather than `Infinity` so the closure holding the
 * token is released after the page is left instead of living as long as the
 * tab. `enabled` keeps a tokenless visit from spending a request at all.
 *
 * The identity moved and the backend stamped the address verified in the same
 * transaction, so profile and verification truth must be refetched from the
 * server rather than patched locally.
 */
export function useConfirmEmailChange(token: string | null | undefined) {
  const queryClient = useQueryClient();

  const query = useQuery<EmailChangeConfirmResult, ApiError>({
    queryKey: ['emailChangeConfirm', token ? tokenFingerprint(token) : null],
    queryFn: () => confirmLinkOnce(token as string),
    enabled: Boolean(token),
    retry: false,
    staleTime: Infinity,
    // Explicit, and deliberately NOT Infinity: five minutes after the last
    // observer goes away the entry — and the queryFn closure that holds the
    // raw token — is collected.
    gcTime: 5 * 60 * 1000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const confirmedEmail = query.data?.email;
  useEffect(() => {
    if (!confirmedEmail) return;
    queryClient.invalidateQueries({ queryKey: ['profile'] });
    queryClient.invalidateQueries({ queryKey: ['verificationStatus'] });
    queryClient.invalidateQueries({ queryKey: emailChangeStatusKey });
  }, [confirmedEmail, queryClient]);

  return query;
}

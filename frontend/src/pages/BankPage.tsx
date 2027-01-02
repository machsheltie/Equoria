/**
 * BankPage — The Vault
 *
 * The place the player picks up the week's pay, and nothing else (owner ruling
 * Q-DESK-894, Equoria-lvq5w). The total lives in the top bar; the button says
 * what is waiting. Every amount comes from the server.
 */

import React, { useLayoutEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { ignoreHeldEnter } from '@/lib/utils/ignoreHeldEnter';
import { InlineError } from '@/components/ui/state';
import { useAuth } from '@/contexts/AuthContext';
import { bankApi } from '@/lib/api-client';
import type { ClaimStatusResponse } from '@/lib/api/bank';
import { actionMessageFor, claimPayRefused } from '@/lib/http/actionMessage';
import { answerInTime } from '@/lib/http/answerInTime';
import { userMessageFor } from '@/lib/http/userMessage';
import '@/styles/vault.css';

/** The pay pouch on the counter: tied while pay is waiting, flat once taken. */
const PayPouch: React.FC<{ collected: boolean }> = ({ collected }) => (
  <svg
    className={collected ? 'vault__pouch vault__pouch--empty' : 'vault__pouch'}
    viewBox="0 0 120 120"
    aria-hidden="true"
    focusable="false"
  >
    <path
      className="vault__pouch-bag"
      d="M46 36C24 52 16 72 20 88c4 16 20 22 40 22s36-6 40-22c4-16-4-36-26-52Z"
    />
    <path className="vault__pouch-neck" d="M46 36 36 16q12 8 24 0 12 8 24 0L74 36Z" />
    <path className="vault__pouch-cord" d="M43 37q17 7 34 0M60 41l-9 15M60 41l11 13" />
    <path className="vault__pouch-shoe" d="M50 92c-8-22 1-31 10-31s18 9 10 31" />
  </svg>
);

/** How often an open page asks again when the new pay week is due but not up yet. */
const resetRetryMs = 60_000;

/** A failed claim; a refusal only holds while there is nothing to collect. */
interface ClaimFailure {
  message: string;
  alreadyCollected: boolean;
}

const BankPage: React.FC = () => {
  const { user, refetchProfile } = useAuth();
  const queryClient = useQueryClient();
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<ClaimFailure | null>(null);

  // Pay status is server truth, cached per user. A failed read is an error with
  // a retry — never "collectable" (Equoria-ffj5j, doctrine §1/§4).
  const claimStatusKey = ['bank', 'claim-status', user?.id];
  const claimStatus = useQuery<ClaimStatusResponse>({
    queryKey: claimStatusKey,
    queryFn: () => bankApi.getClaimStatus(),
    enabled: !!user?.id,
    retry: false,
    // A page left open asks again when the next pay week starts.
    refetchInterval: (query) => {
      const nextClaimDate = query.state.data?.nextClaimDate;
      if (!nextClaimDate) return false;
      const untilReset = Date.parse(nextClaimDate) - Date.now();
      return untilReset > 0 ? untilReset : resetRetryMs;
    },
  });
  const claimed = claimStatus.data?.canClaim === false;
  // Weeks an outage took whole are owed back and paid with this click (Equoria-puj1e.5).
  const rewardAmount = claimStatus.data?.rewardAmount;
  const owedWeeks = claimStatus.data?.owedClaims ?? 0;
  const claimAmount = claimStatus.data?.claimAmount ?? rewardAmount;
  const lostWeeks = `${owedWeeks} ${owedWeeks === 1 ? 'week' : 'weeks'}`;
  const payWaiting =
    owedWeeks === 0
      ? 'It’s waiting for you. A new pay week starts every Sunday, Eastern time.'
      : (claimAmount ?? 0) > owedWeeks * (rewardAmount ?? 0)
        ? `This week’s pay, plus ${lostWeeks} of pay lost while the game was down.`
        : `The pay for ${lostWeeks} lost while the game was down.`;

  const payLine = claimed
    ? 'Come back next week — a new pay week starts Sunday, Eastern time.'
    : claimStatus.isSuccess
      ? payWaiting
      : claimStatus.isError
        ? 'We couldn’t check your pay.'
        : 'Looking for your pay…';

  const buttonLabel = claimed ? (
    'Collected'
  ) : claimAmount === undefined ? (
    'Collect pay'
  ) : (
    <>
      Collect <span className="vault__amount">{claimAmount.toLocaleString('en-US')} EQ</span>
    </>
  );

  // The server has just said nothing is left to collect. Kept in the cached status,
  // so leaving and coming back never shows a live button; a read already under
  // way may carry the older answer and is dropped.
  const markCollected = async (nextClaimDate: string | null) => {
    await queryClient.cancelQueries({ queryKey: claimStatusKey });
    queryClient.setQueryData<ClaimStatusResponse>(
      claimStatusKey,
      (old) => old && { ...old, canClaim: false, nextClaimDate, owedClaims: 0, claimAmount: 0 }
    );
  };

  const claimButton = useRef<HTMLButtonElement>(null);
  const restOnPayLine = useRef(false);
  const handleClaim = async () => {
    setClaiming(true);
    setClaimError(null);
    try {
      const result = await bankApi.claimWeekly();
      await markCollected(result.nextClaimDate);
      // Apply the authoritative newBalance from the claim response so the
      // top-bar total moves even if the background refetch is slow or fails.
      queryClient.setQueryData(
        ['profile'],
        (old: { user: Record<string, unknown> } | undefined) => {
          if (!old?.user) return old;
          return { ...old, user: { ...old.user, money: result.newBalance } };
        }
      );
      // Background sync — a failure is non-fatal; the cache is already correct.
      void Promise.allSettled([refetchProfile()]);
    } catch (err: unknown) {
      // Class-mapped copy only — never the raw server text (doctrine §3/§4).
      const alreadyCollected = (err as { statusCode?: number } | null)?.statusCode === 400;
      setClaimError({ message: actionMessageFor(err, claimPayRefused), alreadyCollected });
      if (alreadyCollected) await markCollected(null);
      // The click may have failed BECAUSE the pay is already collected: re-read
      // the server's truth so the page reflects it. Busy until then, for no longer than any
      // other answer is waited for: the read may leave nothing to press (Equoria-r4j5y).
      await Promise.allSettled([answerInTime(() => claimStatus.refetch())]);
    } finally {
      // Read while the button is still busy: once it is disabled the browser drops its focus.
      restOnPayLine.current = document.activeElement === claimButton.current;
      setClaiming(false);
    }
  };

  // Collected, or the pay could not be checked: the button cannot be pressed again, so a
  // keyboard on it rests on the pay line (Equoria-r4j5y).
  const nothingToPress = claimed || !claimStatus.isSuccess;
  const payText = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (claiming) return;
    if (restOnPayLine.current && nothingToPress) payText.current?.focus();
    restOnPayLine.current = false;
  }, [nothingToPress, claiming]);

  return (
    <PageContainer variant="narrow" className="vault-page" data-testid="bank-page">
      <PageHeader title="The Vault" subtitle="Where your week’s pay waits for you." />

      <section
        className="vault"
        aria-labelledby="vault-pay-title"
        data-testid="weekly-reward-section"
      >
        <PayPouch collected={claimed} />
        <h2 id="vault-pay-title" className="vault__title">
          This week’s pay
        </h2>
        <p ref={payText} tabIndex={-1} className="vault__line" role="status">
          {payLine}
        </p>
        {/* Single gold primary on this surface (DECISIONS.md §5) */}
        <Button
          type="button"
          size="lg"
          className={claimed ? 'vault__claim vault__collected' : 'vault__claim'}
          ref={claimButton}
          onClick={handleClaim}
          onKeyDown={ignoreHeldEnter}
          // Not while it is busy: a disabled button loses the keyboard.
          disabled={!claiming && nothingToPress}
          pending={claiming}
          keepFocusWhilePending
          data-testid="claim-button"
          data-onboarding-target="bank-claim-button"
        >
          {claimed && <Check className="h-5 w-5" aria-hidden="true" />}
          {buttonLabel}
        </Button>
        {claimStatus.isError && !claimed && (
          <div className="vault__trouble">
            <InlineError message={userMessageFor(claimStatus.error).message} />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void claimStatus.refetch()}
              pending={claimStatus.isFetching}
            >
              Try again
            </Button>
          </div>
        )}
        {claimError && (claimed || !claimError.alreadyCollected) && (
          <div className="vault__trouble">
            <InlineError message={claimError.message} />
          </div>
        )}
      </section>
    </PageContainer>
  );
};

export default BankPage;

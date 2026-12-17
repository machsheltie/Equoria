/**
 * BankPage — The Vault
 *
 * Coin management, weekly rewards, and transaction history. Uses live user
 * balance from auth context.
 *
 * Design-system migration (Equoria-o5hub, marketplace family): PageHeader
 * replaces PageHero; PageContainer content; Surface(panel/subtle) replaces
 * local glass recipes + arbitrary radii; Button replaces the raw gradient
 * claim button (pending state preserved); async states via SectionLoading /
 * EmptyState; all currency through the canonical Currency component.
 */

import React, { useState } from 'react';
import { formatDate } from '@/lib/formatDate';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Coins, Gift, ArrowUpRight, ArrowDownLeft, Clock, CheckCircle } from 'lucide-react';
import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { Surface } from '@/components/ui/Surface';
import { Button } from '@/components/ui/button';
import { IconBox } from '@/components/ui/IconBox';
import { SectionLoading, ErrorState, InlineError } from '@/components/ui/state';
import { EmptyState } from '@/components/ui/EmptyState';
import { useAuth } from '@/contexts/AuthContext';
import { bankApi } from '@/lib/api-client';
import { useTransactionPages } from '@/hooks/api/useTransactionHistory';
import Currency from '@/components/ui/Currency';
import { userMessageFor } from '@/lib/http/userMessage';

const BankPage: React.FC = () => {
  const { user, refetchProfile } = useAuth();
  const queryClient = useQueryClient();
  // Which user just claimed in this session (so it never leaks across users).
  const [claimedUserId, setClaimedUserId] = useState<string | number | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const {
    data: transactionPages,
    isLoading: transactionsLoading,
    isError: transactionsError,
    error: transactionsErrorObj,
    refetch: refetchTransactions,
    hasNextPage: hasOlderTransactions,
    fetchNextPage: fetchOlderTransactions,
    isFetchingNextPage: fetchingOlderTransactions,
    isFetchNextPageError: olderTransactionsFailed,
  } = useTransactionPages(user?.id, 20);
  // Every loaded page, newest first, as one list.
  const transactions = transactionPages?.pages.flatMap((page) => page.transactions) ?? [];
  // Loaded = a first page arrived. A later failed read (older page, refresh)
  // keeps the rows already on screen and reports at its own button.
  const transactionsLoaded = transactionPages !== undefined;

  // A profile with no balance yet is UNKNOWN, not zero: Currency renders an
  // honest "—" for a non-finite amount (Equoria-bvddn.39). A real 0 stays 0.
  const balance = user?.money ?? Number.NaN;

  // Weekly-reward status is server truth, cached per user. A failed read is an
  // error with a retry — never "claimable" (Equoria-ffj5j, doctrine §1/§4).
  const claimStatus = useQuery({
    queryKey: ['bank', 'claim-status', user?.id],
    queryFn: () => bankApi.getClaimStatus(),
    enabled: !!user?.id,
    retry: false,
  });
  const claimed = claimedUserId === user?.id || claimStatus.data?.canClaim === false;
  // Weeks an outage took whole are owed back and paid with this claim (Equoria-puj1e.5).
  const rewardAmount = claimStatus.data?.rewardAmount ?? 5000;
  const owedWeeks = claimStatus.data?.owedClaims ?? 0;
  const claimAmount = claimStatus.data?.claimAmount ?? rewardAmount;
  const lostWeeks = `${owedWeeks} ${owedWeeks === 1 ? 'week' : 'weeks'}`;
  const claimInvite =
    owedWeeks === 0
      ? 'Claim your 5,000 coin weekly reward. Resets every Sunday.'
      : claimAmount > owedWeeks * rewardAmount
        ? `Claim this week’s reward and ${lostWeeks} lost while the game was down.`
        : `Claim the rewards for ${lostWeeks} lost while the game was down.`;

  const handleClaim = async () => {
    setClaiming(true);
    setClaimError(null);
    try {
      const result = await bankApi.claimWeekly();
      setClaimedUserId(user?.id ?? null);
      // Immediately apply the authoritative newBalance from the claim response so the
      // displayed balance updates even if the background refetch is slow or fails.
      queryClient.setQueryData(
        ['profile'],
        (old: { user: Record<string, unknown> } | undefined) => {
          if (!old?.user) return old;
          return { ...old, user: { ...old.user, money: result.newBalance } };
        }
      );
      // Background syncs — failures are non-fatal; cache is already correct above.
      void Promise.allSettled([refetchTransactions(), refetchProfile()]);
    } catch (err: unknown) {
      // Class-mapped copy only — never the raw server text (doctrine §3/§4).
      setClaimError(userMessageFor(err).message);
      // The claim may have failed BECAUSE the reward is already claimed: re-read
      // the server's truth so the section reflects it.
      void claimStatus.refetch();
    } finally {
      setClaiming(false);
    }
  };

  return (
    <PageContainer variant="content" data-testid="bank-page">
      <PageHeader
        title="The Vault"
        subtitle="Manage your coins, claim weekly rewards, and review your account ledger."
        icon={<Coins className="w-6 h-6 text-[var(--gold-400)]" aria-hidden="true" />}
        breadcrumbs={
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <Link to="/" className="hover:text-[var(--text-primary)] transition-colors">
              Home
            </Link>
            <span className="opacity-40">/</span>
            <span className="text-[var(--text-primary)]">Bank</span>
          </div>
        }
      />

      <div className="mt-6 space-y-6">
        {/* Balance Card */}
        <Surface
          variant="panel"
          className="relative p-8 overflow-hidden"
          data-testid="balance-card"
        >
          {/* Subtle gold glow behind balance */}
          <div
            className="absolute -top-16 -right-16 w-48 h-48 rounded-full pointer-events-none"
            aria-hidden="true"
            style={{
              background: 'radial-gradient(circle, var(--glass-glow) 0%, transparent 60%)',
            }}
          />
          <div className="relative">
            <p className="type-label mb-2">Current Balance</p>
            <p
              className="mb-1"
              data-testid="balance-amount"
              style={{ textShadow: '0 0 30px var(--gold-dim)' }}
            >
              <Currency
                amount={balance}
                variant="balance"
                className="text-5xl font-[var(--font-body)]"
              />
            </p>
          </div>
        </Surface>

        {/* Weekly Reward Claim */}
        <Surface variant="panel" data-testid="weekly-reward-section">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <IconBox variant="accent" size="md">
                <Gift />
              </IconBox>
              <div>
                <h2 className="type-card-title">Weekly Reward</h2>
                <p className="text-sm text-[var(--text-muted)] mt-0.5">
                  {claimed
                    ? 'Claimed! Come back next week for your next reward.'
                    : claimStatus.isSuccess
                      ? claimInvite
                      : claimStatus.isError
                        ? "We couldn't check your weekly reward."
                        : 'Checking your weekly reward…'}
                </p>
              </div>
            </div>
            {/* Single gold primary on this surface (DECISIONS.md §5) */}
            <Button
              type="button"
              onClick={handleClaim}
              disabled={claimed || !claimStatus.isSuccess}
              pending={claiming}
              className="flex-shrink-0"
              data-testid="claim-button"
              data-onboarding-target="bank-claim-button"
            >
              {claimed ? (
                <>
                  <CheckCircle className="w-4 h-4" aria-hidden="true" />
                  Claimed
                </>
              ) : (
                <>
                  <Gift className="w-4 h-4" aria-hidden="true" />
                  Claim +{claimAmount.toLocaleString('en-US')}
                </>
              )}
            </Button>
          </div>
          {claimStatus.isError && !claimed && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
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
          {claimError && (
            <div className="mt-3">
              <InlineError message={claimError} />
            </div>
          )}
        </Surface>

        {/* Transaction History */}
        <section data-testid="transaction-history">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-1 h-5 rounded-full bg-[var(--gold-500)]" />
            <h2 className="type-label">Recent Transactions</h2>
          </div>
          <div className="space-y-2">
            {transactionsLoading && (
              <Surface variant="subtle" className="p-6">
                <SectionLoading label="Loading transactions" minHeight="80px" />
              </Surface>
            )}
            {/* ERROR before EMPTY (Equoria-4hra5, FRONTEND_ASYNC_STATE_DOCTRINE
                §1): a failed fetch must NEVER fall through to the honest empty
                state — "No transactions yet" over a failed load is a lie on a
                financial surface. Retry is wired to refetch; the raw server
                error text is never rendered (§3 taxonomy). */}
            {/* A failed FIRST load, or a failed REFRESH of rows already shown
                (Equoria-eazaw). A failed older-page read is reported at its own
                "Show older" button instead, and the rows stay. */}
            {transactionsError && (!transactionsLoaded || !olderTransactionsFailed) && (
              <ErrorState
                title="Couldn't load transactions"
                message={`We couldn't load your ledger. ${userMessageFor(transactionsErrorObj).message}`}
                retry={
                  userMessageFor(transactionsErrorObj).retryable
                    ? { label: 'Try Again', onClick: () => refetchTransactions() }
                    : undefined
                }
              />
            )}
            {/* EMPTY is reachable ONLY through a successful, genuinely-empty
                fetch (gated on isSuccess), never on a failed one. */}
            {transactionsLoaded && transactions.length === 0 && (
              <EmptyState
                variant="first-use"
                icon={<Coins className="h-8 w-8" aria-hidden="true" />}
                title="No transactions yet"
                description="Claim a reward or enter a competition to start your ledger."
              />
            )}
            {transactionsLoaded &&
              transactions.map((tx) => (
                <Surface
                  variant="subtle"
                  key={tx.id}
                  className="flex items-center justify-between p-4"
                  data-testid={`transaction-${tx.id}`}
                >
                  <div className="flex items-center gap-3">
                    <IconBox variant={tx.type === 'credit' ? 'success' : 'danger'} size="sm">
                      {tx.type === 'credit' ? (
                        <ArrowDownLeft aria-hidden="true" />
                      ) : (
                        <ArrowUpRight aria-hidden="true" />
                      )}
                    </IconBox>
                    <div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        {tx.description}
                      </p>
                      <span className="text-xs text-[var(--text-muted)] flex items-center gap-1 mt-0.5">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        {/* Equoria-2dnd2: shared util (guard); en-GB locale preserved. */}
                        {formatDate(
                          tx.timestamp,
                          { day: 'numeric', month: 'short', year: 'numeric' },
                          undefined,
                          'en-GB'
                        )}
                        {tx.balanceAfter !== null && (
                          <span className="ml-2">
                            Balance <Currency amount={tx.balanceAfter} showIcon={false} />
                          </span>
                        )}
                      </span>
                    </div>
                  </div>
                  <Currency
                    amount={tx.type === 'credit' ? tx.amount : -tx.amount}
                    variant="signed"
                    showIcon={false}
                    className="text-base font-bold"
                  />
                </Surface>
              ))}
            {transactionsLoaded && hasOlderTransactions && (
              <div className="flex flex-col items-start gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void fetchOlderTransactions()}
                  pending={fetchingOlderTransactions}
                  data-testid="older-transactions-button"
                >
                  Show older
                </Button>
                {olderTransactionsFailed && (
                  <InlineError
                    message={`We couldn't load older entries. ${userMessageFor(transactionsErrorObj).message}`}
                  />
                )}
              </div>
            )}
          </div>
        </section>

        {/* Info Panel */}
        <Surface variant="subtle" className="p-5 text-sm text-[var(--text-muted)]">
          <h3 className="type-label mb-2">About the Vault</h3>
          <ul className="space-y-1 list-disc list-inside text-xs leading-relaxed">
            <li>Coins are earned through competitions, breeding sales, and weekly rewards</li>
            <li>Weekly rewards of 5,000 coins reset every Sunday at midnight</li>
            <li>Transaction history is persisted to your account ledger</li>
            <li>Coins are spent at the Tack Shop, Vet Clinic, Feed Shop, and Farrier</li>
          </ul>
        </Surface>
      </div>
    </PageContainer>
  );
};

export default BankPage;

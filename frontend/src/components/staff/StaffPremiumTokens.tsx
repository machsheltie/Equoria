/**
 * StaffPremiumTokens: the Owner gives a player Premium Tokens and takes them back (Equoria-li9s4.2,
 * owner rulings Q-DESK-468, 618, 619, 622).
 *
 * No confirm page and no receipt: each button names its amount, and the list below shows what
 * happened. A take-back takes what the player still has and writes off the rest.
 */

import React, { useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormField, Input } from '@/components/ui/form';
import { ErrorState, InlineError, SectionLoading } from '@/components/ui/state';
import { isCheckinRequired, useLookupUser } from '@/hooks/api/useStaff';
import {
  useGivePremiumTokens,
  usePlayerPremiumTokens,
  useTakeBackPremiumTokens,
} from '@/hooks/api/useStaffPremiumTokens';
import type { NewTokenGift, PlayerTokens, TokenGift } from '@/lib/api/staffPremiumTokens';
import { userMessageFor } from '@/lib/http/userMessage';
import {
  earlierGiftWentThrough,
  giftWords,
  numberWords,
  onlyPlayers,
  premiumTokenError,
  premiumTokenWords,
  tokenWords,
  walletFull,
} from './premiumTokenWords';
import RefreshFailedNotice from './RefreshFailedNotice';
import { staffErrorMessage } from './staffMessages';
import StaffSection from './StaffSection';
import '@/styles/staffPremium.css';

/** The most the server keeps for one player. */
const mostTokens = 2147483647;

/** A button that names its amount breaks onto two lines before it leaves a narrow screen. */
const wraps = 'h-auto min-h-11 whitespace-normal text-balance';

const lookupMessages = {
  400: 'Enter a username.',
  404: 'No player goes by that name.',
};

function useCheckinWatch(errors: unknown[], onCheckinRequired: () => void) {
  const lapsed = errors.some(isCheckinRequired);
  useEffect(() => {
    if (lapsed) onCheckinRequired();
  }, [lapsed, onCheckinRequired]);
}

/**
 * After a lost answer the same request goes again and the server names the gift it already made.
 * A new gift always comes after the newest one the page showed.
 */
const isEarlierGift = (given: { entryId: number }, { lastGiftId }: NewTokenGift) =>
  lastGiftId !== null && given.entryId <= lastGiftId;

interface PlayerProps {
  userId: string;
  onCheckinRequired: () => void;
}

function GiveForm({ userId, player, onCheckinRequired }: PlayerProps & { player: PlayerTokens }) {
  const give = useGivePremiumTokens(userId);
  const [typed, setTyped] = useState('');
  useCheckinWatch([give.error], onCheckinRequired);

  const tokens = /^\d+$/.test(typed.trim()) ? Number(typed) : 0;
  const tooMany = tokens > mostTokens;
  const ready = tokens > 0 && !tooMany;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready || give.isPending) return;
    const lastGiftId = player.gifts.find((gift) => gift.from === 'gift')?.id ?? null;
    // What was typed stays until the server has made this gift.
    give.mutate(
      { tokens, lastGiftId },
      {
        onSuccess: (given, gift) => {
          if (!isEarlierGift(given, gift)) setTyped('');
        },
      }
    );
  };

  return (
    <form onSubmit={submit} className="staff-premium__stack" noValidate>
      <div className="staff-premium__line">
        <FormField label="Tokens to give" className="staff-premium__amount">
          {(field) => (
            <Input
              {...field}
              inputMode="numeric"
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          )}
        </FormField>
        <Button
          type="submit"
          variant="secondary"
          className={wraps}
          pending={give.isPending}
          disabled={!ready}
        >
          {ready ? `Give ${tokenWords(tokens)}` : 'Give tokens'}
        </Button>
      </div>
      {tooMany && <InlineError message={walletFull} />}
      {give.isError && !tooMany && <InlineError message={premiumTokenError(give.error)} />}
      {give.isSuccess && !tooMany && isEarlierGift(give.data, give.variables) && (
        <InlineError message={earlierGiftWentThrough} />
      )}
    </form>
  );
}

function GiftRow({
  gift,
  userId,
  balance,
  onCheckinRequired,
}: PlayerProps & { gift: TokenGift; balance: number }) {
  const takeBack = useTakeBackPremiumTokens(userId);
  const wordsId = useId();
  useCheckinWatch([takeBack.error], onCheckinRequired);
  const { takenBack } = gift;

  return (
    <li className="staff-premium__gift">
      <div className="staff-premium__line">
        <span id={wordsId} className="staff-premium__words">
          {giftWords(gift)}
        </span>
        {!takenBack && balance > 0 && (
          <Button
            variant="secondary"
            className={wraps}
            aria-describedby={wordsId}
            pending={takeBack.isPending}
            onClick={() => takeBack.mutate(gift.id)}
          >
            Take back {numberWords(Math.min(gift.tokens, balance))} of {numberWords(gift.tokens)}
          </Button>
        )}
      </div>
      {takenBack && (
        <p className="staff-premium__note">
          Taken back: {numberWords(takenBack.taken)}. Written off:{' '}
          {numberWords(takenBack.writtenOff)}.
        </p>
      )}
      {/* Once the list shows it as taken back, a lost answer is no longer a problem. */}
      {takeBack.isError && !takenBack && (
        <InlineError message={premiumTokenError(takeBack.error)} />
      )}
    </li>
  );
}

function FoundPlayer({ userId, onCheckinRequired }: PlayerProps) {
  const tokens = usePlayerPremiumTokens(userId);
  useCheckinWatch([tokens.error], onCheckinRequired);
  const headingId = useId();

  if (tokens.isPending) {
    return <SectionLoading label="Loading the player's tokens" />;
  }
  if (!tokens.data) {
    const { title, retryable } = userMessageFor(tokens.error);
    return (
      <ErrorState
        title={title}
        message={premiumTokenError(tokens.error)}
        retry={retryable ? { label: 'Try Again', onClick: () => void tokens.refetch() } : undefined}
      />
    );
  }

  const player = tokens.data;
  const { username, balance, gifts } = player;
  const nothingToTake = balance === 0 && gifts.some((gift) => !gift.takenBack);
  return (
    <div className="staff-premium__stack staff-premium__stack--roomy">
      {tokens.isRefetchError && (
        <RefreshFailedNotice
          what="the player's tokens"
          error={tokens.error}
          onRetry={() => void tokens.refetch()}
          pending={tokens.isRefetching}
        />
      )}
      <p role="status" className="staff-premium__words">
        {username} has {balance === 0 ? 'no Premium Tokens' : premiumTokenWords(balance)}.
      </p>
      {player.isPlayer ? (
        <GiveForm userId={userId} player={player} onCheckinRequired={onCheckinRequired} />
      ) : (
        <p className="staff-premium__note">{onlyPlayers}</p>
      )}
      <section aria-labelledby={headingId}>
        <h3 id={headingId} className="staff-premium__heading">
          Tokens given to {username}
        </h3>
        {gifts.length === 0 ? (
          <p className="staff-premium__note">No tokens given yet.</p>
        ) : (
          <ul className="staff-premium__gifts">
            {gifts.map((gift) => (
              <GiftRow
                key={gift.id}
                gift={gift}
                userId={userId}
                balance={balance}
                onCheckinRequired={onCheckinRequired}
              />
            ))}
          </ul>
        )}
        {nothingToTake && (
          <p className="staff-premium__note">{username} has no tokens left to take back.</p>
        )}
      </section>
    </div>
  );
}

export interface StaffPremiumTokensProps {
  onCheckinRequired: () => void;
}

export function StaffPremiumTokens({ onCheckinRequired }: StaffPremiumTokensProps) {
  const lookup = useLookupUser();
  const [username, setUsername] = useState('');
  useCheckinWatch([lookup.error], onCheckinRequired);

  const find = (event: React.FormEvent) => {
    event.preventDefault();
    if (username.trim() !== '') lookup.mutate(username.trim());
  };

  return (
    <StaffSection
      title="Premium Tokens"
      intro="Only you can give tokens or take them back. Players can spend them once the Premium Shop opens."
    >
      <div className="staff-premium__stack staff-premium__stack--roomy">
        <form onSubmit={find} className="staff-premium__stack" noValidate>
          <div className="staff-premium__line">
            <FormField label="Player's username" className="staff-premium__name">
              {(field) => (
                <Input
                  {...field}
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="off"
                />
              )}
            </FormField>
            <Button
              type="submit"
              variant="secondary"
              pending={lookup.isPending}
              disabled={username.trim() === ''}
            >
              Find
            </Button>
          </div>
          {lookup.isError && (
            <InlineError message={staffErrorMessage(lookup.error, lookupMessages)} />
          )}
        </form>
        {lookup.data && (
          <FoundPlayer
            key={lookup.data.id}
            userId={lookup.data.id}
            onCheckinRequired={onCheckinRequired}
          />
        )}
      </div>
    </StaffSection>
  );
}

export default StaffPremiumTokens;

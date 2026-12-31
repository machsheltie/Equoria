/**
 * The Stud / Sale tab's visitor actions (owner ruling q205 and the coordinator
 * directive 2026-10-28: a visitor sees the owner's horse page read-only, with
 * only the visitor's own actions, in the Stud / Sale area).
 *
 * Owner rulings carried over from the old visitor view: q90 the "Standing at
 * stud" plaque with the fee, Public or Private, and the owner; q91/q94 a
 * stallion at stud carries "Breed to <name> (<fee>)"; q95/q107 a stallion
 * owner arriving at a requesting mare (…?request=<id>) accepts or rejects
 * there. A horse listed for sale carries one-click "Buy <name> (<price>)"
 * (owner ruling 2026-10-26: the price on the button, no confirm page). So a press
 * meant for other terms buys nothing (Equoria-gt5pt).
 *
 * A read can take him off stud or off sale while a press is awaited. The plaque and
 * Buy go then, and what became of the press is still said (Equoria-4iiq0).
 */

import React, { useCallback, useLayoutEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useLastBooking, useStudRequests } from '@/hooks/api/useStuds';
import { useBuyAtShownPrice } from '@/hooks/api/useMarketplace';
import { isKnownGone } from '@/hooks/api/saleNews';
import { isBuying, useNotePress, useSaleNow, useTold, wordsFor } from '@/hooks/api/useLeftPurchase';
import { useMutationCacheNow } from '@/hooks/api/useMutatingNow';
import { useFreshPress } from '@/hooks/useFreshPress';
import { InlineError } from '@/components/ui/state';
import type { ApiError } from '@/lib/api-client';
import { actionMessageFor, buyHorseRefused, buyHorseRefusalCodes } from '@/lib/http/actionMessage';
import type { HorseVisit } from '@/lib/api/studs';
import BreedToStallion from './BreedToStallion';
import RequestAnswer from './RequestAnswer';
import { StarMark } from './StarMark';
import '@/styles/horsePage.css';
import '@/styles/horseTackRoom.css';
import '@/styles/studBreeding.css';

const StudPlaque: React.FC<{ horse: HorseVisit }> = ({ horse }) => {
  // His Breed part stays for a booking, running or answered, also once he has left stud.
  const booked = useLastBooking(horse.id)?.state.variables;
  const terms =
    horse.stud ??
    (booked && {
      mode: booked.kind === 'private' ? ('private' as const) : ('public' as const),
      fee: booked.fee,
    });
  if (!terms) return null;
  const isPublic = terms.mode === 'public';
  return (
    // One section in one place: the Breed part that drew an answer is the one that tells it.
    <section
      className={horse.stud ? 'stud-plaque' : 'stud-booking-told'}
      aria-labelledby={horse.stud ? `stud-plaque-${horse.id}` : undefined}
    >
      {horse.stud && (
        <>
          <h2 id={`stud-plaque-${horse.id}`} className="stud-plaque__title">
            <StarMark /> Standing at stud
          </h2>
          {horse.owner && (
            <p className="stud-plaque__accent">
              {horse.name} stands with {horse.owner.username}.
            </p>
          )}
          <dl className="stud-plaque__terms">
            <div>
              <dt>Fee</dt>
              <dd className="stud-plaque__fee">{terms.fee.toLocaleString()} EQ</dd>
            </div>
            <div>
              <dt>Booking</dt>
              <dd>
                <span className={`stud-mode stud-mode--${terms.mode}`}>
                  {isPublic ? 'Public Stud' : 'Private Stud'}
                </span>
              </dd>
            </div>
            {horse.owner && (
              <div>
                <dt>Owner</dt>
                <dd>{horse.owner.username}</dd>
              </div>
            )}
          </dl>
          <p className="horse-page-quiet tack-room__words">
            {isPublic
              ? 'Public Stud: the breeding happens at once.'
              : 'Private Stud: the owner is sent your request and replies.'}
          </p>
        </>
      )}
      {horse.sex === 'Stallion' && !horse.isOwn && (
        <BreedToStallion
          stallion={{ id: horse.id, name: horse.name, breed: horse.breed }}
          kind={terms.mode}
          fee={terms.fee}
          ownerName={horse.owner?.username ?? null}
          isAnswerOnly={!horse.stud}
        />
      )}
    </section>
  );
};

/** Accept / Reject when a stallion owner arrived from one of her requests. */
const RequestFromLink: React.FC<{ horse: HorseVisit; requestId: number }> = ({
  horse,
  requestId,
}) => {
  const incoming = useStudRequests({ role: 'incoming', damId: horse.id });
  // Answered here: stay after the refetch so what happened, or the refusal,
  // is still said once the request is no longer pending (Equoria-e7tgc.10).
  const [answeredHere, setAnsweredHere] = useState(false);
  const request = incoming.data?.requests.find((row) => row.id === requestId);
  const pending = request?.status === 'PENDING';
  if (!request || !(pending || answeredHere)) return null;
  return (
    <section className="stud-request-link" aria-label="Breeding request">
      <p className="horse-page-quiet">
        {request.counterparty.username} asks to breed {horse.name} to {request.sire.name} for{' '}
        {request.fee.toLocaleString()} EQ.
      </p>
      <RequestAnswer
        requestId={request.id}
        mareName={horse.name}
        stallionName={request.sire.name}
        fee={request.fee}
        mareOwnerName={request.counterparty.username}
        open={pending}
        onAnswer={() => setAnsweredHere(true)}
      />
    </section>
  );
};

interface BuyHorseButtonProps {
  horse: HorseVisit;
  price: number;
  /** He is not for sale any more: only what became of the last press is said. */
  isAnswerOnly: boolean;
  /** Runs with a press and the price it was made at. */
  onPress: (_press: number, _price: number) => void;
  /** The tab says where Buy stood what became of the press. */
  onSaidByTab: () => void;
}

/** One click buys a listed horse; a failure is said beside the button. */
const BuyHorseButton: React.FC<BuyHorseButtonProps> = ({
  horse,
  price: listedPrice,
  isAnswerOnly,
  onPress,
  onSaidByTab,
}) => {
  const client = useQueryClient();
  const buy = useBuyAtShownPrice(listedPrice, horse.id);
  const price = buy.price;
  // Asked of the cache: this button may be a new one while the purchase still runs.
  const isBusy = useMutationCacheNow((cache) => isBuying(cache, horse.id));
  // A press on "Buying…" agrees to no price. A new price must have stood a moment; a new color
  // at the same price need not.
  const press = useFreshPress(isBusy ? '' : `${price} ${horse.colorName}`, `${price}`);
  const { gone, gonePress } = useSaleNow(horse.id);
  const isSaidByTab = gone !== undefined && gonePress === buy.press;
  useLayoutEffect(() => {
    if (isSaidByTab) onSaidByTab();
  }, [isSaidByTab, onSaidByTab]);
  // What became of the press is drawn here or by the tab, so the catalog does not tell it.
  useTold(buy.isPending ? undefined : buy.press);
  if (isAnswerOnly) {
    if (!buy.isError || isSaidByTab) return null;
    return (
      <div className="tack-room__refusal">
        <InlineError message={wordsFor(horse.name, buy.error as unknown as ApiError)} />
      </div>
    );
  }
  return (
    <div>
      <button
        type="button"
        className="horse-page-button horse-page-button--primary"
        {...press.watch}
        onClick={(event) => {
          // Asked of the cache, not the last render: a second press can come before the redraw.
          if (!press.isFresh(event) || isBuying(client, horse.id)) return;
          onPress(buy.mutate({ horseId: horse.id, color: horse.colorName }), listedPrice);
        }}
        disabled={isBusy}
        aria-busy={isBusy}
      >
        {isBusy ? 'Buying…' : `Buy ${horse.name} (${price.toLocaleString()} EQ)`}
      </button>
      {buy.isError && !isKnownGone(client, horse.id) && (
        <div className="tack-room__refusal">
          <InlineError
            message={actionMessageFor(buy.error, buyHorseRefused, buyHorseRefusalCodes)}
          />
        </div>
      )}
    </div>
  );
};

/**
 * Buy, and what became of the last press of it. A read can take him off sale before the
 * answer comes, or after it: the button goes, and its part stays for the words. A press
 * whose answer is not drawn when the player leaves is left to the Sale Catalog.
 */
const Purchase: React.FC<{ horse: HorseVisit }> = ({ horse }) => {
  const notePress = useNotePress(horse);
  /** The price of the last press, until the tab has said what became of it. */
  const [pressedPrice, setPressedPrice] = useState<number>();
  const forget = useCallback(() => setPressedPrice(undefined), []);
  const offered = horse.forSale && typeof horse.salePrice === 'number' ? horse.salePrice : null;
  const price = offered ?? pressedPrice;
  if (price === undefined) return null;
  return (
    <BuyHorseButton
      horse={horse}
      price={price}
      isAnswerOnly={offered === null}
      onPress={(press, pressed) => {
        notePress(press);
        setPressedPrice(pressed);
      }}
      onSaidByTab={forget}
    />
  );
};

const VisitorStudSale: React.FC<{ horse: HorseVisit }> = ({ horse }) => {
  const [params] = useSearchParams();
  const requestId = Number(params.get('request'));
  return (
    <>
      {requestId > 0 && <RequestFromLink horse={horse} requestId={requestId} />}
      <StudPlaque horse={horse} />
      {!horse.isOwn && <Purchase key={horse.id} horse={horse} />}
    </>
  );
};

export default VisitorStudSale;

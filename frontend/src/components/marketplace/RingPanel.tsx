/**
 * The horse in the ring (Equoria-aqxv4.6, Q-DESK-1251 A): the picture, who it is, and what
 * the player can do. The price is on the button and one press pays it. There is no confirm
 * page and no receipt (owner ruling 2026-10-26). A refusal is said under the button, which
 * keeps the keyboard and then shows the price the horse has now.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { watchReadsAskedFromNow } from '@/hooks/api/useHorseShortlist';
import { isBuying } from '@/hooks/api/useLeftPurchase';
import { useBuyAtShownPrice, useReadHorseNow } from '@/hooks/api/useMarketplace';
import { useFreshPress } from '@/hooks/useFreshPress';
import { humanizeTraitKey } from '@/hooks/useHorseTraits';
import { useStillRing } from '@/hooks/useStillRing';
import type { ApiError, MarketplaceSearchHorse } from '@/lib/api-client';
import { getHorseStallImage } from '@/lib/horseStallImage';
import { actionMessageFor, buyHorseRefused, buyHorseRefusalCodes } from '@/lib/http/actionMessage';
import { isRefusal } from '@/lib/http/conflict';
import { inEq } from '@/lib/utils/saleCatalogFilters';
import { isKeyboardLost } from './SaleRecord';
import { StarShape } from './StarShape';
import { StudPairing } from './StudPairing';
import { priceLetters } from './priceLetters';
import './saleCatalog.css';
import './ringPanel.css';

export interface RingPanelProps {
  horse: MarketplaceSearchHorse;
  isStarred: boolean;
  /** Both from `useStarHorse`, which the book shares. */
  onStar: (horse: MarketplaceSearchHorse, isStarred: boolean) => void;
  starTrouble?: string;
  onPurchased: (horseName: string) => void;
  /** 'h3' in the phone's window, whose title is the h2. */
  nameAs?: 'h2' | 'h3';
}

/** Whether the catalog still says of this horse what it said then. */
const saysTheSame = (then: MarketplaceSearchHorse, now: MarketplaceSearchHorse) =>
  then.color === now.color &&
  then.sale === now.sale &&
  then.stud === now.stud &&
  then.isOwnHorse === now.isOwnHorse;

/** Another horse starts afresh: no refusal, price or mare list of the one before. */
export function RingPanel(props: RingPanelProps) {
  return <HorseInRing key={props.horse.id} {...props} />;
}

function HorseInRing({
  horse: listed,
  isStarred,
  onStar,
  starTrouble,
  onPurchased,
  nameAs: Name = 'h2',
}: RingPanelProps) {
  const name = useRef<HTMLHeadingElement>(null);
  const still = useStillRing();
  const client = useQueryClient();
  const [isBought, setIsBought] = useState(false);
  const [refused, setRefused] = useState<'sale' | 'stud'>();
  // After a refusal the horse is not what the catalog showed: what it is now, until the
  // catalog itself says something new, or is asked again and answers with this horse.
  const [newer, setNewer] = useState<{
    from: MarketplaceSearchHorse;
    now: MarketplaceSearchHorse;
  }>();
  const horse = newer && saysTheSame(newer.from, listed) ? newer.now : listed;
  // A horse listed again as before is read as the very row it was, so no difference shows it.
  useEffect(() => {
    if (!newer) return undefined;
    return watchReadsAskedFromNow(client, (rows) => {
      const now = rows.find(({ id }) => id === listed.id);
      if (now) setNewer((was) => was && { ...was, now });
    });
  }, [client, listed.id, newer]);
  const { color, sale, stud } = horse;
  const showNow = (now: MarketplaceSearchHorse) => setNewer({ from: listed, now });
  const { mutate: readNow, isPending: isReading } = useReadHorseNow((now) =>
    showNow(now ?? { ...horse, sale: null, stud: null })
  );
  const isOwn = isBought || horse.isOwnHorse === true;
  const [wasOwn] = useState(isOwn);
  const { rows, isHeld } = useOfferPlaces(!isOwn && sale !== null, stud !== null && !isBought);
  const age =
    horse.age === null ? 'Age unknown' : `${horse.age} ${horse.age === 1 ? 'year' : 'years'}`;

  const handleRefused = (what: 'sale' | 'stud', error: ApiError) => {
    // No answer, or a fault: nothing is known about the horse.
    if (!isRefusal(error) || error.statusCode === 401 || error.statusCode === 429) return;
    // This refusal carries the new price, which the button shows already.
    if (error.code === 'priceChanged') return;
    setRefused(what);
    // The code is enough to take the button away, also when the read below fails.
    if (error.code === 'notForSale') showNow({ ...horse, sale: null });
    if (error.code === 'alreadyYours') showNow({ ...horse, sale: null, isOwnHorse: true });
    readNow(horse.id);
    for (const queryKey of [['marketplace'], ['horses'], ['profile']]) {
      void client.invalidateQueries({ queryKey });
    }
  };

  // A button goes once the horse is bought, or is no longer for sale or at stud.
  // Without scrolling: on a small phone the words about it would be left below the edge.
  const offers = `${isOwn} ${Boolean(sale)} ${Boolean(stud)}`;
  useEffect(() => {
    if ((isBought || refused) && isKeyboardLost()) name.current?.focus({ preventScroll: true });
  }, [isBought, refused, offers]);

  let wordsInstead: string | undefined;
  if (refused === 'sale' && horse.isOwnHorse) wordsInstead = buyHorseRefusalCodes.alreadyYours;
  else if (refused === 'sale' && !sale) wordsInstead = buyHorseRefusalCodes.notForSale;
  else if (refused === 'stud' && !stud) {
    wordsInstead = `${horse.name} is no longer standing at stud.`;
  }

  return (
    <section ref={still.panel} className="ring-panel" aria-label="In the ring">
      <div ref={still.about} className="ring-panel__about">
        <RingPicture horse={horse} />
        <div ref={still.words} className="ring-panel__words">
          <Name ref={name} className="ring-panel__name" tabIndex={-1}>
            {horse.name}
          </Name>
          <p className="ring-panel__facts">
            {horse.breed} · {age} · {horse.sex}
          </p>
          <p className="ring-panel__small">
            {color ?? 'Color unknown'} · #{horse.id}
          </p>
          <p className="ring-panel__seller">
            <span>
              From <Seller username={horse.owner.username} />
            </span>
          </p>
          <Parents horse={horse} />
          <Traits horse={horse} />
        </div>
      </div>
      <div
        className="ring-panel__offers"
        data-beside={rows[0]?.length === 2 || undefined}
        data-under={rows.length > 1 || undefined}
        data-first={rows[0]?.[0]}
      >
        {/* Words that come later stand under the buttons; these were always there. */}
        {isOwn && (
          <p className="ring-panel__facts" data-from-start={wasOwn || undefined}>
            Your horse
          </p>
        )}
        {isHeld('sale') && <HeldPlace of="ring-panel__button--gilt" />}
        {!isOwn && sale && (
          <BuyButton
            horse={horse}
            listedPrice={sale.price}
            isReading={isReading}
            onBought={() => {
              setIsBought(true);
              onPurchased(horse.name);
            }}
            onRefused={(error) => handleRefused('sale', error)}
          />
        )}
        {!isOwn && !sale && !stud && !wordsInstead && <p className="ring-panel__facts">Unlisted</p>}
        {isHeld('stud') && <HeldPlace />}
        {stud && !isBought && (
          <StudPairing
            stallion={horse}
            terms={stud}
            onRefused={(error) => handleRefused('stud', error)}
          />
        )}
      </div>
      {wordsInstead && !isBought && (
        <p className="ring-panel__trouble" role="alert">
          {wordsInstead}
        </p>
      )}
      <div className="ring-panel__links">
        <Link className="ring-panel__link" to={`/horses/${horse.id}`}>
          Horse details
        </Link>
        {!isOwn && (
          <button
            type="button"
            className="ring-panel__link"
            onClick={() => onStar(horse, !isStarred)}
          >
            <StarShape className="ring-panel__star" isFilled={isStarred} />
            {isStarred ? 'Remove from shortlist' : 'Add to shortlist'}
          </button>
        )}
      </div>
      {starTrouble && (
        <p className="ring-panel__trouble" role="alert">
          {starTrouble}
        </p>
      )}
    </section>
  );
}

type Offer = 'sale' | 'stud';

/**
 * Where the buttons stand. Two that came together stand side by side; one that comes later
 * stands under the first, which stays. The place of one that is gone is kept while the other
 * is there: Buy must never slide to where Breed was.
 */
function useOfferPlaces(canBuy: boolean, canBreed: boolean) {
  const [rows, setRows] = useState<Offer[][]>([]);
  const now = { sale: canBuy, stud: canBreed };
  const known = rows.flat();
  const come = (['sale', 'stud'] as const).filter((each) => now[each] && !known.includes(each));
  if (come.length > 0) setRows([...rows, come]);
  const isHeld = (offer: Offer) => known.includes(offer) && !now[offer] && (canBuy || canBreed);
  return { rows, isHeld };
}

/** As large as the button that stood here. */
function HeldPlace({ of = '' }: { of?: string }) {
  return (
    <span className={`ring-panel__button ring-panel__button--priced ${of}`} data-held aria-hidden>
      &nbsp;
    </span>
  );
}

type OneHorse = { horse: MarketplaceSearchHorse };

function RingPicture({ horse: { imageUrl, breed, color, name } }: OneHorse) {
  const [failedSrc, setFailedSrc] = useState<string>();
  const { src } = getHorseStallImage(imageUrl, breed);
  return src && src !== failedSrc ? (
    <span className="ring-panel__picture">
      <img src={src} alt={name} draggable={false} onError={() => setFailedSrc(src)} />
    </span>
  ) : (
    <p className="ring-panel__pending">Portrait pending{color && ` · ${color}`}</p>
  );
}

function Seller({ username }: { username: string }) {
  if (!username || username === 'Unknown') return <>an unknown stable</>;
  return (
    <Link className="ring-panel__seller-link" to={`/players/${encodeURIComponent(username)}`}>
      {username}
    </Link>
  );
}

/** A store horse has no parents, and then no line. */
function Parents({ horse: { sire, dam } }: OneHorse) {
  if (!sire && !dam) return null;
  const words = sire ? `By ${sire.name}${dam ? ` out of ${dam.name}` : ''}` : `Out of ${dam?.name}`;
  return <p className="ring-panel__facts">{words}</p>;
}

function Traits({ horse: { revealedTraits, traitLabels } }: OneHorse) {
  const names = [...revealedTraits.positive, ...revealedTraits.negative].map(
    (key) => traitLabels?.[key] ?? humanizeTraitKey(key)
  );
  if (names.length === 0) return null;
  return (
    <p className="ring-panel__small">
      {names.length === 1 ? 'Revealed trait' : 'Revealed traits'} · {names.join(', ')}
    </p>
  );
}

interface BuyButtonProps extends OneHorse {
  listedPrice: number;
  /** After a refusal the horse is read again; nothing is bought until it is known what it is. */
  isReading: boolean;
  onBought: () => void;
  onRefused: (error: ApiError) => void;
}

function BuyButton({ horse, listedPrice, isReading, onBought, onRefused }: BuyButtonProps) {
  const wordsId = useId();
  const client = useQueryClient();
  const { user } = useAuth();
  const buy = useBuyAtShownPrice(listedPrice);
  // An unknown balance is not an empty one: the server then judges.
  const cannotAfford = typeof user?.money === 'number' && user.money < buy.price;
  const press = useFreshPress(`${buy.price} ${horse.color}`);

  // Each refusal is a new error. The hook tells its caller only of a changed color. Told
  // before anything is drawn: the panel says "no longer for sale" itself, and the same words
  // would otherwise come here first, go again and be read out twice.
  const error = buy.error as unknown as ApiError | null;
  const tellRefused = useRef(onRefused);
  useLayoutEffect(() => {
    tellRefused.current = onRefused;
  });
  useLayoutEffect(() => {
    if (error) tellRefused.current(error);
  }, [error]);

  const label = `Buy for ${inEq(buy.price)}`;
  const handleBuy = (event: MouseEvent) => {
    // Asked of the cache, not the last render: a second press can come before the redraw.
    if (!press.isFresh(event) || cannotAfford || isReading || isBuying(client, horse.id)) return;
    buy.mutate({ horseId: horse.id, color: horse.color }, { onSuccess: onBought });
  };

  return (
    <>
      {/* aria-disabled, not disabled: the keyboard's place stays on the button. */}
      <button
        type="button"
        className="ring-panel__button ring-panel__button--priced ring-panel__button--gilt"
        style={priceLetters(label)}
        aria-disabled={cannotAfford || buy.isPending || isReading || undefined}
        aria-busy={buy.isPending || undefined}
        aria-describedby={wordsId}
        {...press.watch}
        onClick={handleBuy}
      >
        {label}
      </button>
      <div id={wordsId}>
        {buy.isError && (
          <p className="ring-panel__trouble" role="alert">
            {actionMessageFor(buy.error, buyHorseRefused, buyHorseRefusalCodes)}
          </p>
        )}
        {cannotAfford && !buy.isPending && error?.code !== 'insufficientFunds' && (
          <p className="ring-panel__small">You do not have enough EQ to buy this horse.</p>
        )}
      </div>
    </>
  );
}

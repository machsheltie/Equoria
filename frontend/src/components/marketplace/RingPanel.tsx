/**
 * The horse in the ring (Equoria-aqxv4.6, Q-DESK-1251 A): the picture, who it is, and what
 * the player can do. The price is on the button and one press pays it. There is no confirm
 * page and no receipt (owner ruling 2026-10-26). A refusal is said at the button, which keeps
 * the keyboard and then shows the price the horse has now: under it in the phone's window, and
 * above it beside the book, where the menu at the foot of the screen would lie over it.
 */
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Told, ToldPlace } from '@/components/common/Told';
import { useAuth } from '@/contexts/AuthContext';
import {
  isKnownGone,
  noteRefusal,
  noteRowGiven,
  pressRefused,
  useSaleNews,
} from '@/hooks/api/saleNews';
import { isBuying, markTold, useNotePress, useTold, wordsFor } from '@/hooks/api/useLeftPurchase';
import { useBuyAtShownPrice, useReadHorseNow } from '@/hooks/api/useMarketplace';
import { useMutationCacheNow } from '@/hooks/api/useMutatingNow';
import { dropReadsUnderWay, useLastBooking } from '@/hooks/api/useStuds';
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
  /** It stands beside the book, and not in the phone's window. */
  isBesideBook?: boolean;
  /** Words about other horses, only beside the book: the window has them under the panel. */
  children?: ReactNode;
}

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
  isBesideBook = false,
  children,
}: RingPanelProps) {
  const name = useRef<HTMLHeadingElement>(null);
  const still = useStillRing();
  const client = useQueryClient();
  const [isBought, setIsBought] = useState(false);
  // The last press of Buy in this ring: only its answer is told here, and one press at a time
  // runs. A read can take Buy away before the answer comes, also because the horse is the
  // player's by then. Whatever is not told when the ring goes is left to the page.
  const [asked, setAsked] = useState<Asked>();
  const notePress = useNotePress(listed);
  const handleTold = useCallback(
    (press: number) => setAsked((was) => (was?.press === press ? { ...was, isTold: true } : was)),
    []
  );
  // After a refusal the horse is not what the catalog showed, but what is known since.
  const news = useSaleNews(listed.id);
  const { sale: saleRefusal, stud: studRefusal } = news?.refusals ?? {};
  const salePress = saleRefusal?.press;
  const studPress = studRefusal?.press;
  const hasRefusal = Boolean(saleRefusal || studRefusal);
  const horse = { ...listed, ...news?.said };
  const { color, sale, stud } = horse;
  // His Breed part stays for a booking, running or answered, also once he has left stud.
  const booked = useLastBooking(listed.id)?.state.variables;
  // The last booking whose answer his Breed part here tells: another ring can show him too.
  const [toldBooking, setToldBooking] = useState<number>();
  const studTerms =
    stud ??
    (booked && {
      mode: booked.kind === 'private' ? ('private' as const) : ('public' as const),
      fee: booked.fee,
    });
  // A booking can be refused long after the mare was chosen: as he is shown by then.
  const shownNow = useRef<MarketplaceSearchHorse>(horse);
  useLayoutEffect(() => {
    shownNow.current = horse;
  });
  const given = useRef(listed);
  useLayoutEffect(() => {
    if (given.current === listed) return;
    given.current = listed;
    noteRowGiven(client, listed);
  }, [client, listed]);
  // In the same moment, so that nothing is bought before it is known what the horse is.
  const { mutate: readNow, isPending: isReading } = useReadHorseNow();
  useLayoutEffect(() => {
    if ((salePress ?? studPress) !== undefined) readNow(listed.id);
  }, [salePress, studPress, readNow, listed.id]);
  const isOwn = isBought || horse.isOwnHorse === true;
  const [wasOwn] = useState(isOwn);
  const canBuy = !isOwn && sale !== null;
  const { rows, isHeld } = useOfferPlaces(canBuy, stud !== null && !isBought);
  // Its part stays for the answer, as his Breed part does for a booking.
  const priceAwaited = asked && !asked.isTold ? asked.price : undefined;
  const buyPrice = isBought ? undefined : canBuy ? sale.price : priceAwaited;
  const age =
    horse.age === null ? 'Age unknown' : `${horse.age} ${horse.age === 1 ? 'year' : 'years'}`;

  const handleStudRefused = (error: ApiError, press: number) => {
    // No answer, or a fault: nothing is known about the horse.
    if (!isRefusal(error) || error.statusCode === 401 || error.statusCode === 429) return;
    noteRefusal(client, horse.id, 'stud', error, shownNow.current, press);
    // Again here: a read the hook asked a moment ago counts as older than the refusal.
    dropReadsUnderWay(client, horse.id);
    for (const queryKey of [['marketplace'], ['horses'], ['profile']]) {
      void client.invalidateQueries({ queryKey });
    }
  };

  // A button goes once the horse is bought, or is no longer for sale or at stud.
  // Without scrolling: on a small phone the words about it would be left below the edge.
  const offers = `${isOwn} ${Boolean(sale)} ${Boolean(stud)}`;
  useEffect(() => {
    if ((isBought || hasRefusal) && isKeyboardLost()) name.current?.focus({ preventScroll: true });
  }, [isBought, hasRefusal, salePress, studPress, offers]);

  // Where a button stood: one line for each that was refused and is gone. Only for the last
  // press: the refusal of an earlier one says nothing of one that still runs or was answered.
  const wordsInstead: { words: string; purchase?: number }[] = [];
  if (salePress !== undefined && salePress === asked?.press) {
    const { alreadyYours, notForSale } = buyHorseRefusalCodes;
    if (horse.isOwnHorse) wordsInstead.push({ words: alreadyYours, purchase: salePress });
    else if (!sale) wordsInstead.push({ words: notForSale, purchase: salePress });
  }
  const isLastBooking = !booked || booked.press === studPress;
  const isToldHere = studPress !== undefined && studPress === toldBooking;
  const hasLeftStud = isToldHere && isLastBooking && !stud;
  if (hasLeftStud) {
    wordsInstead.push({ words: `${horse.name} is no longer standing at stud.` });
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
            {color ?? 'Color unknown'} · <span className="type-record">#{horse.id}</span>
          </p>
          <p className="ring-panel__seller">
            <span>
              From <Seller username={horse.owner.username} />
            </span>
          </p>
          <Parents horse={horse} />
          <Traits horse={horse} />
          {/* Only `Told` puts anything in it. */}
          {isBesideBook && <div ref={still.setNotes} className="ring-panel__notes" />}
        </div>
      </div>
      <ToldPlace value={isBesideBook ? still.notes : undefined}>
        <Told>{children}</Told>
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
          {buyPrice !== undefined && (
            <BuyButton
              horse={horse}
              listedPrice={buyPrice}
              isAnswerOnly={!canBuy}
              onAsked={(now) => {
                notePress(now.press);
                setAsked(now);
              }}
              onTold={handleTold}
              isReading={isReading}
              onBought={() => {
                setIsBought(true);
                onPurchased(horse.name);
              }}
            />
          )}
          {!isOwn && !sale && !stud && wordsInstead.length === 0 && (
            <p className="ring-panel__facts">Unlisted</p>
          )}
          {isHeld('stud') && <HeldPlace />}
          {studTerms && (
            <StudPairing
              stallion={horse}
              terms={studTerms}
              isAnswerOnly={!stud || isBought}
              isLeftStudSaid={hasLeftStud && !isBought}
              onTold={setToldBooking}
              onRefused={handleStudRefused}
            />
          )}
        </div>
        {!isBought &&
          wordsInstead.map(({ words, purchase }) => (
            <Told key={words}>
              <Trouble purchase={purchase}>{words}</Trouble>
            </Told>
          ))}
      </ToldPlace>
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

/** A press of Buy: its number, the listed price it was made at, and whether its answer is told. */
type Asked = { press: number; price: number; isTold?: boolean };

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

/** Words that something did not go through. Drawing them tells the purchase they are about. */
function Trouble({ purchase, children }: { purchase?: number; children: string }) {
  useTold(purchase);
  return (
    <p className="ring-panel__trouble" role="alert">
      {children}
    </p>
  );
}

interface BuyButtonProps extends OneHorse {
  listedPrice: number;
  /** After a refusal the horse is read again; nothing is bought until it is known what it is. */
  isReading: boolean;
  /** The horse cannot be bought here any more: only what became of a purchase is said. */
  isAnswerOnly: boolean;
  onAsked: (_asked: Asked) => void;
  /** The refusal of this press was told, here or by the ring. */
  onTold: (_press: number) => void;
  onBought: () => void;
}

function BuyButton({
  horse,
  listedPrice,
  isReading,
  isAnswerOnly,
  onAsked,
  onTold,
  onBought,
}: BuyButtonProps) {
  const wordsId = useId();
  const client = useQueryClient();
  const { user } = useAuth();
  const buy = useBuyAtShownPrice(listedPrice);
  // Asked of the cache: the ring may have been opened again while the purchase still runs.
  const isBusy = useMutationCacheNow((cache) => isBuying(cache, horse.id));
  // An unknown balance is not an empty one: the server then judges.
  const cannotAfford = typeof user?.money === 'number' && user.money < buy.price;
  const terms = `${buy.price} ${horse.color}`;
  // The tap that chose the horse can have brought this button under the finger. It also rests
  // when it comes back after only words stood here.
  const press = useFreshPress(terms, terms, !isAnswerOnly);

  const error = buy.error as unknown as ApiError | null;
  // Told beside the button, or by the ring where it stood: nothing more is awaited. Asked of the
  // cache: the answer can be drawn here before the ring is drawn with what it says.
  const isGone = isAnswerOnly || isKnownGone(client, horse.id);
  const isTold = error !== null && (!isGone || pressRefused(client, horse.id) === buy.press);
  // That no answer came is said until the next press, also when a read then takes Buy away.
  const told = isTold && isRefusal(error) ? buy.press : undefined;
  useEffect(() => {
    if (told !== undefined) onTold(told);
  }, [told, onTold]);

  // Not as the answer comes: the player may turn away before anything of it is drawn, and then
  // the page tells it.
  useLayoutEffect(() => {
    if (buy.isSuccess && markTold(buy.press)) onBought();
  }, [buy.isSuccess, buy.press, onBought]);

  if (isAnswerOnly) {
    if (!error || isTold) return null;
    return (
      <Told>
        <Trouble purchase={buy.press}>{wordsFor(horse.name, error)}</Trouble>
      </Told>
    );
  }

  const label = `Buy for ${inEq(buy.price)}`;
  const handleBuy = (event: MouseEvent) => {
    // Asked of the cache, not the last render: a second press can come before the redraw.
    if (!press.isFresh(event) || cannotAfford || isReading || isBuying(client, horse.id)) return;
    // Bought or off sale since, and not drawn yet: another press would lose that answer.
    if (isKnownGone(client, horse.id)) return;
    const sent = { horseId: horse.id, color: horse.color };
    onAsked({ press: buy.mutate(sent), price: listedPrice });
  };

  return (
    <>
      {/* aria-disabled, not disabled: the keyboard's place stays on the button. */}
      <button
        type="button"
        className="ring-panel__button ring-panel__button--priced ring-panel__button--gilt"
        style={priceLetters(label)}
        aria-disabled={cannotAfford || isBusy || isReading || undefined}
        aria-busy={isBusy || undefined}
        aria-describedby={wordsId}
        {...press.watch}
        onClick={handleBuy}
      >
        {label}
      </button>
      <Told>
        <div id={wordsId}>
          {buy.isError && !isKnownGone(client, horse.id) && (
            <Trouble purchase={buy.press}>
              {actionMessageFor(buy.error, buyHorseRefused, buyHorseRefusalCodes)}
            </Trouble>
          )}
          {cannotAfford && !isBusy && error?.code !== 'insufficientFunds' && (
            <p className="ring-panel__small">You do not have enough EQ to buy this horse.</p>
          )}
        </div>
      </Told>
    </>
  );
}

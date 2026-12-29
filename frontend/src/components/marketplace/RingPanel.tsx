/**
 * The horse in the ring (Equoria-aqxv4.6, Q-DESK-1251 A): the picture, who it is, and what
 * the player can do. The price is on the button and one press pays it. There is no confirm
 * page and no receipt (owner ruling 2026-10-26). A refusal is said under the button, which
 * keeps the keyboard and then shows the price the horse has now.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useBuyAtShownPrice, useReadListingAgain } from '@/hooks/api/useMarketplace';
import { humanizeTraitKey } from '@/hooks/useHorseTraits';
import type { MarketplaceSearchHorse } from '@/lib/api-client';
import { getHorseStallImage } from '@/lib/horseStallImage';
import { actionMessageFor, buyHorseRefused, buyHorseRefusalCodes } from '@/lib/http/actionMessage';
import { inEq } from '@/lib/utils/saleCatalogFilters';
import { StudPairing } from './StudPairing';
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
  const [isBought, setIsBought] = useState(false);
  // The horse got another color after it was shown (Equoria-li9s4.5): what it is now, until
  // the catalog itself says so.
  const [repainted, setRepainted] = useState<{
    from: string | null;
    now: MarketplaceSearchHorse;
  }>();
  const { mutate: readAgain } = useReadListingAgain((now) =>
    setRepainted({ from: listed.color, now })
  );
  const { color, imageUrl, sale } =
    repainted && repainted.from === listed.color ? repainted.now : listed;
  const horse = { ...listed, color, imageUrl, sale };
  const { stud } = horse;
  const isOwn = isBought || horse.isOwnHorse === true;
  const age =
    horse.age === null ? 'Age unknown' : `${horse.age} ${horse.age === 1 ? 'year' : 'years'}`;

  // The Buy button goes once the horse is bought.
  useEffect(() => {
    if (isBought && document.activeElement === document.body) name.current?.focus();
  }, [isBought]);

  return (
    <section className="ring-panel" aria-label="In the ring">
      <RingPicture horse={horse} />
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
      <div className="ring-panel__offers">
        {isOwn && <p className="ring-panel__facts">Your horse</p>}
        {!isOwn && sale && (
          <BuyButton
            horse={horse}
            listedPrice={sale.price}
            onBought={() => {
              setIsBought(true);
              onPurchased(horse.name);
            }}
            onColorChanged={() => readAgain(horse.id)}
          />
        )}
        {!isOwn && !sale && !stud && <p className="ring-panel__facts">Unlisted</p>}
        {stud && !isBought && <StudPairing stallion={horse} terms={stud} />}
      </div>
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
            <span aria-hidden="true">{isStarred ? '★' : '☆'}</span>{' '}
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

/**
 * Whether this horse is being bought now, wherever the press was made. A purchase is known by
 * what it says it saw: the buy hook, shared with the horse page, has no key of its own.
 */
function isBuying(client: QueryClient, horseId: number): boolean {
  return (
    client.isMutating({
      predicate: ({ state: { variables } }) =>
        typeof variables === 'object' &&
        variables !== null &&
        'color' in variables &&
        'price' in variables &&
        'horseId' in variables &&
        variables.horseId === horseId,
    }) > 0
  );
}

interface BuyButtonProps extends OneHorse {
  listedPrice: number;
  onBought: () => void;
  onColorChanged: () => void;
}

function BuyButton({ horse, listedPrice, onBought, onColorChanged }: BuyButtonProps) {
  const wordsId = useId();
  const client = useQueryClient();
  const { user } = useAuth();
  const buy = useBuyAtShownPrice(listedPrice);
  // An unknown balance is not an empty one: the server then judges.
  const cannotAfford = typeof user?.money === 'number' && user.money < buy.price;

  const handleBuy = () => {
    // Asked of the cache, not the last render: a second press can come before the redraw.
    if (cannotAfford || isBuying(client, horse.id)) return;
    buy.mutate({ horseId: horse.id, color: horse.color }, { onSuccess: onBought, onColorChanged });
  };

  return (
    <div>
      {/* aria-disabled, not disabled: the keyboard's place stays on the button. */}
      <button
        type="button"
        className="ring-panel__button ring-panel__button--gilt"
        aria-disabled={cannotAfford || buy.isPending || undefined}
        aria-busy={buy.isPending || undefined}
        aria-describedby={wordsId}
        onClick={handleBuy}
      >
        Buy for {inEq(buy.price)}
      </button>
      <div id={wordsId}>
        {buy.isError && (
          <p className="ring-panel__trouble" role="alert">
            {actionMessageFor(buy.error, buyHorseRefused, buyHorseRefusalCodes)}
          </p>
        )}
        {cannotAfford && !buy.isPending && (
          <p className="ring-panel__small">You do not have enough EQ to buy this horse.</p>
        )}
      </div>
    </div>
  );
}

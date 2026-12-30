/**
 * "Edit listing" (Equoria-aqxv4.6, Q-DESK-1251 A): the sale price, the stud fee, Public or
 * Private, Take off sale, End stud listing. Each change is a request of its own, and when
 * one fails the window stays and says how each went. When all went well it closes: the
 * change is in the list (owner ruling q173). Shut before the answer, it leaves what was
 * refused to My listings.
 */
import { useEffect, useId, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { currentPriceOf } from '@/hooks/api/useMarketplace';
import {
  saleListingKeys,
  useChangeListing,
  type ListingChange,
  type ListingOutcome,
} from '@/hooks/api/useSaleListings';
import { useFreshPress } from '@/hooks/useFreshPress';
import type { ApiError, SaleListing } from '@/lib/api-client';
import type { StudMode } from '@/lib/api/studs';
import { maxBreedingAge, minBreedingAge } from '@/lib/horseAgePolicy';
import {
  actionMessageFor,
  changeSalePriceRefused,
  delistHorseRefused,
  listHorseRefused,
  notSavedWords,
} from '@/lib/http/actionMessage';
import { isMaleHorseSex } from '@/lib/utils';
import { inEq } from '@/lib/utils/saleCatalogFilters';
import { standingRefusal } from '@/pages/horse-detail/stud/studBreeding';
import { CatalogSelect } from './CatalogSelect';
import { CatalogWindow } from './CatalogWindow';
import { digitsOf, longestPrice } from './MoreFilters';

const lowestSale = 100;
const highestSale = 9_999_999;
const longestSale = 7;

const modeOptions: { value: StudMode; label: string }[] = [
  { value: 'public', label: 'Public' },
  { value: 'private', label: 'Private' },
];

type Terms = Pick<SaleListing, 'sale' | 'stud'>;

const statusOf = ({ error }: ListingOutcome) =>
  (error as Partial<ApiError> | undefined)?.statusCode;

/** Every route here answers 404 for a horse that is not the player's any more. */
const isNoLongerTheirs = (outcome: ListingOutcome) => statusOf(outcome) === 404;

/** The listing after a change that was made, or after a refusal that told what it is now. */
function termsAfter(terms: Terms, mode: StudMode, outcome: ListingOutcome): Terms {
  const { change, error } = outcome;
  if (error) {
    const price = currentPriceOf(error);
    if (price !== undefined) return { ...terms, sale: { price } };
    const isOffSale =
      (change.kind === 'offSale' && statusOf(outcome) === 400) ||
      (change.kind === 'price' && statusOf(outcome) === 409);
    return isOffSale ? { ...terms, sale: null } : terms;
  }
  switch (change.kind) {
    case 'list':
    case 'price':
      return { ...terms, sale: { price: change.price } };
    case 'offSale':
      return { ...terms, sale: null };
    case 'stud':
      return { ...terms, stud: { mode, fee: change.fee } };
    case 'offStud':
      return { ...terms, stud: null };
  }
}

/** Only shown beside a change that failed, so a lone success has no words here. */
function savedWords(change: ListingChange): string {
  if (change.kind === 'stud') return `The stud listing is saved: ${inEq(change.fee)}.`;
  return 'price' in change ? `The sale price is saved: ${inEq(change.price)}.` : 'Saved.';
}

function failedWords(name: string, change: ListingChange, error: unknown): string {
  if (isNoLongerTheirs({ change, error })) return `${name} is no longer yours.`;
  switch (change.kind) {
    case 'list':
      return `${notSavedWords('The sale price', error)} ${actionMessageFor(error, listHorseRefused)}`;
    case 'price': {
      const now = currentPriceOf(error);
      return now === undefined
        ? `${notSavedWords('The sale price', error)} ${actionMessageFor(error, changeSalePriceRefused)}`
        : `The sale price was not saved. It had already changed to ${inEq(now)}.`;
    }
    case 'offSale':
      return actionMessageFor(error, delistHorseRefused);
    case 'stud':
      return `${notSavedWords('The stud listing', error)} ${standingRefusal(error, name)}`;
    case 'offStud':
      return actionMessageFor(error);
  }
}

/** That the horse is gone is said once, however many changes it stopped. */
function onceGone(outcomes: ListingOutcome[]): ListingOutcome[] {
  const goneAt = outcomes.findIndex(isNoLongerTheirs);
  return outcomes.filter((each, at) => at === goneAt || !isNoLongerTheirs(each));
}

interface EditListingProps {
  listing: SaleListing;
  onClose: () => void;
  /** What was refused after this window was shut. */
  onLeftRefusal: (words: string) => void;
}

export function EditListing({ listing, onClose, onLeftRefusal }: EditListingProps) {
  const { id, name, age, sex } = listing;
  const modeId = useId();
  const client = useQueryClient();
  const save = useChangeListing(id);
  /** What the server is known to hold, so that a second press sends only what is left. */
  const [terms, setTerms] = useState<Terms>({ sale: listing.sale, stud: listing.stud });
  const [price, setPrice] = useState(String(listing.sale?.price ?? ''));
  const [fee, setFee] = useState(String(listing.stud?.fee ?? ''));
  const [mode, setMode] = useState<StudMode>(listing.stud?.mode ?? 'public');
  const [problem, setProblem] = useState<string>();
  const [outcomes, setOutcomes] = useState<ListingOutcome[]>([]);
  // Over 20 he can only be taken off stud.
  const canStand =
    isMaleHorseSex(sex) && age !== null && age >= minBreedingAge && age <= maxBreedingAge;
  const isBusy = save.isPending || undefined;
  const isGone = outcomes.some(isNoLongerTheirs);
  const isShut = useRef(false);
  useEffect(() => {
    isShut.current = false;
    return () => {
      isShut.current = true;
    };
  }, []);
  const press = useFreshPress(JSON.stringify(terms));
  const send = (kind: 'offSale' | 'offStud') => (event: MouseEvent) => {
    if (press.isFresh(event)) change([{ kind }]);
  };

  const change = (changes: ListingChange[]) => {
    // Asked of the cache, not the last render: a second press can come before the redraw.
    if (client.isMutating({ mutationKey: saleListingKeys.change(id) }) > 0) return;
    setProblem(undefined);
    setOutcomes([]);
    // Its promise, not mutate's own callbacks, which say nothing once the window is shut. It
    // never fails: each change says how it went.
    void save.mutateAsync(changes).then((done) => {
      const refused = onceGone(done).filter(({ error }) => error);
      if (isShut.current) {
        if (refused.length === 0) return;
        const why = refused.map(({ change: each, error }) => failedWords(name, each, error));
        onLeftRefusal(`Not every change to ${name} was made. ${why.join(' ')}`);
        return;
      }
      if (refused.length === 0) {
        onClose();
        return;
      }
      setTerms((before) => done.reduce((now, each) => termsAfter(now, mode, each), before));
      setOutcomes(done);
    });
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (isGone) return;
    const changes: ListingChange[] = [];
    const newPrice = Number(price);
    if (price === '' ? terms.sale : newPrice !== terms.sale?.price) {
      if (newPrice < lowestSale || newPrice > highestSale) {
        setProblem('Set a sale price from 100 to 9,999,999 EQ.');
        return;
      }
      changes.push(
        terms.sale
          ? { kind: 'price', price: newPrice, expectedPrice: terms.sale.price }
          : { kind: 'list', price: newPrice }
      );
    }
    // Public is what the box says of a stallion not at stud.
    if (canStand && (fee !== '' || terms.stud || mode === 'private')) {
      if (fee === '') {
        setProblem(
          terms.stud
            ? 'Set a stud fee, or press End stud listing.'
            : `Set a stud fee to stand ${name} at stud.`
        );
        return;
      }
      const newMode = mode === terms.stud?.mode ? undefined : mode;
      if (newMode || Number(fee) !== terms.stud?.fee) {
        changes.push({ kind: 'stud', fee: Number(fee), mode: newMode });
      }
    }
    if (changes.length === 0) onClose();
    else change(changes);
  };

  return (
    <CatalogWindow title="Edit listing" onClose={onClose}>
      <h3 className="ring-panel__name edit-listing__name">{name}</h3>
      <form className="catalog-refine__form" noValidate {...press.watch} onSubmit={handleSubmit}>
        <div className="catalog-refine__pairs">
          <label className="catalog-refine__field">
            Sale price EQ
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              className="catalog-refine__box"
              value={price}
              onChange={(event) => setPrice(digitsOf(event.target.value, longestSale))}
            />
          </label>
          {canStand && (
            <label className="catalog-refine__field">
              Stud fee EQ
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                className="catalog-refine__box"
                value={fee}
                onChange={(event) => setFee(digitsOf(event.target.value, longestPrice))}
              />
            </label>
          )}
        </div>
        {canStand && (
          <div className="catalog-refine__field">
            <label htmlFor={modeId}>Stud availability</label>
            <CatalogSelect
              id={modeId}
              value={mode}
              options={modeOptions}
              onChange={(value) => setMode(value as StudMode)}
            />
            {terms.stud?.mode === 'private' && mode === 'public' && (
              <span className="ring-panel__small">
                Requests that are waiting for your answer will be declined.
              </span>
            )}
          </div>
        )}
        {!isGone && (
          <div className="edit-listing__buttons">
            <button
              type="submit"
              className="ring-panel__button ring-panel__button--gilt"
              aria-disabled={isBusy}
              aria-busy={isBusy}
              // Enter in a box comes here too.
              onClick={(event) => {
                if (!press.isFresh(event)) event.preventDefault();
              }}
            >
              Save changes
            </button>
            {terms.sale && (
              <button
                type="button"
                className="ring-panel__button"
                aria-disabled={isBusy}
                onClick={send('offSale')}
              >
                Take off sale
              </button>
            )}
            {terms.stud && (
              <button
                type="button"
                className="ring-panel__button"
                aria-disabled={isBusy}
                onClick={send('offStud')}
              >
                End stud listing
              </button>
            )}
          </div>
        )}
        <div role="alert">
          {problem && <p className="ring-panel__trouble">{problem}</p>}
          {onceGone(outcomes).map(({ change: each, error }) => (
            <p key={each.kind} className={error ? 'ring-panel__trouble' : 'ring-panel__facts'}>
              {error ? failedWords(name, each, error) : savedWords(each)}
              {currentPriceOf(error) !== undefined && ' Press Save changes to set yours.'}
            </p>
          ))}
        </div>
      </form>
    </CatalogWindow>
  );
}

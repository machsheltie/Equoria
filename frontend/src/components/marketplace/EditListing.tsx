/**
 * "Edit listing" (Equoria-aqxv4.6, Q-DESK-1251 A): the sale price, the stud fee, Public or
 * Private, Take off sale, End stud listing. Each change is a request of its own, and when
 * one fails the window stays and says how each went. When all went well it closes: the
 * change is in the list (owner ruling q173). Shut before the answer, it leaves what was
 * refused to My listings. Only what the player wrote here is sent; the rest of the boxes
 * follow what the server is known to hold.
 */
import { useEffect, useId, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { currentPriceOf } from '@/hooks/api/useMarketplace';
import {
  isAtStudAlready,
  isNotAtStud,
  isNotKnown,
  saleListingKeys,
  useChangeListing,
  type ListingChange,
  type ListingOutcome,
  type ListingTerms,
} from '@/hooks/api/useSaleListings';
import { useIsMutatingNow } from '@/hooks/api/useMutatingNow';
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
import { isAnswerLost } from '@/lib/http/answerInTime';
import { isMaleHorseSex } from '@/lib/utils';
import { inEq, textOf } from '@/lib/utils/saleCatalogFilters';
import { standingRefusal } from '@/pages/horse-detail/stud/studBreeding';
import { CatalogSelect } from './CatalogSelect';
import { CatalogWindow } from './CatalogWindow';
import { isKeyboardLost } from './SaleRecord';

const lowestSale = 100;
const highestSale = 9_999_999;
/** The largest number the server's column holds. */
const highestFee = 2_147_483_647;

/** A whole number as it was written, 1800 or 1,800. Anything else is not guessed at. */
function wholeAmount(text: string): number | undefined {
  const written = text.trim();
  return /^(\d+|\d{1,3}(,\d{3})+)$/.test(written) ? Number(written.replace(/,/g, '')) : undefined;
}

const notWhole = (what: string) => `Write the ${what} as a whole number, like 1,800.`;

const modeOptions: { value: StudMode; label: string }[] = [
  { value: 'public', label: 'Public' },
  { value: 'private', label: 'Private' },
];

/** Only what the player changed here. */
type Draft = { price?: string; fee?: string; mode?: StudMode };

const statusOf = ({ error }: ListingOutcome) =>
  (error as Partial<ApiError> | undefined)?.statusCode;

/** Every route here answers 404 for a horse that is not the player's any more. */
const isNoLongerTheirs = (outcome: ListingOutcome) => statusOf(outcome) === 404;

/** The listing after a change that was made, or after a refusal that told what it is now. */
function termsAfter(terms: ListingTerms, outcome: ListingOutcome): ListingTerms {
  const { change, error, now, stud } = outcome;
  if (now) return now;
  if (isNotAtStud(outcome)) return { ...terms, stud: null };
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
      return stud === undefined ? terms : { ...terms, stud };
    case 'offStud':
      return { ...terms, stud: null };
  }
}

/** Only shown beside a change that failed, so a lone success has no words here. */
function savedWords({ change, now, stud = now?.stud }: ListingOutcome): string {
  if (change.kind === 'stud' && stud) return `The stud listing is saved: ${inEq(stud.fee)}.`;
  return 'price' in change ? `The sale price is saved: ${inEq(change.price)}.` : 'Saved.';
}

const studWords = (name: string, { stud }: ListingTerms) =>
  stud
    ? `${name} is at ${stud.mode === 'private' ? 'Private' : 'Public'} Stud for ${inEq(stud.fee)}.`
    : `${name} is not at stud.`;

/** The answer was lost: what the listing says now, or that nobody knows yet. */
function lostWords(name: string, change: ListingChange, now: ListingTerms | undefined): string {
  const isSale = change.kind === 'list' || change.kind === 'price' || change.kind === 'offSale';
  if (now && isSale) {
    const words = now.sale ? `for sale at ${inEq(now.sale.price)}` : 'not for sale';
    return `No answer came back. ${name} is ${words}.`;
  }
  if (now) return `No answer came back. ${studWords(name, now)}`;
  const open = {
    list: `the sale price of ${name} was saved`,
    price: `the sale price of ${name} was saved`,
    offSale: `${name} is still for sale`,
    stud: `the stud listing of ${name} was saved`,
    offStud: `${name} is still at stud`,
  }[change.kind];
  return `No answer came back, so it is not known yet whether ${open}.`;
}

function failedWords(name: string, outcome: ListingOutcome): string {
  const { change, error, now } = outcome;
  if (isNoLongerTheirs(outcome)) return `${name} is no longer yours.`;
  if (isAnswerLost(error)) return lostWords(name, change, now);
  if (isNotAtStud(outcome)) {
    return standingRefusal(error, name);
  }
  if (isAtStudAlready(outcome)) {
    return now
      ? `The stud listing was not saved. ${studWords(name, now)}`
      : standingRefusal(error, name);
  }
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
  const { save, isReadingAgain } = useChangeListing(id);
  /** What the server is known to hold, so that a second press sends only what is left. */
  const [terms, setTerms] = useState<ListingTerms>({ sale: listing.sale, stud: listing.stud });
  const [draft, setDraft] = useState<Draft>({});
  const write = (part: Draft) => setDraft((before) => ({ ...before, ...part }));
  const price = draft.price ?? textOf(terms.sale?.price);
  const fee = draft.fee ?? textOf(terms.stud?.fee);
  // Public is what the box says of a stallion not at stud.
  const mode = draft.mode ?? terms.stud?.mode ?? 'public';
  const [problem, setProblem] = useState<string>();
  const [outcomes, setOutcomes] = useState<ListingOutcome[]>([]);
  // Over 20 he can only be taken off stud.
  const canStand =
    isMaleHorseSex(sex) && age !== null && age >= minBreedingAge && age <= maxBreedingAge;
  // Asked of the cache: the window may have been opened again while a change still runs.
  const isBusy = useIsMutatingNow(saleListingKeys.change(id)) || undefined;
  const isGone = outcomes.some(isNoLongerTheirs);
  const isOpen = outcomes.some(isNotKnown);
  const mainButton = useRef<HTMLButtonElement>(null);
  // The button that was pressed left with the terms it was for.
  useEffect(() => {
    if (outcomes.length > 0 && isKeyboardLost()) mainButton.current?.focus();
  }, [outcomes]);
  const isShut = useRef(false);
  useEffect(() => {
    isShut.current = false;
    return () => {
      isShut.current = true;
    };
  }, []);
  // A second tap on "Edit", or on "Read the listing again", falls where a button has just come.
  const hasOffButtons = !isOpen && !isGone;
  const press = useFreshPress(JSON.stringify(terms), undefined, hasOffButtons ? 'fingers' : false);
  const send = (kind: 'offSale' | 'offStud') => (event: MouseEvent) => {
    if (press.isFresh(event)) ask({ changes: [{ kind }] });
  };

  const ask = (asked: Parameters<typeof save.mutateAsync>[0]) => {
    // Asked of the cache, not the last render: a second press can come before the redraw.
    if (client.isMutating({ mutationKey: saleListingKeys.change(id) }) > 0) return;
    setProblem(undefined);
    setOutcomes([]);
    // Its promise, not mutate's own callbacks, which say nothing once the window is shut. It
    // never fails: each change says how it went.
    void save.mutateAsync(asked).then((done) => {
      const refused = onceGone(done).filter(({ error }) => error);
      if (isShut.current) {
        if (refused.length === 0) return;
        const why = refused.map((each) => failedWords(name, each)).join(' ');
        const isAllLost = refused.every(({ error }) => isAnswerLost(error));
        onLeftRefusal(isAllLost ? why : `Not every change to ${name} was made. ${why}`);
        return;
      }
      if (refused.length === 0) {
        onClose();
        return;
      }
      const now = done.reduce(termsAfter, terms);
      setTerms(now);
      // What was saved, or was meant for a listing that has ended, is not asked for again.
      const isSaved = (kinds: ListingChange['kind'][]) =>
        done.some(({ change, error }) => !error && kinds.includes(change.kind));
      const isSaleDone = isSaved(['list', 'price']) || (terms.sale && !now.sale);
      const isStudDone = isSaved(['stud']) || (terms.stud && !now.stud);
      // Nor is what the listing has by now: it would come back when another tab changes it.
      setDraft(({ price, fee, mode }) => ({
        price: isSaleDone ? undefined : price,
        fee: isStudDone || (now.stud && wholeAmount(fee ?? '') === now.stud.fee) ? undefined : fee,
        mode: isStudDone || mode === now.stud?.mode ? undefined : mode,
      }));
      setOutcomes(done);
    });
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (isGone || isOpen) return;
    const changes: ListingChange[] = [];
    const newPrice = wholeAmount(price);
    // What is no whole number is a change too, also of a horse who is not for sale.
    if (price === '' ? terms.sale : newPrice === undefined || newPrice !== terms.sale?.price) {
      if (price !== '' && newPrice === undefined) {
        setProblem(notWhole('sale price'));
        return;
      }
      if (newPrice === undefined || newPrice < lowestSale) {
        setProblem('Set a sale price from 100 to 9,999,999 EQ.');
        return;
      }
      if (newPrice > highestSale) {
        setProblem('That sale price is too high. Set one from 100 to 9,999,999 EQ.');
        return;
      }
      changes.push(
        terms.sale
          ? { kind: 'price', price: newPrice, expectedPrice: terms.sale.price }
          : { kind: 'list', price: newPrice }
      );
    }
    if (canStand && (fee !== '' || terms.stud || mode === 'private')) {
      if (fee === '') {
        setProblem(
          terms.stud
            ? 'Set a stud fee, or press End stud listing.'
            : `Set a stud fee to stand ${name} at stud.`
        );
        return;
      }
      const newFee = wholeAmount(fee);
      if (newFee === undefined) {
        setProblem(notWhole('stud fee'));
        return;
      }
      if (newFee > highestFee) {
        setProblem('That stud fee is too high. The highest is 2,147,483,647 EQ.');
        return;
      }
      // Only a mode the player chose here: the listing may be another one by now.
      const newMode = draft.mode === terms.stud?.mode ? undefined : draft.mode;
      if (!terms.stud) {
        changes.push({ kind: 'stud', fee: newFee, mode: newMode, isNew: true });
      } else {
        // Nor a fee that was left alone.
        const changedFee = newFee === terms.stud.fee ? undefined : newFee;
        if (newMode) changes.push({ kind: 'stud', fee: changedFee, mode: newMode });
        else if (changedFee !== undefined) changes.push({ kind: 'stud', fee: changedFee });
      }
    }
    if (changes.length === 0) onClose();
    else ask({ changes });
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
              onChange={(event) => write({ price: event.target.value })}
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
                onChange={(event) => write({ fee: event.target.value })}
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
              onChange={(value) => write({ mode: value as StudMode })}
            />
            {terms.stud?.mode === 'private' && mode === 'public' && (
              <span className="ring-panel__small">
                Requests that are waiting for your answer will be declined.
              </span>
            )}
          </div>
        )}
        {isOpen && !isGone && (
          <div className="edit-listing__buttons">
            <button
              ref={mainButton}
              type="button"
              className="ring-panel__button ring-panel__button--gilt"
              aria-disabled={isBusy}
              aria-busy={isBusy}
              onClick={() => ask({ earlier: outcomes })}
            >
              Read the listing again
            </button>
          </div>
        )}
        {!isOpen && !isGone && (
          <div className="edit-listing__buttons">
            <button
              ref={mainButton}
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
          {isReadingAgain && (
            <p className="ring-panel__trouble">No answer came back. Reading the listing again…</p>
          )}
          {onceGone(outcomes).map((each) => (
            <p
              key={each.change.kind}
              className={each.error ? 'ring-panel__trouble' : 'ring-panel__facts'}
            >
              {each.error ? failedWords(name, each) : savedWords(each)}
              {currentPriceOf(each.error) !== undefined && ' Press Save changes to set yours.'}
            </p>
          ))}
        </div>
      </form>
    </CatalogWindow>
  );
}

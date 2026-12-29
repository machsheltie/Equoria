/**
 * "Refine the catalog": the filters the strip has no box for (Equoria-aqxv4.5,
 * Q-DESK-1251 A). Nothing changes until "See horses". Only the filters the choice
 * can answer are asked: All horses has no prices, For sale has no stud fee.
 */
import { useId, useRef, useState, type FormEvent } from 'react';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog';
import { useCoatColors } from '@/hooks/api/useMarketplace';
import type { MarketplaceSearchFilters } from '@/lib/api-client';
import { textOf, wholeOf } from '@/lib/utils/saleCatalogFilters';
import type { CatalogPartProps } from './CatalogModes';
import { CatalogSelect, withChosen } from './CatalogSelect';

/** Keeps a number inside what the server can read: prices to 999,999,999, ages to 999. */
export const longestPrice = 9;
const longestAge = 3;

export const digitsOf = (text: string, longest: number) =>
  text
    .replace(/\D/g, '')
    .replace(/^0+(?=\d)/, '')
    .slice(0, longest);

const sale = [
  { key: 'minPrice', label: 'Min. sale price EQ', longest: longestPrice },
  { key: 'maxPrice', label: 'Max. sale price EQ', longest: longestPrice },
] as const;
const stud = [
  { key: 'minStudFee', label: 'Min. stud fee EQ', longest: longestPrice },
  { key: 'maxStudFee', label: 'Max. stud fee EQ', longest: longestPrice },
] as const;
const ages = [
  { key: 'minAge', label: 'Minimum age', longest: longestAge },
  { key: 'maxAge', label: 'Maximum age', longest: longestAge },
] as const;

const accessOptions = [
  { value: '', label: 'Any access' },
  { value: 'public', label: 'Public' },
  { value: 'private', label: 'Private' },
];

type NumberKey = (typeof sale | typeof stud | typeof ages)[number]['key'];
type Draft = Partial<Record<NumberKey | 'studMode' | 'color', string>>;

interface MoreFiltersProps extends CatalogPartProps {
  open: boolean;
  onClose: () => void;
}

export function MoreFilters({ open, onClose, ...search }: MoreFiltersProps) {
  const title = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogPortal>
        <DialogOverlay className="catalog-refine__shade" />
        <DialogContent
          className="catalog-refine"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            title.current?.focus();
          }}
        >
          <div className="catalog-refine__top">
            <DialogTitle ref={title} className="catalog-refine__title" tabIndex={-1}>
              Refine the catalog
            </DialogTitle>
            <DialogClose className="catalog-refine__close" aria-label="Close">
              Close <span aria-hidden="true">×</span>
            </DialogClose>
          </div>
          <RefineForm {...search} onClose={onClose} />
        </DialogContent>
      </DialogPortal>
    </Dialog>
  );
}

function RefineForm({ filters, onChange, onClose }: Omit<MoreFiltersProps, 'open'>) {
  const id = useId();
  const fields = [...(filters.forSale ? sale : []), ...(filters.atStud ? stud : []), ...ages];
  // Only what the player changed here: the rest stays as the search has it, also when
  // the last words typed in the strip reach the search after this window opened.
  const [draft, setDraft] = useState<Draft>({});
  const write = (key: keyof Draft, value: string) =>
    setDraft((before) => ({ ...before, [key]: value }));
  const studMode = draft.studMode ?? filters.studMode ?? '';
  const color = draft.color ?? filters.color ?? '';
  const colors = useCoatColors();
  const colorOptions = [
    { value: '', label: 'Any color' },
    ...(colors.data ?? []).map((color) => ({ value: color, label: color })),
  ];

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onClose();
    onChange((before) => ({
      ...before,
      ...Object.fromEntries(
        fields.flatMap(({ key }) => {
          const typed = draft[key];
          return typed === undefined ? [] : [[key, wholeOf(typed)]];
        })
      ),
      ...(draft.studMode !== undefined && {
        studMode: (draft.studMode || undefined) as MarketplaceSearchFilters['studMode'],
      }),
      ...(draft.color !== undefined && { color: draft.color || undefined }),
      page: 1,
    }));
  };

  return (
    <form className="catalog-refine__form" onSubmit={handleSubmit}>
      <div className="catalog-refine__pairs">
        {fields.map(({ key, label, longest }) => (
          <label key={key} className="catalog-refine__field">
            {label}
            <input
              type="text"
              inputMode="numeric"
              className="catalog-refine__box"
              autoComplete="off"
              value={draft[key] ?? textOf(filters[key])}
              onChange={(event) => write(key, digitsOf(event.target.value, longest))}
            />
          </label>
        ))}
      </div>
      {filters.atStud && (
        <div className="catalog-refine__field">
          <label htmlFor={`${id}-access`}>Stud availability</label>
          <CatalogSelect
            id={`${id}-access`}
            value={studMode}
            options={accessOptions}
            onChange={(value) => write('studMode', value)}
          />
        </div>
      )}
      <div className="catalog-refine__field">
        <label htmlFor={`${id}-color`}>Coat color</label>
        <CatalogSelect
          id={`${id}-color`}
          value={color}
          options={withChosen(colorOptions, color, color)}
          onChange={(value) => write('color', value)}
        />
      </div>
      {colors.isError && (
        <p className="catalog-trouble" role="alert">
          The coat colors could not be read.{' '}
          <button
            type="button"
            className="catalog-trouble__again"
            onClick={() => void colors.refetch()}
          >
            Read the colors again
          </button>
        </p>
      )}
      <button type="submit" className="catalog-refine__see">
        See horses
      </button>
    </form>
  );
}

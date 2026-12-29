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
export const textOf = (value: number | undefined) => (value === undefined ? '' : String(value));
export const wholeOf = (text: string) => (text === '' ? undefined : Number(text));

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
  const [draft, setDraft] = useState(() => ({
    numbers: Object.fromEntries(fields.map(({ key }) => [key, textOf(filters[key])])),
    studMode: filters.studMode ?? '',
    color: filters.color ?? '',
  }));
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
      ...Object.fromEntries(fields.map(({ key }) => [key, wholeOf(draft.numbers[key])])),
      ...(filters.atStud && {
        studMode: (draft.studMode || undefined) as MarketplaceSearchFilters['studMode'],
      }),
      color: draft.color || undefined,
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
              value={draft.numbers[key]}
              onChange={(event) => {
                const typed = digitsOf(event.target.value, longest);
                setDraft((before) => ({
                  ...before,
                  numbers: { ...before.numbers, [key]: typed },
                }));
              }}
            />
          </label>
        ))}
      </div>
      {filters.atStud && (
        <div className="catalog-refine__field">
          <label htmlFor={`${id}-access`}>Stud availability</label>
          <CatalogSelect
            id={`${id}-access`}
            value={draft.studMode}
            options={accessOptions}
            onChange={(studMode) => setDraft((before) => ({ ...before, studMode }))}
          />
        </div>
      )}
      <div className="catalog-refine__field">
        <label htmlFor={`${id}-color`}>Coat color</label>
        <CatalogSelect
          id={`${id}-color`}
          value={draft.color}
          options={withChosen(colorOptions, draft.color, draft.color)}
          onChange={(color) => setDraft((before) => ({ ...before, color }))}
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

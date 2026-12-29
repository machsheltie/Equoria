/**
 * A list on the Sale Catalog whose chosen name is read in full (Q-DESK-1199).
 *
 * A closed list is one line and cuts a long name off, so the name is written over it,
 * wrapping, and the box grows to fit. The list underneath stays the control for the
 * mouse, the keyboard and screen readers, which is why the written name is hidden
 * from them.
 */
import type { SelectHTMLAttributes } from 'react';

export interface CatalogOption {
  value: string;
  label: string;
}

export interface CatalogSelectProps extends Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  'value' | 'onChange' | 'children'
> {
  value: string;
  options: CatalogOption[];
  onChange: (value: string) => void;
}

export function CatalogSelect({
  value,
  options,
  onChange,
  className = '',
  ...props
}: CatalogSelectProps) {
  return (
    <span className={`catalog-select ${className}`}>
      <select
        {...props}
        className="catalog-select__list"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <span className="catalog-select__name" aria-hidden="true">
        {options.find((option) => option.value === value)?.label}
      </span>
      <svg className="catalog-select__arrow" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M2 4l4 4 4-4" />
      </svg>
    </span>
  );
}

/** The options, with the chosen one among them while the list is still being read. */
export function withChosen(options: CatalogOption[], value: string, label: string) {
  return options.some((option) => option.value === value)
    ? options
    : [...options, { value, label }];
}

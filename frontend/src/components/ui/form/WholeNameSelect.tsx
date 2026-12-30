/**
 * WholeNameSelect — native <Select> whose closed label wraps instead of
 * clipping on narrow screens or with 200% text (Equoria-g1i3m, Equoria-xn02e).
 *
 * The native <select> remains the sole interactive control for pointer,
 * keyboard, and screen readers; an aria-hidden sibling renders the chosen
 * option's label in the same CSS grid cell so the control grows vertically
 * when the text wraps.
 */
import * as React from 'react';
import { cn } from '@/lib/utils';
import { Select, type SelectOption, type SelectProps } from './Select';
import '@/styles/wholeNameSelect.css';

export interface WholeNameSelectProps extends SelectProps {
  options: SelectOption[];
  wrapperClassName?: string;
}

const WholeNameSelect = React.forwardRef<HTMLSelectElement, WholeNameSelectProps>(
  ({ options, value, placeholder, className, wrapperClassName, style, ...props }, ref) => {
    const selectedValue = value !== undefined && value !== null ? String(value) : '';
    const selectedLabel =
      options.find((option) => option.value === selectedValue)?.label ??
      placeholder ??
      options[0]?.label ??
      '';

    return (
      <div className={cn('whole-name-select', wrapperClassName)}>
        <Select
          ref={ref}
          {...props}
          value={value}
          placeholder={placeholder}
          options={options}
          className={className}
          style={{
            backgroundPosition: 'right min(0.75rem, 12px) center',
            ...style,
          }}
        />
        <span aria-hidden="true" className="whole-name-select__label">
          {selectedLabel}
        </span>
      </div>
    );
  }
);
WholeNameSelect.displayName = 'WholeNameSelect';

export { WholeNameSelect };

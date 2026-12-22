/**
 * Currency — Equoria money display component (DECISIONS.md §9 / Equoria-o5hub.14)
 *
 * Renders a formatted number followed by "EQ" for all in-game currency contexts
 * (owner ruling Q-DESK-919 B: money reads "10,000 EQ", with no coin mark).
 * `Intl.NumberFormat` is pinned to the `'en-US'` locale for environment
 * stability (the now-deleted `src/lib/currency-utils.ts` originated this
 * choice; this file is the sole owner of the constant today). Locale-awareness
 * (per-user locale setting) is noted in DECISIONS.md §9 as the future
 * mechanism — when an i18n layer is added, replace the `currencyLocale`
 * constant below.
 *
 * Variants:
 *   standard  — full grouped digits, e.g. "12,345 EQ"                (default)
 *   compact   — Intl compact notation for ≥ 10,000 (1.2K), full below
 *   signed    — explicit +/− prefix, success/danger role colour
 *   balance   — standard + font-semibold + stat-size + gold text
 *
 * Non-finite input (NaN, ±Infinity, null, undefined cast): renders an em-dash
 * with aria-label "unknown amount" rather than silently showing "0". This is
 * intentional — see spec note in Equoria-o5hub.14.
 */

import React from 'react';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Locale constant — 'en-US' pinned for environment stability (DECISIONS.md §9).
// Replace with a runtime locale resolver when Equoria adds an i18n layer.
// ---------------------------------------------------------------------------
const currencyLocale = 'en-US';

// ---------------------------------------------------------------------------
// Intl formatter instances — created once at module level for perf.
// ---------------------------------------------------------------------------
const standardFormatter = new Intl.NumberFormat(currencyLocale, {
  maximumFractionDigits: 0,
});

const compactFormatter = new Intl.NumberFormat(currencyLocale, {
  notation: 'compact',
  maximumFractionDigits: 1,
});

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export type CurrencyVariant = 'standard' | 'compact' | 'signed' | 'balance';

export interface CurrencyProps {
  /** The amount to display. Non-finite values render as "—". */
  amount: number;
  /**
   * Display variant:
   *  - `standard`  full grouped digits (12,345)
   *  - `compact`   compact notation for ≥ 10,000 only; full below (9,999 / 10K)
   *  - `signed`    explicit +/− prefix with success/danger role colouring
   *  - `balance`   standard + font-semibold + --text-stat size + gold colour
   */
  variant?: CurrencyVariant;
  /**
   * When provided and `amount === 0`, renders this label (e.g. "Free") instead
   * of "0 EQ". Replaces page-local `amount === 0 ? 'Free' : …`
   * wrappers (competition entry fees). Omitted → zero renders as "0 EQ".
   */
  zeroLabel?: string;
  /** Extra classes appended to the root span. */
  className?: string;
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

/**
 * Format `amount` per the requested variant.
 * Returns `{ text, signed }` where `signed` is the +/− prefix for the signed
 * variant (empty string for others).
 */
function formatAmount(
  amount: number,
  variant: CurrencyVariant
): { formatted: string; prefix: string } {
  // Both standard/balance use the same full formatter
  if (variant === 'standard' || variant === 'balance') {
    return { formatted: standardFormatter.format(Math.trunc(amount)), prefix: '' };
  }

  if (variant === 'compact') {
    const abs = Math.abs(amount);
    const trunced = Math.trunc(amount);
    if (abs >= 10_000) {
      // Compact uses the raw value so the K/M suffix stays correct for negatives
      return { formatted: compactFormatter.format(trunced), prefix: '' };
    }
    // Below the compact threshold, use full formatting
    return { formatted: standardFormatter.format(trunced), prefix: '' };
  }

  // signed variant
  if (variant === 'signed') {
    const trunced = Math.trunc(amount);
    const prefix = trunced >= 0 ? '+' : ''; // minus is part of the Intl output
    return { formatted: standardFormatter.format(trunced), prefix };
  }

  // fallback (should never reach)
  return { formatted: standardFormatter.format(Math.trunc(amount)), prefix: '' };
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Inline formatted number + "EQ".
 *
 * @example
 *   <Currency amount={12345} />
 *   <Currency amount={balance} variant="balance" />
 *   <Currency amount={delta} variant="signed" />
 *   <Currency amount={bigNumber} variant="compact" />
 */
const Currency: React.FC<CurrencyProps> = ({
  amount,
  variant = 'standard',
  zeroLabel,
  className,
}) => {
  // --- Non-finite guard -----------------------------------------------------
  if (!Number.isFinite(amount)) {
    return (
      <span
        className={cn('inline-flex items-center', className)}
        aria-label="unknown amount"
        data-testid="currency"
      >
        <span>—</span>
      </span>
    );
  }

  // --- zeroLabel branch -------------------------------------------------------
  // amount === 0 with a zeroLabel renders the label only — no "0 EQ".
  // The label is visible text, so no aria-label is needed; data-testid is kept
  // so currency call sites remain queryable.
  if (amount === 0 && zeroLabel) {
    return (
      <span className={cn('inline-flex items-center', className)} data-testid="currency">
        {zeroLabel}
      </span>
    );
  }

  const { formatted, prefix } = formatAmount(amount, variant);

  // --- aria-label text ------------------------------------------------------
  // Use the full (standard) formatted number regardless of variant so the
  // screen-reader reads a coherent value.
  const ariaLabel = `${standardFormatter.format(Math.trunc(amount))} EQ`;

  // --- Variant-specific classes ---------------------------------------------
  const variantClasses: Record<CurrencyVariant, string> = {
    standard: '',
    compact: '',
    signed: amount >= 0 ? 'text-[var(--role-success-text)]' : 'text-[var(--role-danger-text)]',
    balance: 'font-semibold text-[length:var(--text-stat)] text-[var(--gold-light)]',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap',
        variantClasses[variant],
        className
      )}
      aria-label={ariaLabel}
      data-testid="currency"
    >
      <span>
        {prefix}
        {formatted} EQ
      </span>
    </span>
  );
};

export default Currency;

/**
 * TackItemCard (extracted from TackShopPage — Equoria-f5xni)
 *
 * A single purchasable tack item rendered as a shared ItemCard. Owns the
 * tier badge, discipline/age-restriction meta chips, and the
 * Buy action button. Pure presentational: all
 * purchase behavior is delegated to the onPurchase callback.
 *
 * Design-system migration (Equoria-o5hub, world-services family): canonical
 * Button for the purchase action, Currency for the price, semantic role
 * tokens for the meta chips.
 */

import React from 'react';
import { ItemCard } from '@/components/ui/ItemCard';
import { Button } from '@/components/ui/button';
import Currency from '@/components/ui/Currency';
import { InlineError } from '@/components/ui/state';
import type { TackItem } from '@/hooks/api/useTackShop';
import { categoryIcons, tierColors } from './constants';

interface TackItemCardProps {
  item: TackItem;
  onPurchase: (_item: TackItem) => void;
  isPurchasing: boolean;
  /** Mapped copy for this item's failed purchase, shown under its Buy button (q173). */
  errorMessage?: string | null;
  /** That this item's purchase had been paid before, shown under its Buy button. */
  notice?: string | null;
}

export const TackItemCard: React.FC<TackItemCardProps> = ({
  item,
  onPurchase,
  isPurchasing,
  errorMessage = null,
  notice = null,
}) => {
  const tierStyle = tierColors[item.tier] ?? tierColors.basic;

  const media = item.image ? (
    <img src={item.image} alt={item.name} className="w-20 h-20 object-contain" />
  ) : (
    <div className="w-20 h-20 rounded-[var(--radius-md)] bg-[var(--glass-surface-subtle-bg)] flex items-center justify-center">
      <span className="text-3xl" aria-hidden="true">
        {item.icon ?? categoryIcons[item.category] ?? '🏷️'}
      </span>
    </div>
  );

  const meta = (
    <>
      <span
        className={`text-2xs font-semibold uppercase px-1.5 py-0.5 rounded-[var(--radius-sm)] ${tierStyle.bg} ${tierStyle.text}`}
      >
        {tierStyle.label}
      </span>
      {item.bonus && (
        <span className="text-2xs text-[var(--gold-light)] font-medium">{item.bonus}</span>
      )}
      {item.comingSoon && (
        <span className="text-2xs text-[var(--text-muted)] font-medium">Coming soon</span>
      )}
      {item.disciplines.map((d) => (
        <span
          key={d}
          className="text-2xs px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-[var(--glass-glow)] text-[var(--text-secondary)]"
        >
          {d}
        </span>
      ))}
      {item.ageRestriction && (
        <span className="text-2xs px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-[var(--badge-rare-bg)] text-[var(--status-rare)] font-medium">
          ≤ {item.ageRestriction} yrs
        </span>
      )}
    </>
  );

  const button = (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      pending={isPurchasing}
      // The keyboard stays here while the purchase runs and if it is refused.
      keepFocusWhilePending
      onClick={() => onPurchase(item)}
      className="w-full"
      data-testid={`buy-${item.id}`}
    >
      Buy
    </Button>
  );
  // The wrapper is there with or without an error, so a refusal does not make React
  // replace the button, which would drop the keyboard from it (Equoria-4ixyu.1).
  const action = (
    <div className="flex flex-col gap-1">
      {button}
      {errorMessage && <InlineError message={errorMessage} />}
      {notice && (
        <p role="status" className="text-sm text-[var(--text-primary)]">
          {notice}
        </p>
      )}
    </div>
  );

  return (
    <ItemCard
      data-testid={`tack-item-${item.id}`}
      media={media}
      title={item.name}
      description={item.description}
      meta={meta}
      price={<Currency amount={item.cost} />}
      action={action}
    />
  );
};

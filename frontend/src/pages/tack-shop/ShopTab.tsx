/**
 * ShopTab (extracted from TackShopPage — Equoria-f5xni)
 *
 * The "Shop" tab: loads live tack inventory, applies a discipline filter,
 * renders functional categories plus a separated Decorative & Parade
 * section, and drives the purchase mutation for the
 * inventory (no horse involved). Owns its own loading / error / success states.
 *
 * Design-system migration (Equoria-o5hub, world-services family): canonical
 * SectionLoading / ErrorState, form Select for the discipline filter,
 * semantic role tokens for banners, Button for command actions, EQ
 * terminology (no USD formatting).
 */

import React, { useState, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle, Filter } from 'lucide-react';
import { CardGrid } from '@/components/ui/CardGrid';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/form';
import { SectionLoading, ErrorState } from '@/components/ui/state';
import { userMessageFor } from '@/lib/http/userMessage';
import { tackShopKeys, useTackInventory, usePurchaseTackItem } from '@/hooks/api/useTackShop';
import type { TackItem } from '@/hooks/api/useTackShop';
import { TackItemCard } from './TackItemCard';
import { defaultCategoryNames, disciplineOptions } from './constants';
import { useIsMutatingNow } from '@/hooks/api/useMutatingNow';

export const ShopTab: React.FC = () => {
  const { data, isLoading, isError, error, refetch } = useTackInventory();
  const queryClient = useQueryClient();
  // Also true for a purchase started before the player left this page and came back.
  const buying = useIsMutatingNow(tackShopKeys.purchase());
  const [purchaseSuccess, setPurchaseSuccess] = useState<string | null>(null);
  const [disciplineFilter, setDisciplineFilter] = useState('All');

  // Filter functional items by discipline (excludes decorative category). An
  // item is listed only under the shows where it counts: the server's
  // `countsIn`, from the show scorer's own rule (Equoria-szhht).
  const filteredCategories = useMemo(() => {
    if (!data?.categories) return {};
    const result: Record<string, TackItem[]> = {};

    for (const [cat, items] of Object.entries(data.categories)) {
      if (cat === 'decorative') continue; // Rendered separately below
      const filtered =
        disciplineFilter === 'All'
          ? items
          : items.filter((item) => (item.countsIn ?? []).includes(disciplineFilter));
      if (filtered.length > 0) {
        result[cat] = filtered;
      }
    }
    return result;
  }, [data?.categories, disciplineFilter]);

  const decorativeItems = useMemo(
    () => (data?.categories?.['decorative'] ?? []) as TackItem[],
    [data?.categories]
  );

  // Whether that item's card is on the page: a filter or a failed reload can take it away, and
  // "already bought" is said on the card (useShopPurchase).
  const isCardDrawn = ({ itemId }: { itemId: string }) =>
    !isError &&
    [...Object.values(filteredCategories).flat(), ...decorativeItems].some(
      (item) => item.id === itemId
    );
  const purchaseMutation = usePurchaseTackItem(isCardDrawn);

  const handlePurchase = (item: TackItem) => {
    // Asked of the cache, not the last render: a second press can come before the redraw.
    if (queryClient.isMutating({ mutationKey: tackShopKeys.purchase() }) > 0) return;
    setPurchaseSuccess(null);
    purchaseMutation.mutate(
      { itemId: item.id },
      {
        onSuccess: (result) => {
          // Nothing was bought now; the item's card says so.
          if (result.repeated) return;
          setPurchaseSuccess(
            `Bought ${result.item.name}; it is in your inventory, ready to equip.`
          );
        },
      }
    );
  };

  // Owner ruling q173: a failed purchase shows under the Buy button that failed,
  // in mapped words (never the server's own message). No pop-up.
  const purchaseErrorFor = (item: TackItem): string | null =>
    purchaseMutation.isError && purchaseMutation.variables?.itemId === item.id
      ? `Purchase failed. ${userMessageFor(purchaseMutation.error).message}`
      : null;

  // Paid before, with the answer lost (useShopPurchase): said under that item's Buy button.
  const noticeFor = (item: TackItem): string | null =>
    purchaseMutation.data?.repeated && purchaseMutation.variables?.itemId === item.id
      ? `Your earlier purchase of ${item.name} went through, so nothing was charged this time. Press Buy again for another.`
      : null;

  const categoryNames = data?.categoryDisplayNames ?? defaultCategoryNames;

  if (isLoading) {
    return (
      <div data-testid="tack-shop-loading">
        <SectionLoading label="Loading inventory" minHeight="256px" />
      </div>
    );
  }

  if (isError) {
    return (
      <div data-testid="tack-shop-error">
        <ErrorState
          title="Unable to Load Inventory"
          message={(error as { message?: string })?.message ?? 'Failed to load tack inventory.'}
          retry={{ label: 'Try Again', onClick: () => refetch() }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-8" data-testid="tack-shop-tab">
      {/* Discipline filter */}
      <div className="flex items-center gap-3">
        <Filter className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
        <Select
          value={disciplineFilter}
          onChange={(e) => setDisciplineFilter(e.target.value)}
          aria-label="Filter by discipline"
          className="w-auto"
        >
          {disciplineOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
        {disciplineFilter !== 'All' && (
          <Button type="button" variant="link" size="sm" onClick={() => setDisciplineFilter('All')}>
            Clear filter
          </Button>
        )}
      </div>

      {/* Purchase success banner */}
      {purchaseSuccess && (
        <div className="flex items-center gap-2 p-3 rounded-[var(--radius-md)] bg-[var(--role-success-bg)] border border-[var(--role-success-border)] text-[var(--role-success-text)] text-sm">
          <CheckCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          {purchaseSuccess}
        </div>
      )}

      {/* Dynamic category sections */}
      {Object.entries(filteredCategories).map(([categoryKey, items]) => (
        <section key={categoryKey}>
          <h2 className="text-sm font-semibold text-[var(--text-muted)] uppercase tracking-widest mb-4">
            {categoryNames[categoryKey] ?? categoryKey}
          </h2>
          <CardGrid aria-label={`${categoryNames[categoryKey] ?? categoryKey} items`}>
            {items.map((item) => (
              <TackItemCard
                key={item.id}
                item={item}
                onPurchase={handlePurchase}
                isPurchasing={buying}
                errorMessage={purchaseErrorFor(item)}
                notice={noticeFor(item)}
              />
            ))}
          </CardGrid>
        </section>
      ))}

      {Object.keys(filteredCategories).length === 0 && (
        <p className="text-sm text-[var(--text-muted)] italic text-center py-8">
          No items match the selected discipline filter.
        </p>
      )}

      {/* Decorative & Parade section */}
      {decorativeItems.length > 0 && (
        <section className="mt-4" data-testid="decorative-tack-section">
          <h2 className="text-sm font-semibold text-[var(--text-muted)] uppercase tracking-widest mb-1 flex items-center gap-2">
            ✨ Decorative &amp; Parade
          </h2>
          <p className="text-xs text-[var(--text-muted)] mb-4">
            Decorations for Parades: a horse wears up to four different ones, and each adds its own
            points straight to the Parade score. They do nothing in other shows.
          </p>

          <div className="mb-6">
            <CardGrid aria-label="Decorative tack">
              {decorativeItems.map((item) => (
                <TackItemCard
                  key={item.id}
                  item={item}
                  onPurchase={handlePurchase}
                  isPurchasing={buying}
                  errorMessage={purchaseErrorFor(item)}
                  notice={noticeFor(item)}
                />
              ))}
            </CardGrid>
          </div>
        </section>
      )}
    </div>
  );
};

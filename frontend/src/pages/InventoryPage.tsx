/**
 * InventoryPage — Player Inventory (Epic 12 — Story 12-2 / Epic 16 — Story 16-1
 *                                  + feed-system redesign 2026-04-29 — A17
 *                                  + UI cohesion with HorseEquipPage 2026-05-05)
 *
 * Shows all owned items: tack (saddles, bridles, halters, pads, decorations),
 * and feed (5 tiers — pooled). Each tab holds only kinds players can own.
 *
 * Read-only equip view: no "Equip" action here. Equipping happens per-horse on
 * the horse Equip page (`/horses/:id/equip`). Tack unequip remains available.
 *
 * Card style matches HorseEquipPage exactly:
 *   - Same ItemCard layout (image, gold star prefix, title, subtitle, description, meta)
 *   - Feed: subtitle = "N units in stock", meta = stat-roll / pregnancy %, click → popup
 *   - Tack: subtitle = "N in inventory", meta = none, gold border + star if equipped
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Package, Shield, Leaf, Sparkles, Wrench, Star, Layers } from 'lucide-react';
import { useInventory, useUnequipItem } from '@/hooks/api/useInventory';
import { useFeedCatalog } from '@/hooks/api/useFeedShop';
import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { Surface } from '@/components/ui/Surface';
import { Button } from '@/components/ui/button';
import { CardGrid } from '@/components/ui/CardGrid';
import { ItemCard } from '@/components/ui/ItemCard';
import { CanonicalTabs } from '@/components/ui/game';
import { SectionLoading, ErrorState, InlineError } from '@/components/ui/state';
import { actionMessageFor, unequipItemRefused } from '@/lib/http/actionMessage';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  GameDialog,
  GameDialogContent,
  GameDialogHeader,
  GameDialogTitle,
  GameDialogDescription,
} from '@/components/ui/game/GameDialog';
import { tackImages } from '@/lib/tackImages';
import type { InventoryItem, FeedItem } from '@/lib/api-client';

type InventoryCategory = 'all' | 'saddle' | 'bridle' | 'halter' | 'pads' | 'decorations' | 'feed';

const feedImages: Record<FeedItem['id'], string> = {
  basic: '/images/feed/basicfeed.png',
  performance: '/images/feed/performancefeed.png',
  performancePlus: '/images/feed/performanceplusfeed.png',
  highPerformance: '/images/feed/highperformancefeed.png',
  elite: '/images/feed/elitefeed.png',
};

function getItemImage(item: InventoryItem): string | null {
  if (item.category === 'feed') {
    return feedImages[item.itemId as FeedItem['id']] ?? null;
  }
  return tackImages[item.itemId] ?? null;
}

const equippedStar = (
  <Star className="w-3.5 h-3.5 text-[var(--gold-primary)] fill-[var(--gold-primary)]" />
);

// ── Category config ──────────────────────────────────────────────────────────

const categoryTabs: { value: InventoryCategory; label: string; icon: React.ReactNode }[] = [
  { value: 'all', label: 'All Items', icon: <Package className="w-4 h-4" /> },
  { value: 'saddle', label: 'Saddles', icon: <Shield className="w-4 h-4" /> },
  { value: 'bridle', label: 'Bridles', icon: <Shield className="w-4 h-4" /> },
  { value: 'halter', label: 'Halters & leads', icon: <Wrench className="w-4 h-4" /> },
  { value: 'pads', label: 'Pads, wraps & blankets', icon: <Layers className="w-4 h-4" /> },
  { value: 'decorations', label: 'Decorations', icon: <Sparkles className="w-4 h-4" /> },
  { value: 'feed', label: 'Feed', icon: <Leaf className="w-4 h-4" /> },
];

// Which tab each owned item kind is listed under (besides All). Total over every
// InventoryItem category, so a new kind without a tab fails typecheck.
export const tabForKind: Record<InventoryItem['category'], Exclude<InventoryCategory, 'all'>> = {
  saddle: 'saddle',
  girth: 'saddle',
  breastplate: 'saddle',
  bridle: 'bridle',
  reins: 'bridle',
  halter: 'halter',
  leadRope: 'halter',
  saddlePad: 'pads',
  legWraps: 'pads',
  blanket: 'pads',
  decorative: 'decorations',
  feed: 'feed',
};

// ── InventoryCard adapter ────────────────────────────────────────────────────
// Mirrors HorseEquipPage's card layout exactly. No equip action — this page
// is a read-only view of owned items. Unequip remains for equipped tack.

interface InventoryCardProps {
  item: InventoryItem;
  onUnequip: (_item: InventoryItem) => void;
  isUnequipping: boolean;
  /** Authored copy for this item's refused unequip (q161; Equoria-c1sg6). */
  unequipError?: string;
  onShowInfo: (_info: { title: string; description: string }) => void;
  feedCatalogById: Partial<Record<FeedItem['id'], FeedItem>>;
}

const InventoryCard: React.FC<InventoryCardProps> = ({
  item,
  onUnequip,
  isUnequipping,
  unequipError,
  onShowInfo,
  feedCatalogById,
}) => {
  const isFeed = item.category === 'feed';
  const isEquipped = !!item.equippedToHorseId;
  const imageSrc = getItemImage(item);

  const media = imageSrc ? (
    <img src={imageSrc} alt={item.name} loading="lazy" className="w-20 h-20 object-contain" />
  ) : (
    <div className="w-20 h-20 rounded-[var(--radius-md)] bg-[var(--glass-surface-subtle-bg)] flex items-center justify-center text-[var(--text-muted)]">
      <Wrench className="w-10 h-10" />
    </div>
  );

  // Feed: "N units in stock". Tack: "N in inventory" — quantity in subtitle, no badge.
  const subtitle = isFeed
    ? `${item.quantity} ${item.quantity === 1 ? 'unit' : 'units'} in stock`
    : `${item.quantity} in inventory`;

  // Feed: stat roll / pregnancy % from catalog. Tack: no badge (quantity is in subtitle).
  const feedMeta = isFeed ? feedCatalogById[item.itemId as FeedItem['id']] : undefined;
  const meta: React.ReactNode = isFeed ? (
    feedMeta ? (
      <span className="text-2xs text-[var(--text-secondary)]">
        Stat-roll <strong className="text-[var(--text-secondary)]">{feedMeta.statRollPct}%</strong>{' '}
        · Pregnancy{' '}
        <strong className="text-[var(--text-secondary)]">+{feedMeta.pregnancyBonusPct}%</strong>
      </span>
    ) : undefined
  ) : undefined;

  // Description: feed uses catalog description; tack uses bonus field.
  const description = isFeed
    ? (feedMeta?.description ?? item.bonus ?? undefined)
    : (item.bonus ?? (item.comingSoon ? 'Coming soon' : undefined));

  // Action: unequip for equipped tack only; nothing for feed or unequipped tack.
  let action: React.ReactNode;
  if (!isFeed && isEquipped) {
    action = (
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-[var(--gold-light)] font-medium truncate">
          {item.equippedToHorseName || 'One of your horses'}
        </span>
        <Button
          type="button"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            onUnequip(item);
          }}
          pending={isUnequipping}
          aria-label={`Unequip ${item.name}`}
        >
          Unequip
        </Button>
      </div>
    );
    if (unequipError) {
      action = (
        <div className="space-y-2">
          {action}
          <InlineError message={unequipError} />
        </div>
      );
    }
  }

  const handleClick = description
    ? () => onShowInfo({ title: item.name, description: description as string })
    : undefined;

  return (
    <ItemCard
      data-testid={`inventory-item-${item.id}`}
      media={media}
      titlePrefix={isEquipped ? equippedStar : undefined}
      title={item.name}
      subtitle={subtitle}
      description={description}
      meta={meta}
      selected={isEquipped}
      onClick={handleClick}
      action={action}
    />
  );
};

// ── InventoryPage ─────────────────────────────────────────────────────────────

const InventoryPage: React.FC = () => {
  const [unequippingId, setUnequippingId] = useState<string | null>(null);
  const [activeInfo, setActiveInfo] = useState<{ title: string; description: string } | null>(null);

  const queryClient = useQueryClient();
  const grid = useRef<HTMLDivElement>(null);
  /** "Try Again" for the feed details was pressed by keyboard. */
  const retriedByKeyboard = useRef(false);
  const { items, total, isLoading, error } = useInventory();
  const unequipMutation = useUnequipItem();
  // The catalog only adds feed details (stat-roll, pregnancy, description); a
  // failure must say so with a retry, never drop them silently (Equoria-gejdf).
  const {
    data: catalog,
    isError: catalogFailed,
    isFetching: catalogFetching,
    isPaused: catalogPaused,
    refetch: refetchCatalog,
  } = useFeedCatalog();

  const catalogById = useMemo(() => {
    const map: Partial<Record<FeedItem['id'], FeedItem>> = {};
    (catalog ?? []).forEach((c) => {
      map[c.id] = c;
    });
    return map;
  }, [catalog]);

  // With no details yet, the notice and its button are gone while they are read
  // again. The keyboard goes to the button when it comes back, or to the first card
  // once the details are in (Equoria-r4j5y), unless the player has moved somewhere
  // else. Offline the read only waits, so nothing is decided until it goes on.
  useEffect(() => {
    if (catalogFetching || catalogPaused || !retriedByKeyboard.current) return;
    retriedByKeyboard.current = false;
    if (document.activeElement !== document.body) return;
    const next = catalogFailed
      ? '[data-testid="feed-details-error"] button'
      : '[role="button"][data-testid^="inventory-item-"], button[data-testid^="inventory-item-"]';
    grid.current?.querySelector<HTMLElement>(next)?.focus();
  }, [catalogFetching, catalogPaused, catalogFailed]);

  // A mouse or a finger on the page is a player who has gone elsewhere, also on
  // blank page, which leaves the focus where the missing button left it.
  useEffect(() => {
    const forget = () => {
      retriedByKeyboard.current = false;
    };
    document.addEventListener('pointerdown', forget, true);
    return () => document.removeEventListener('pointerdown', forget, true);
  }, []);

  const handleUnequip = (item: InventoryItem) => {
    setUnequippingId(item.id);
    unequipMutation.mutate(
      { inventoryItemId: item.id },
      {
        // q173: success is the card itself changing (the star and Unequip go
        // once the inventory refetches). No pop-up.
        onSuccess: () => {
          setUnequippingId(null);
        },
        // A refusal is shown on this item's card (q161; Equoria-c1sg6).
        onError: () => {
          setUnequippingId(null);
        },
      }
    );
  };

  const renderGrid = (category: InventoryCategory) => {
    if (isLoading) {
      return <SectionLoading label="Loading inventory" minHeight="200px" />;
    }
    if (error) {
      return (
        <div data-testid="inventory-error">
          <ErrorState
            title="Could not load inventory"
            message="Check your connection and try again."
            retry={{
              label: 'Try Again',
              onClick: () => queryClient.invalidateQueries({ queryKey: ['inventory'] }),
            }}
          />
        </div>
      );
    }
    const filtered =
      category === 'all' ? items : items.filter((item) => tabForKind[item.category] === category);
    if (filtered.length === 0) {
      const label = categoryTabs.find((t) => t.value === category)?.label ?? '';
      return (
        <div data-testid="empty-inventory">
          <EmptyState
            variant={category === 'all' ? 'first-use' : 'filtered'}
            icon={<Package className="h-8 w-8" aria-hidden="true" />}
            title={
              category === 'all'
                ? 'Your inventory is empty'
                : `No ${label.toLowerCase()} in inventory`
            }
            description="Visit the Tack Shop or Feed Shop to stock up."
          />
        </div>
      );
    }
    const showFeedDetailsError = catalogFailed && filtered.some((item) => item.category === 'feed');
    return (
      <>
        {showFeedDetailsError && (
          <div data-testid="feed-details-error" className="mb-4 flex flex-wrap items-center gap-3">
            <InlineError message="Feed details couldn't load right now." />
            <Button
              type="button"
              size="sm"
              pending={catalogFetching}
              keepFocusWhilePending
              onClick={(event) => {
                // A click from the keyboard counts no presses.
                retriedByKeyboard.current = event.detail === 0;
                void refetchCatalog();
              }}
            >
              Try Again
            </Button>
          </div>
        )}
        <CardGrid aria-label={`${category} inventory items`}>
          {filtered.map((item) => (
            <InventoryCard
              key={item.id}
              item={item}
              onUnequip={handleUnequip}
              isUnequipping={unequippingId === item.id && unequipMutation.isPending}
              unequipError={
                unequipMutation.isError && unequipMutation.variables?.inventoryItemId === item.id
                  ? actionMessageFor(unequipMutation.error, unequipItemRefused)
                  : undefined
              }
              onShowInfo={setActiveInfo}
              feedCatalogById={catalogById}
            />
          ))}
        </CardGrid>
      </>
    );
  };

  const tabs = categoryTabs.map((cat) => ({
    value: cat.value,
    label: cat.label,
    icon: cat.icon,
    content: renderGrid(cat.value),
  }));

  return (
    <PageContainer variant="wide" data-testid="inventory-page">
      <PageHeader
        title="Inventory"
        subtitle="Manage your tack and feed"
        icon={<Package className="w-6 h-6 text-[var(--gold-400)]" aria-hidden="true" />}
        metadata={
          <span
            className="inline-block px-3 py-1 rounded-[var(--radius-sm)] bg-[var(--glass-surface-subtle-bg)] border border-[var(--glass-border)] text-sm text-[var(--text-muted)]"
            data-testid="item-count"
          >
            {isLoading ? '...' : `${total} ${total === 1 ? 'item' : 'items'}`}
          </span>
        }
      />

      <div className="mt-6 pb-8">
        <div data-testid="inventory-grid" ref={grid}>
          <CanonicalTabs tabs={tabs} defaultValue="all" />
        </div>

        <Surface variant="panel" className="mt-10 text-sm text-[var(--text-muted)]">
          <h3 className="type-card-title text-base mb-2">About Inventory</h3>
          <ul className="space-y-1 list-disc list-inside">
            <li>
              Tack items can be equipped to one horse at a time — equip from the horse&rsquo;s Equip
              page
            </li>
            <li>
              Feed is pooled inventory; equip and change feed from each horse&rsquo;s Equip page
            </li>
            <li>Items purchased in the Tack Shop and Feed Shop appear here automatically</li>
          </ul>
        </Surface>
      </div>

      {/* Item description popup — matches HorseEquipPage */}
      <GameDialog open={activeInfo !== null} onOpenChange={(open) => !open && setActiveInfo(null)}>
        <GameDialogContent>
          <GameDialogHeader>
            <GameDialogTitle>{activeInfo?.title}</GameDialogTitle>
          </GameDialogHeader>
          <GameDialogDescription className="pt-4 text-[var(--text-secondary)] text-sm leading-relaxed">
            {activeInfo?.description}
          </GameDialogDescription>
        </GameDialogContent>
      </GameDialog>
    </PageContainer>
  );
};

export default InventoryPage;

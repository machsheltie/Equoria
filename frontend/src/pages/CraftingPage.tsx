/**
 * CraftingPage — World > Leathersmith Workshop
 *
 * Shows the player's crafting material stockpile and what the workshop can make.
 * Players can craft items that go directly into their inventory.
 *
 * Sections:
 *   - Materials: the counter that sells them, or the bare stockpile while none are on sale
 *   - What the workshop can make now, then what it can make once it has grown: each of those
 *     says how many more pieces of tack open it (Equoria-gq7kj, Q-DESK-1074 A)
 *   - Themed materials won in the theme shows, and what they can make (Equoria-hmm14.4)
 *   - Craft button per recipe: one click, the EQ cost on the button
 *
 * Design-system migration (Equoria-o5hub, world-services family): management
 * page → PageHeader (no location artwork), PageContainer wide, Surface for
 * panels/cards, semantic role tokens for status colors, Currency for
 * recipe costs, canonical SectionLoading / ErrorState / EmptyState.
 */

import React, { useEffect, useRef } from 'react';
import { Wrench, Lock, CheckCircle, Package } from 'lucide-react';
import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { Surface } from '@/components/ui/Surface';
import { Button } from '@/components/ui/button';
import Currency from '@/components/ui/Currency';
import { SectionLoading, ErrorState, InlineError } from '@/components/ui/state';
import { actionMessageFor, craftItemRefused } from '@/lib/http/actionMessage';
import EmptyState from '@/components/ui/EmptyState';
import {
  useBuyingMaterial,
  useCraftingMaterials,
  useCraftingRecipes,
  useCraftItem,
} from '@/hooks/api/useCrafting';
import { useProfile } from '@/hooks/useAuth';
import { MaterialCounter } from './crafting/MaterialCounter';
import { ThemedMaterials } from './crafting/ThemedMaterials';
import type { CraftingRecipe, CraftingMaterials } from '@/lib/api-client';
import { piecesToGoLine } from '@/lib/utils/piecesLabel';
import '@/styles/leathersmith.css';

// ── Material display ──────────────────────────────────────────────────────────
const materialMeta: Record<string, { label: string; icon: string }> = {
  leather: { label: 'Leather', icon: '🟤' },
  cloth: { label: 'Cloth', icon: '🧵' },
  dye: { label: 'Dye', icon: '🎨' },
  metal: { label: 'Metal', icon: '⚙️' },
  thread: { label: 'Thread', icon: '🪡' },
};

// ── MaterialChip ──────────────────────────────────────────────────────────────
function MaterialChip({ mat, qty }: { mat: string; qty: number }) {
  const meta = materialMeta[mat] ?? { label: mat, icon: '📦' };
  return (
    <Surface variant="subtle" className="flex items-center gap-1.5 px-3 py-2">
      <span className="text-lg" aria-hidden="true">
        {meta.icon}
      </span>
      <div>
        <p className="text-xs text-[var(--text-muted)]">{meta.label}</p>
        <p className="text-sm font-semibold text-[var(--text-primary)]">{qty}</p>
      </div>
    </Surface>
  );
}

// ── MaterialRequirement ────────────────────────────────────────────────────────
function MaterialRequirement({ mat, need, have }: { mat: string; need: number; have: number }) {
  if (need === 0) return null;
  const meta = materialMeta[mat] ?? { label: mat, icon: '📦' };
  const sufficient = have >= need;
  return (
    <span
      className={`text-xs ${sufficient ? 'text-[var(--text-secondary)]' : 'text-[var(--role-danger-text)]'}`}
    >
      {meta.icon} {need} {meta.label}
      {!sufficient && ` (have ${have})`}
    </span>
  );
}

// ── RecipeCard ────────────────────────────────────────────────────────────────
function RecipeCard({
  recipe,
  playerMaterials,
  onCraft,
  isCrafting,
  isBuying,
  isReading,
  isOtherCrafting,
  errorMessage,
  coins,
}: {
  recipe: CraftingRecipe;
  playerMaterials: CraftingMaterials;
  onCraft: (_recipeId: string) => void;
  isCrafting: boolean;
  /** A material purchase is running; crafting waits for its answer (Equoria-7apqc). */
  isBuying: boolean;
  /** The recipe list is being read again, so this recipe may be about to change. */
  isReading: boolean;
  /** A craft of another recipe is running, so the player has moved on. */
  isOtherCrafting: boolean;
  /** Authored copy for this recipe's refused craft (owner ruling 2026-10-28, q161). */
  errorMessage?: string;
  /** The player's EQ; undefined while unknown (the server still decides). */
  coins?: number;
}) {
  const coinsShort = coins !== undefined && coins < recipe.cost;
  const ready = recipe.affordable && !coinsShort;

  // A browser drops focus from the button while it is disabled for its own craft. After a
  // keyboard press (a click with no mouse count), give the place back once the page has
  // settled: to the button, or to the item's name when it cannot be made again.
  const buttonRef = useRef<HTMLButtonElement>(null);
  const nameRef = useRef<HTMLHeadingElement>(null);
  const keyboardCraft = useRef<'pressed' | 'running' | null>(null);
  useEffect(() => {
    if (isOtherCrafting) keyboardCraft.current = null;
    if (isCrafting && keyboardCraft.current) keyboardCraft.current = 'running';
    if (keyboardCraft.current !== 'running' || isCrafting || isBuying || isReading) return;
    keyboardCraft.current = null;
    const button = buttonRef.current;
    const focused = document.activeElement;
    // The player has moved somewhere else in the meantime: leave them there.
    if (focused && focused !== document.body && focused !== button) return;
    if (button && !button.disabled) button.focus();
    else nameRef.current?.focus();
  }, [isCrafting, isBuying, isReading, isOtherCrafting]);

  const materialKeys = ['leather', 'cloth', 'dye', 'metal', 'thread'];
  const hasMaterials = materialKeys.some(
    (k) => (recipe.materials[k as keyof typeof recipe.materials] ?? 0) > 0
  );

  return (
    <Surface
      variant="subtle"
      className={`p-4 transition-all ${
        ready ? 'border-[var(--role-accent-border)] bg-[var(--role-accent-bg)]' : ''
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <h3
              ref={nameRef}
              tabIndex={-1}
              className="min-w-0 break-words text-sm font-semibold text-[var(--text-primary)]"
            >
              {recipe.name}
            </h3>
            {recipe.comingSoon && (
              <span className="text-xs px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-[var(--badge-rare-bg)] text-[var(--text-muted)] whitespace-nowrap">
                Coming soon
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">{recipe.description}</p>
          {!recipe.comingSoon && recipe.bonus && (
            <p className="leathersmith-recipe__effect">{recipe.bonus}</p>
          )}
        </div>
        {recipe.locked ? (
          <Lock className="w-4 h-4 text-[var(--text-muted)] flex-shrink-0 mt-0.5" />
        ) : ready ? (
          <CheckCircle className="w-4 h-4 text-[var(--role-success-text)] flex-shrink-0 mt-0.5" />
        ) : null}
      </div>

      {/* Cost & materials */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-3 mb-3 text-xs text-[var(--text-muted)]">
        <Currency amount={recipe.cost} className="font-medium text-[var(--role-accent-text)]" />
        {hasMaterials &&
          materialKeys.map((mat) =>
            (recipe.materials[mat as keyof typeof recipe.materials] ?? 0) > 0 ? (
              <MaterialRequirement
                key={mat}
                mat={mat}
                need={recipe.materials[mat as keyof typeof recipe.materials] ?? 0}
                have={playerMaterials[mat as keyof CraftingMaterials] ?? 0}
              />
            ) : null
          )}
      </div>

      {/* How many more pieces open it */}
      {recipe.locked && <p className="leathersmith-recipe__locked">{piecesToGoLine(recipe)}</p>}

      {/* Deficit */}
      {!recipe.locked && !recipe.affordable && recipe.deficit && (
        <p className="text-xs text-[var(--role-danger-text)] mb-3">Need: {recipe.deficit}</p>
      )}
      {!recipe.locked && coinsShort && (
        <p className="text-xs text-[var(--role-danger-text)] mb-3">
          Need: {(recipe.cost - coins).toLocaleString('en-US')} more EQ
        </p>
      )}

      {/* Craft button: one click, the fee on the button */}
      {!recipe.locked && (
        <Button
          ref={buttonRef}
          size="sm"
          className="w-full"
          onClick={(event) => {
            keyboardCraft.current = event.detail === 0 ? 'pressed' : null;
            onCraft(recipe.id);
          }}
          disabled={!ready || isCrafting || isBuying}
          pending={isCrafting}
        >
          Craft for {recipe.cost.toLocaleString('en-US')} EQ
        </Button>
      )}
      {errorMessage && <InlineError className="mt-2" message={errorMessage} />}
    </Surface>
  );
}

const CraftingPage: React.FC = () => {
  const {
    data: materialsData,
    isLoading: matLoading,
    error: matError,
    refetch: refetchMaterials,
  } = useCraftingMaterials();
  const {
    data: recipesData,
    isLoading: recLoading,
    error: recError,
    isFetching: recFetching,
    refetch: refetchRecipes,
  } = useCraftingRecipes();
  const craftMutation = useCraftItem();
  const buyingMaterial = useBuyingMaterial();
  const { data: profileData } = useProfile();
  const coins = profileData?.user?.money;

  const isLoading = matLoading || recLoading;
  const hasError = matError || recError;

  const materials = materialsData?.materials ?? {
    leather: 0,
    cloth: 0,
    dye: 0,
    metal: 0,
    thread: 0,
  };
  const forSale = materialsData?.forSale ?? [];
  const recipes = recipesData?.recipes ?? [];
  const recipeLists = [
    { id: 'bench-now', title: 'What you can make', shown: recipes.filter((r) => !r.locked) },
    { id: 'bench-later', title: 'As your workshop grows', shown: recipes.filter((r) => r.locked) },
  ].filter(({ shown }) => shown.length > 0);

  return (
    <PageContainer variant="wide" padded={false} className="pb-12" data-testid="crafting-page">
      <PageHeader
        title="Leathersmith Workshop"
        subtitle="Craft custom tack from raw materials."
        icon={<Wrench className="w-6 h-6 text-[var(--gold-400)]" aria-hidden="true" />}
      />

      <div className="mt-6 space-y-8">
        {isLoading && <SectionLoading label="Loading crafting data" minHeight="200px" />}

        {hasError && !isLoading && (
          <ErrorState
            title="Crafting Data Unavailable"
            message="Failed to load crafting data. Please try again."
            retry={{
              label: 'Try Again',
              onClick: () => {
                refetchMaterials();
                refetchRecipes();
              },
            }}
          />
        )}

        {!isLoading && !hasError && (
          <>
            {/* Materials */}
            {forSale.length > 0 ? (
              <MaterialCounter materials={materials} forSale={forSale} recipes={recipes} />
            ) : (
              <section>
                <h2 className="text-sm font-semibold text-[var(--text-secondary)] uppercase tracking-wide mb-3 flex items-center gap-2">
                  <Package className="w-4 h-4" aria-hidden="true" />
                  Material Stockpile
                </h2>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
                  {Object.entries(materialMeta).map(([mat]) => (
                    <MaterialChip
                      key={mat}
                      mat={mat}
                      qty={materials[mat as keyof typeof materials] ?? 0}
                    />
                  ))}
                </div>
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  This is the supply that came with your stable. The leathersmith has no other store
                  to draw from, so spend it where it counts.
                </p>
              </section>
            )}

            {recipeLists.length === 0 ? (
              <EmptyState
                variant="unavailable"
                icon={<Wrench className="w-8 h-8" aria-hidden="true" />}
                title="No Recipes Available"
                description="The leathersmith has no recipes to offer yet. Check back later."
              />
            ) : (
              recipeLists.map(({ id, title, shown }) => (
                <section key={id} aria-labelledby={id}>
                  <h2 id={id} className="leathersmith-bench__title">
                    {title}
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {shown.map((recipe) => (
                      <RecipeCard
                        key={recipe.id}
                        recipe={recipe}
                        playerMaterials={materials}
                        onCraft={(recipeId) => craftMutation.mutate(recipeId)}
                        coins={coins}
                        isBuying={buyingMaterial}
                        isReading={recFetching}
                        isOtherCrafting={
                          craftMutation.isPending && craftMutation.variables !== recipe.id
                        }
                        isCrafting={
                          craftMutation.isPending && craftMutation.variables === recipe.id
                        }
                        errorMessage={
                          craftMutation.isError && craftMutation.variables === recipe.id
                            ? actionMessageFor(craftMutation.error, craftItemRefused)
                            : undefined
                        }
                      />
                    ))}
                  </div>
                </section>
              ))
            )}

            <ThemedMaterials coins={coins} />
          </>
        )}
      </div>
    </PageContainer>
  );
};

export default CraftingPage;

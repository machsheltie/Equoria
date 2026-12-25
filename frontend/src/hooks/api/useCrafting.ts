/**
 * useCrafting hooks
 * React Query hooks for the Leathersmith Workshop crafting system.
 *
 * Provides:
 *   useCraftingMaterials  — player's material stockpile + workshop tier
 *   useCraftingRecipes    — all recipes with locked/unlocked status
 *   useCraftItem          — mutation to craft an item
 *   useCraftThemedItem    — mutation to craft an item from a themed material
 *   useBuyMaterial        — mutation to buy materials from the Leathersmith
 *   useCraftingBusy       — whether a purchase or a craft is still running
 *   useBuyingMaterial     — whether a purchase is still running
 */

import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { craftingApi } from '@/lib/api-client';
import type { CraftingStock, MaterialPurchase, MaterialPurchaseResult } from '@/lib/api-client';
import type { ApiError } from '@/lib/http/types';
import { purchaseKeyFor, settlePurchaseKey } from '@/lib/utils/materialPurchaseKey';

/** `all` also covers both mutations: a purchase and a craft each change the materials. */
export const craftingKeys = {
  all: ['crafting'] as const,
  materials: () => [...craftingKeys.all, 'materials'] as const,
  recipes: () => [...craftingKeys.all, 'recipes'] as const,
  buy: () => [...craftingKeys.all, 'buy'] as const,
  craft: () => [...craftingKeys.all, 'craft'] as const,
};

/**
 * Reads the materials again and waits for the answer, also while the device is offline.
 * The first line drops a read that began earlier; the second joins the new one, or starts
 * it when the player has left the page. A failed read is not thrown: the query keeps the
 * old counts and its error, and the page shows that error and sells nothing.
 */
function readMaterialsAgain(queryClient: QueryClient): Promise<void> {
  void queryClient.invalidateQueries({ queryKey: craftingKeys.materials() });
  return queryClient.prefetchQuery({
    queryKey: craftingKeys.materials(),
    queryFn: () => craftingApi.getMaterials(),
  });
}

/**
 * Awaited by both mutations, after success and failure, so neither has settled before the
 * counts are known again.
 */
async function settleMaterials(queryClient: QueryClient): Promise<void> {
  void queryClient.invalidateQueries({ queryKey: craftingKeys.recipes() });
  void queryClient.invalidateQueries({ queryKey: ['profile'] });
  await readMaterialsAgain(queryClient);
}

function showMoney(queryClient: QueryClient, money: number): void {
  queryClient.setQueryData(['profile'], (old: { user: Record<string, unknown> } | undefined) =>
    old?.user ? { ...old, user: { ...old.user, money } } : old
  );
}

/**
 * Fetch the player's crafting material stockpile and workshop tier.
 */
export function useCraftingMaterials() {
  return useQuery({
    queryKey: craftingKeys.materials(),
    queryFn: () => craftingApi.getMaterials(),
    staleTime: 60 * 1000, // 1 minute
  });
}

/**
 * Fetch all crafting recipes with locked/unlocked/affordable status, and what the player's
 * themed materials can make: those follow the materials, so both are read again as often.
 */
export function useCraftingRecipes() {
  return useQuery({
    queryKey: craftingKeys.recipes(),
    queryFn: () => craftingApi.getRecipes(),
    staleTime: 60 * 1000, // 1 minute
  });
}

/**
 * Mutation to craft an item from a recipe.
 * Settled once the materials have been read again. The workshop's material
 * counts and the EQ balance changing are the feedback (owner ruling q173: no
 * pop-up); a refusal shows on the recipe card (CraftingPage).
 */
export function useCraftItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: craftingKeys.craft(),
    mutationFn: (recipeId: string) => craftingApi.craftItem(recipeId),
    onSuccess: (data) => {
      showMoney(queryClient, data.newBalance);
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onSettled: () => settleMaterials(queryClient),
  });
}

interface ThemedCraft {
  recipeId: string;
  material: string;
  /** How many pieces it takes. */
  pieces: number;
  /** The count the player was shown. */
  have: number;
}

/** No answer, or none about the craft: it may have been saved all the same. */
const answerWasLost = ({ statusCode, code }: ApiError) =>
  !code && (!statusCode || statusCode === 408 || statusCode >= 500);

/**
 * Craft an item from a themed material; answers with the pieces `left`. The pieces cannot be
 * bought, so a craft that was saved but whose answer was lost must not look like a failed one
 * and be made twice: the counts are read again, and when exactly its pieces are gone, it was made.
 */
export function useCraftThemedItem() {
  const queryClient = useQueryClient();

  return useMutation<{ left: number; newBalance?: number }, ApiError, ThemedCraft>({
    mutationKey: craftingKeys.craft(),
    mutationFn: async ({ recipeId, material, pieces, have }) => {
      try {
        const made = await craftingApi.craftThemedItem(recipeId, have);
        return { left: made.remainingPieces.quantity, newBalance: made.newBalance };
      } catch (error) {
        if (!answerWasLost(error as ApiError)) throw error;
        const readBefore = queryClient.getQueryState(craftingKeys.materials())?.dataUpdatedAt;
        await readMaterialsAgain(queryClient);
        const read = queryClient.getQueryState<CraftingStock>(craftingKeys.materials());
        const now = read?.data?.themed?.find((held) => held.material === material)?.quantity ?? 0;
        const isRead = read?.status === 'success' && read.dataUpdatedAt !== readBefore;
        if (!isRead || now !== have - pieces) throw error;
        return { left: now };
      }
    },
    onSuccess: ({ newBalance }) => {
      if (newBalance !== undefined) showMoney(queryClient, newBalance);
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onSettled: () => settleMaterials(queryClient),
  });
}

/**
 * Whether a purchase or a craft is still running, wherever it was started: either
 * outlives the page, and the next purchase must send the count it leaves behind.
 */
export function useCraftingBusy(): boolean {
  return useIsMutating({ mutationKey: craftingKeys.all }) > 0;
}

/**
 * Whether a purchase is still running. Crafting waits for it: a craft that used the same
 * material meanwhile would leave a count that cannot tell whether a lost answer bought it.
 */
export function useBuyingMaterial(): boolean {
  return useIsMutating({ mutationKey: craftingKeys.buy() }) > 0;
}

/**
 * Buy materials. The server refuses, uncharged, a purchase whose `have` is no longer the
 * count. Each press carries a key, kept until it is known to be bought.
 *
 * An answer can be lost after the purchase was saved. The materials are then read again:
 * when exactly what was asked for has arrived, it was bought, and the player is not told
 * to try again. When something else arrived, a craft in another tab may have used what was
 * bought. It then shows as failed, and pressing Buy again is safe: it sends the same key, and
 * the server answers a press it has already charged as bought (Equoria-7apqc).
 */
export function useBuyMaterial() {
  const queryClient = useQueryClient();

  return useMutation<
    Omit<MaterialPurchaseResult, 'remainingMoney'> & { remainingMoney?: number },
    ApiError,
    MaterialPurchase
  >({
    mutationKey: craftingKeys.buy(),
    mutationFn: async (purchase) => {
      const requestKey = purchaseKeyFor(purchase.material, purchase.quantity);
      try {
        return await craftingApi.buyMaterial(purchase, requestKey);
      } catch (error) {
        const { material, quantity, have } = purchase;
        // A code is the shop's own refusal: it did answer.
        if ((error as ApiError).code) throw error;
        await readMaterialsAgain(queryClient);
        const now = queryClient.getQueryData<CraftingStock>(craftingKeys.materials());
        if (now?.materials[material] !== have + quantity) throw error;
        return { material, have: have + quantity };
      }
    },
    onSuccess: ({ remainingMoney }, { material, quantity }) => {
      settlePurchaseKey(material, quantity);
      if (remainingMoney !== undefined) showMoney(queryClient, remainingMoney);
    },
    onSettled: () => settleMaterials(queryClient),
  });
}

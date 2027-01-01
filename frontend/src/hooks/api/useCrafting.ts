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

import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { craftingApi } from '@/lib/api-client';
import type {
  CraftingStock,
  CraftResult,
  MaterialPurchase,
  MaterialPurchaseResult,
  ThemedCraftResult,
} from '@/lib/api-client';
import type { ApiError } from '@/lib/http/types';
import { playerOnPage } from '@/lib/keptPage';
import {
  isPurchaseKeyFromBefore,
  purchaseKeyFor,
  settlePurchaseKey,
} from '@/lib/utils/materialPurchaseKey';
import { isPressKeyFromBefore, pressKeyFor, settlePressKey } from '@/lib/utils/pressKey';
import { useIsMutatingNow } from '@/hooks/api/useMutatingNow';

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

/** No answer of the shop itself. */
const isWithoutAnswer = ({ statusCode }: ApiError) =>
  !statusCode || [408, 502, 504].includes(statusCode);

/**
 * The shop's answer never came, so the press may have been done all the same. Not one that
 * never reached the shop (`notDone`): that simply failed (Equoria-decsn).
 */
const answerWasLost = (error: ApiError) => isWithoutAnswer(error) && !error.notDone;

/** The key of one button (pressKey.ts), for the player who pressed it. */
interface PressKey {
  isFromBefore: (_player: string | null) => boolean;
  take: (_player: string | null) => string;
  settle: (_player: string | null, _sentKey: string) => void;
}

const craftKey = (recipeId: string): PressKey => {
  const press = `craft:${recipeId}`;
  return {
    isFromBefore: (player) => isPressKeyFromBefore(press, player),
    take: (player) => pressKeyFor(press, player),
    settle: (player, sentKey) => settlePressKey(press, player, sentKey),
  };
};

interface Press<Answer> {
  key: PressKey;
  send: (_requestKey: string) => Promise<Answer>;
  /** Whether the answer is of a press that the counts on the page already showed. */
  wasInView: (_answer: Answer) => boolean;
  /** What to do when no answer came; without it the press fails. */
  whenLost?: (_sendAgain: () => Promise<Answer>, _error: ApiError) => Promise<Answer>;
}

/**
 * Send one press with its key, and settle the key once the shop says it is done.
 *
 * A key kept from before the page was loaded may name a press that was done back then. When
 * the page already showed what that one did, the player has now pressed for another: it is
 * sent once more, with a key of its own (Equoria-lfmj1). Only after an answer that came at
 * once: after a lost one, the press that was done can also be this one, and a retry within
 * one page load is never charged twice.
 */
async function sendPress<Answer>({ key, send, wasInView, whenLost }: Press<Answer>) {
  const player = playerOnPage();
  const isFromBefore = key.isFromBefore(player);
  const sendOnce = async () => {
    const requestKey = key.take(player);
    let wasLost = false;
    const answer = await send(requestKey).catch((error: ApiError) => {
      if (!whenLost || !answerWasLost(error)) throw error;
      wasLost = true;
      return whenLost(() => send(requestKey), error);
    });
    key.settle(player, requestKey);
    return { answer, wasLost };
  };
  const { answer, wasLost } = await sendOnce();
  if (!isFromBefore || wasLost || !wasInView(answer)) return answer;
  return (await sendOnce()).answer;
}

/**
 * Mutation to craft an item from a recipe.
 * Settled once the materials have been read again. The workshop's material
 * counts and the EQ balance changing are the feedback (owner ruling q173: no
 * pop-up); a refusal shows on the recipe card (CraftingPage).
 *
 * Each press carries a key, kept until the workshop says it is made. A craft whose answer
 * was lost shows as failed, and pressing again is safe: the server answers a press that has
 * already made its item as made, uncharged (Equoria-hmm14.4).
 *
 * That answer carries no item. The counts alone would not do here: a craft sends no `have`,
 * so one made while another tab bought materials can leave the very counts shown.
 */
export function useCraftItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: craftingKeys.craft(),
    mutationFn: (recipeId: string) => {
      const shown = queryClient.getQueryData<CraftingStock>(craftingKeys.materials())?.materials;
      return sendPress<CraftResult>({
        key: craftKey(recipeId),
        send: (requestKey) => craftingApi.craftItem(recipeId, requestKey),
        wasInView: ({ item, remainingMaterials: left }) =>
          !item &&
          !!shown &&
          (Object.keys(shown) as (keyof typeof shown)[]).every(
            (material) => left?.[material] === shown[material]
          ),
      });
    },
    onSuccess: (data) => {
      showMoney(queryClient, data.newBalance);
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onSettled: () => settleMaterials(queryClient),
  });
}

interface ThemedCraft {
  recipeId: string;
  /** The count the player was shown. */
  have: number;
}

/**
 * Craft an item from a themed material. Each press carries a key, as an ordinary craft does.
 *
 * The pieces cannot be bought, so a craft that was made must not look like a failed one. When
 * the answer is lost the same request is sent once more, and the server says what became of
 * the press: made, once, or refused. The counts cannot tell, since a show or another tab
 * changes them too. An ordinary craft is not sent again by itself: it carries no `have`, so
 * an older server, which knows no keys, would make a second item.
 */
export function useCraftThemedItem() {
  const queryClient = useQueryClient();

  return useMutation<ThemedCraftResult, ApiError, ThemedCraft>({
    mutationKey: craftingKeys.craft(),
    mutationFn: ({ recipeId, have }) =>
      sendPress({
        key: craftKey(recipeId),
        send: (requestKey) => craftingApi.craftThemedItem(recipeId, have, requestKey),
        wasInView: ({ remainingPieces }) => remainingPieces?.quantity === have,
        whenLost: (sendAgain) => sendAgain(),
      }),
    onSuccess: ({ newBalance }) => {
      showMoney(queryClient, newBalance);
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
  return useIsMutatingNow(craftingKeys.all);
}

/**
 * Whether a purchase is still running. Crafting waits for it: a craft that used the same
 * material meanwhile would leave a count that cannot tell whether a lost answer bought it.
 */
export function useBuyingMaterial(): boolean {
  return useIsMutatingNow(craftingKeys.buy());
}

/** Without the EQ left when only the count could tell that it was bought. */
type Bought = Omit<MaterialPurchaseResult, 'remainingMoney'> & { remainingMoney?: number };

/**
 * Buy materials. The server refuses, uncharged, a purchase whose `have` is no longer the
 * count. Each press carries a key, kept until it is known to be bought.
 *
 * An answer can be lost after the purchase was saved. The materials are then read again.
 * When exactly what was asked for has arrived, the same press is sent once more and the shop
 * says whether it was this one or another tab's (Equoria-lfmj1); only when that answer is
 * lost too, or never could be asked for, does the count decide. When something else
 * arrived, a craft in another tab may have used what was bought. It then shows as failed,
 * and pressing Buy again is safe: it sends the same key, and the server answers a press it
 * has already charged as bought (Equoria-7apqc). A shop that says it failed is believed.
 */
export function useBuyMaterial() {
  const queryClient = useQueryClient();

  return useMutation<Bought, ApiError, MaterialPurchase>({
    mutationKey: craftingKeys.buy(),
    mutationFn: (purchase) => {
      const { material, quantity, have } = purchase;
      return sendPress<Bought>({
        key: {
          isFromBefore: (player) => isPurchaseKeyFromBefore(material, quantity, player),
          take: (player) => purchaseKeyFor(material, quantity, player),
          settle: (player, sentKey) => settlePurchaseKey(material, quantity, player, sentKey),
        },
        send: (requestKey) => craftingApi.buyMaterial(purchase, requestKey),
        wasInView: (bought) => bought.have === have,
        whenLost: async (sendAgain, error) => {
          await readMaterialsAgain(queryClient);
          const now = queryClient.getQueryData<CraftingStock>(craftingKeys.materials());
          if (now?.materials[material] !== have + quantity) throw error;
          return sendAgain().catch((again: ApiError) => {
            // The first one did go out, so the count still tells, also if this one did not.
            if (!isWithoutAnswer(again)) throw again;
            return { material, have: have + quantity };
          });
        },
      });
    },
    onSuccess: ({ remainingMoney }) => {
      if (remainingMoney !== undefined) showMoney(queryClient, remainingMoney);
    },
    onSettled: () => settleMaterials(queryClient),
  });
}

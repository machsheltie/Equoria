/**
 * ThemedMaterials (Equoria-hmm14.4; owner ruling Q-DESK-981 A): the pieces a player won in
 * the theme shows, and what the leathersmith makes of each. An item is made of one themed
 * material only, costs the same EQ as the ordinary one and scores the same.
 *
 * Just a shop (2026-10-26): one click makes it, the fee is on the button, and the visible
 * change is the count. A craft carries the count shown here; the server refuses one where it
 * no longer matches, and the counts are then read again. Nothing here can be pressed while
 * any craft or purchase runs, since each needs the count the last one leaves.
 */

import React, { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/state';
import {
  craftingKeys,
  useCraftingBusy,
  useCraftingMaterials,
  useCraftingRecipes,
  useCraftThemedItem,
} from '@/hooks/api/useCrafting';
import { useReturnFocus } from '@/hooks/useReturnFocus';
import {
  actionMessageFor,
  craftItemRefused,
  craftThemedItemRefusalCodes,
} from '@/lib/http/actionMessage';
import type { ThemedRecipe } from '@/lib/api-client';
import { piecesLabel, piecesToGoLine } from '@/lib/utils/piecesLabel';
import '@/styles/leathersmith.css';

interface ThemedMaterialsProps {
  /** The player's EQ; undefined while unknown (the server still decides). */
  coins?: number;
}

export const ThemedMaterials: React.FC<ThemedMaterialsProps> = ({ coins }) => {
  const queryClient = useQueryClient();
  const craft = useCraftThemedItem();
  const busy = useCraftingBusy();
  // Read here, not passed down: the render that ends `busy` must already have the new counts.
  const { data: stock } = useCraftingMaterials();
  const { data: workshop } = useCraftingRecipes();
  const held = stock?.themed ?? [];
  const recipes = workshop?.themedRecipes ?? [];
  const heading = useRef<HTMLHeadingElement>(null);
  const focus = useReturnFocus(busy, heading);
  // For screen readers: the count a craft leaves.
  const [said, setSaid] = useState('');

  const make = (recipe: ThemedRecipe, have: number, button: HTMLButtonElement) => {
    // Asked of the cache, not the last render: a second press can come before the redraw.
    if (queryClient.isMutating({ mutationKey: craftingKeys.all }) > 0) return;
    focus.pressed(button);
    setSaid('');
    craft.mutate(
      { recipeId: recipe.id, have },
      {
        onSuccess: ({ remainingPieces: { quantity: left } }) =>
          setSaid(
            `${recipe.name} made. You have ${
              left > 0 ? `${piecesLabel(left)} of` : 'no'
            } ${recipe.materialName} left.`
          ),
        onSettled: focus.settled,
      }
    );
  };

  const refusal = craft.isError
    ? actionMessageFor(craft.error, craftItemRefused, craftThemedItemRefusalCodes)
    : null;
  const refusedId = craft.variables?.recipeId;
  // The item refused is off the page once its material is used up; its reason is not.
  const refusedIsShown = recipes.some(
    ({ id, material }) => id === refusedId && held.some((pieces) => pieces.material === material)
  );

  // An older server does not send them.
  if (!stock?.themed) return null;

  return (
    <section className="themed-materials" aria-labelledby="themed-materials-title">
      <h2
        id="themed-materials-title"
        ref={heading}
        tabIndex={-1}
        className="themed-materials__title"
      >
        Themed tack
      </h2>
      <p role="status" className="themed-materials__said">
        {said}
      </p>
      {refusal && !refusedIsShown && <InlineError message={refusal} />}

      {held.length === 0 ? (
        <p className="themed-materials__intro">
          Each month’s theme shows give a material of their own. Place in the top three to bring
          some home.
        </p>
      ) : (
        <p className="themed-materials__intro">
          Made from the special materials you brought home: one material alone for each item, with
          nothing taken from your ordinary supply.
        </p>
      )}

      {held.map(({ material, name, quantity }) => (
        <div
          key={material}
          role="group"
          aria-labelledby={`themed-${material}`}
          className="themed-material"
        >
          <div>
            <h3 id={`themed-${material}`} className="themed-material__name">
              {name}, <span className="themed-material__count">{piecesLabel(quantity)}</span>
            </h3>
            {material === 'laurelGold' && (
              <p className="themed-material__origin">
                From a horse whose Prestige reached a new rank.
              </p>
            )}
          </div>
          <ul className="themed-material__items">
            {recipes
              .filter((recipe) => recipe.material === material)
              .map((recipe) => {
                const eqShort = Math.max(0, recipe.cost - (coins ?? recipe.cost));
                const offer = `Craft for ${recipe.cost.toLocaleString('en-US')} EQ`;
                const isLast = refusedId === recipe.id;
                return (
                  <li key={recipe.id} className="themed-item" aria-label={recipe.name}>
                    <div className="themed-item__words">
                      <h4 className="themed-item__name">{recipe.name}</h4>
                      <p className="themed-item__line">{recipe.description}</p>
                      {recipe.comingSoon ? (
                        <p className="themed-item__line">Coming soon to the shows: no score yet.</p>
                      ) : (
                        recipe.bonus && <p className="themed-item__line">{recipe.bonus}</p>
                      )}
                    </div>
                    <div className="themed-item__make">
                      <p className="themed-item__takes">
                        Takes {piecesLabel(recipe.pieces)}.
                        {!recipe.locked && ` You have ${quantity.toLocaleString('en-US')}.`}
                      </p>
                      {recipe.locked ? (
                        <p className="themed-item__locked">{piecesToGoLine(recipe)}</p>
                      ) : (
                        <>
                          {eqShort > 0 && (
                            <p className="themed-item__short">
                              Need: {eqShort.toLocaleString('en-US')} more EQ
                            </p>
                          )}
                          <Button
                            type="button"
                            variant="secondary"
                            className="themed-item__craft"
                            aria-label={`${recipe.name}: ${offer}`}
                            disabled={busy || quantity < recipe.pieces || eqShort > 0}
                            pending={isLast && craft.isPending}
                            onClick={(event) => make(recipe, quantity, event.currentTarget)}
                          >
                            {offer}
                          </Button>
                        </>
                      )}
                    </div>
                    {isLast && refusal && (
                      <InlineError className="themed-item__refusal" message={refusal} />
                    )}
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </section>
  );
};

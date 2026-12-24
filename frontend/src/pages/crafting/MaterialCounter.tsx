/**
 * MaterialCounter (Equoria-8kwrq.2): the Leathersmith sells ordinary materials for EQ
 * (owner rulings Q-DESK-994 A, Q-DESK-1059 A). Just a shop (2026-10-26): one click buys,
 * the fee is on the button, and the visible change is the count. No receipt.
 *
 * A purchase carries the count and the price of one shown here, and the server refuses one
 * where either no longer matches, uncharged; the materials and prices are then read again,
 * so the button shows what is true. Nothing is sold while a purchase or a craft is running,
 * and both run until the materials have been read again (useCrafting.ts). The pressed button
 * is disabled meanwhile, which drops keyboard focus, so focus is put back afterward.
 */

import React, { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/state';
import { craftingKeys, useBuyMaterial, useCraftingBusy } from '@/hooks/api/useCrafting';
import { actionMessageFor, buyMaterialRefusalCodes } from '@/lib/http/actionMessage';
import type { CraftingMaterials, CraftingRecipe, MaterialForSale } from '@/lib/api-client';
import '@/styles/leathersmith.css';

/** The most of one material the server sells at once. */
const maxQuantity = 99;

/**
 * What the quantity field keeps of what was typed into it. A decimal mark stays until the
 * field is left: dropping it at once would turn 2.5 into 25.
 */
function quantityTyped(value: string): string {
  const kept = value.replace(/[^\d.,]/g, '');
  const whole = Number.parseInt(kept, 10);
  if (whole > maxQuantity) return String(maxQuantity);
  return /^\d+$/.test(kept) ? String(whole) : kept;
}

const shelf: { material: keyof CraftingMaterials; label: string; line: string }[] = [
  { material: 'leather', label: 'Leather', line: 'Bridle leather, oiled and ready to cut.' },
  {
    material: 'cloth',
    label: 'Cloth',
    line: 'Heavy woven cloth, warm enough for a winter stall.',
  },
  { material: 'dye', label: 'Dye', line: 'Deep colors, mixed in small pots.' },
  { material: 'metal', label: 'Metal', line: 'Buckles, rings and bits of bright fitting.' },
  { material: 'thread', label: 'Thread', line: 'Waxed thread that holds for years.' },
];

interface MaterialCounterProps {
  materials: CraftingMaterials;
  forSale: MaterialForSale[];
  recipes: CraftingRecipe[];
}

export const MaterialCounter: React.FC<MaterialCounterProps> = ({
  materials,
  forSale,
  recipes,
}) => {
  const queryClient = useQueryClient();
  const purchase = useBuyMaterial();
  const busy = useCraftingBusy();
  // As typed: a field may be empty, or hold "2." for a moment.
  const [typed, setTyped] = useState<Partial<Record<keyof CraftingMaterials, string>>>({});
  // For screen readers: the fee after plus or minus, and the count after a purchase.
  const [said, setSaid] = useState('');

  const pressed = useRef<HTMLButtonElement | null>(null);
  const focusOwed = useRef(false);
  useEffect(() => {
    if (!focusOwed.current || busy) return;
    focusOwed.current = false;
    const active = document.activeElement;
    // Never take focus from something the player has moved to since.
    if (active && active !== document.body) return;
    pressed.current?.focus({ preventScroll: true });
  }, [busy]);

  const choose = (material: keyof CraftingMaterials, quantity: string) => {
    setTyped((prev) => ({ ...prev, [material]: quantity }));
    // An old refusal says nothing about a new quantity.
    if (purchase.isError && purchase.variables.material === material) purchase.reset();
  };

  const buy = (
    { material, label }: (typeof shelf)[number],
    quantity: number,
    price: number,
    button: HTMLButtonElement
  ) => {
    // Asked of the cache, not the last render: a second press can come before the redraw.
    if (queryClient.isMutating({ mutationKey: craftingKeys.all }) > 0) return;
    pressed.current = button;
    focusOwed.current = true;
    setSaid('');
    purchase.mutate(
      { material, quantity, have: materials[material], price },
      {
        onSuccess: ({ have }) =>
          setSaid(`You now have ${have.toLocaleString('en-US')} ${label.toLowerCase()}.`),
      }
    );
  };

  return (
    <section className="leathersmith-counter" aria-labelledby="leathersmith-counter-title">
      <h2 id="leathersmith-counter-title" className="leathersmith-counter__title">
        Materials
      </h2>
      <p className="leathersmith-counter__intro">
        You began with the supply that came with your stable. The leathersmith sells more by the
        piece.
      </p>
      <p role="status" className="sr-only">
        {said}
      </p>

      <ul className="leathersmith-counter__shelf">
        {shelf.map((goods) => {
          const { material, label, line } = goods;
          const price = forSale.find((entry) => entry.material === material)?.price;
          const name = label.toLowerCase();
          const text = typed[material] ?? '1';
          // The whole number at the front: none yet is 0, and "2.5" offers 2.
          const quantity = Number.parseInt(text, 10) || 0;
          const isLast = purchase.variables?.material === material;
          const useless = !recipes.some(
            (recipe) => !recipe.locked && recipe.materials[material] > 0
          );
          const fee = (count: number) => ((price ?? 0) * count).toLocaleString('en-US');
          const offer = quantity
            ? `Buy ${quantity} for ${fee(quantity)} EQ`
            : `Buy for ${fee(1)} EQ each`;
          const stepTo = (count: number) => {
            choose(material, String(count));
            setSaid(`${count} ${name} for ${fee(count)} EQ.`);
          };
          return (
            <li key={material} className="leathersmith-material" aria-label={label}>
              <div className="leathersmith-material__goods">
                <h3 className="leathersmith-material__name">{label}</h3>
                <p className="leathersmith-material__line">{line}</p>
                {useless && (
                  <p className="leathersmith-material__line">
                    Nothing your workshop makes yet needs {name}.
                  </p>
                )}
              </div>
              <p className="leathersmith-material__have">
                You have {materials[material].toLocaleString('en-US')}
              </p>
              {price !== undefined && (
                <div className="leathersmith-material__sale">
                  <div className="leathersmith-quantity">
                    <button
                      type="button"
                      className="leathersmith-quantity__step"
                      aria-label={`One less ${name}`}
                      // Not `disabled`: that would drop keyboard focus at the last step.
                      aria-disabled={quantity <= 1}
                      onClick={() => stepTo(Math.max(1, quantity - 1))}
                    >
                      −
                    </button>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      className="leathersmith-quantity__field"
                      aria-label={`How much ${name}`}
                      value={text}
                      // What is typed next replaces what was there, so the 1 is not kept.
                      onFocus={(event) => event.currentTarget.select()}
                      // Letting go of the click that gave focus would drop that selection.
                      onMouseUp={(event) => event.preventDefault()}
                      onChange={(event) => {
                        setSaid('');
                        choose(material, quantityTyped(event.target.value));
                      }}
                      onBlur={() => {
                        const whole = String(Math.max(1, quantity));
                        if (text !== whole) choose(material, whole);
                      }}
                    />
                    <button
                      type="button"
                      className="leathersmith-quantity__step"
                      aria-label={`One more ${name}`}
                      aria-disabled={quantity >= maxQuantity}
                      onClick={() => stepTo(Math.min(maxQuantity, quantity + 1))}
                    >
                      +
                    </button>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    className="leathersmith-material__buy"
                    aria-label={`${label}: ${offer}`}
                    disabled={busy || quantity < 1}
                    pending={isLast && purchase.isPending}
                    onClick={(event) => buy(goods, quantity, price, event.currentTarget)}
                  >
                    {offer}
                  </Button>
                </div>
              )}
              {isLast && purchase.isError && (
                <InlineError
                  className="leathersmith-material__refusal"
                  message={actionMessageFor(purchase.error, {}, buyMaterialRefusalCodes)}
                />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

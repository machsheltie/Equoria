/**
 * ParadeEntryDialog (Equoria-6y89o)
 *
 * Bringing a horse to one Parade. Every horse entry offers (only those of the
 * Active barn while there is one, BF-03, Equoria-j9oj3) is listed with
 * the server's verdict from GET /competition/show/:showId/entry-options, which
 * judges each horse by the entry transaction's own rules, so a horse shown
 * ready is never refused for a reason the screen hid. A horse that cannot go
 * says why in the server's words.
 *
 * Owner rulings this follows:
 *  - A Parade horse needs its rider and keeps its groom (Q-DESK-549, P-27c, P-6).
 *  - Up to four different decorations; Glitter Spray covers one horse for seven
 *    Eastern days and takes one of the four places (P-12a, P-14b, Q-DESK-486/523).
 *    Decorations are put on and taken off with the inventory's own equip routes;
 *    the judges read them on parade night, not at entry (design round 2).
 *  - The fee is on the Enter button; one click enters, no confirm page
 *    (owner 2026-10-26). POST /competition/enter charges once and enters once.
 *  - Players see the weights in words, never a horse's breakdown (P-20, B-7).
 */

import { type JSX, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  GameDialog,
  GameDialogContent,
  GameDialogHeader,
  GameDialogTitle,
  GameDialogDescription,
  GameDialogBody,
  GameDialogFooter,
} from '@/components/ui/game/GameDialog';
import { Button } from '@/components/ui/button';
import { InlineError, SectionLoading } from '@/components/ui/state';
import { formatDate } from '@/lib/formatDate';
import { competitionKeys, useShowEntryOptions } from '@/hooks/api/useCompetitions';
import { activeDisciplineTypesQueryKeys } from '@/hooks/api/useActiveDisciplineTypes';
import { useCustomBarns } from '@/hooks/api/useCustomBarns';
import { enterShowKey, isEnteringShow, noteEntered } from '@/hooks/api/useEnterCompetition';
import { useMutationCacheNow } from '@/hooks/api/useMutatingNow';
import { stableHomeQueryKey } from '@/hooks/api/useStableHome';
import { useInventory } from '@/hooks/api/useInventory';
import { useAuth } from '@/contexts/AuthContext';
import {
  competitionsApi,
  type ShowEntryOptionHorse,
  type ShowEntryOptions,
} from '@/lib/api-client';
import { inventoryApi, type InventoryItem } from '@/lib/api/inventory';
import {
  actionMessageFor,
  enterShowRefused,
  entryWindowRefusalCodes,
  equipRefused,
} from '@/lib/http/actionMessage';
import { userMessageFor } from '@/lib/http/userMessage';
import { entryFeeLabel } from '@/lib/utils/entryFeeLabel';

type ThemeMaterial = NonNullable<ShowEntryOptions['show']['themeMaterial']>;

const glitterSprayItemId = 'glitter-spray';

/** Refusals of the entry POST the entry-options verdict cannot foresee. */
const paradeEntryCodes = {
  ...entryWindowRefusalCodes,
  alreadyEntered: 'That horse is already on this Parade list.',
  insufficientFunds: "You don't have enough EQ for this entry fee.",
  entryPeriodClosed: 'Entries for this Parade have closed.',
  showNotOpen: 'This Parade is no longer taking entries.',
  riderRequired: 'A Parade horse needs its rider. Assign a rider to this horse first.',
  // Also the server's refusal for a groom who is assigned but owed a fee.
  groomRequired: 'A Parade horse needs a groom who is assigned and paid.',
};

/** Refused Put on and Use Glitter Spray, by the server's refusal code (Equoria-v2ims). */
const paradeDressCodes = {
  paradePlacesFull: 'A horse wears at most four Parade items. Take one off first.',
  paradePlacesFullGlitter:
    'A horse wears at most four Parade items, and its Glitter Spray holds one of the places while it lasts. Take one off first.',
  paradeDesignWorn:
    'This horse already wears that Parade item. A horse wears each design only once.',
  glitterSprayNotWorn: 'Glitter Spray is used on a horse, not worn.',
  glitterSprayStillOn:
    'This horse is still glittering. Glitter Spray can be used again when its week ends.',
  glitterSprayPlacesFull:
    'This horse already wears four Parade items. Take one off before using Glitter Spray.',
};

function heldByLine(heldBy: string): string {
  return heldBy === 'club' ? 'Held by a club' : "Held by the game's monthly event";
}

const countWords = ['no', 'one', 'two', 'three'];
const inWords = (count: number) => countWords[count] ?? String(count);

/** What the top three take home from a theme show (Q-DESK-981 A). */
function materialLine({ name, pieces: [first, second, third] }: ThemeMaterial): string {
  const noun = first === 1 ? 'piece' : 'pieces';
  return `First place takes home ${inWords(first)} ${noun} of ${name}, second ${inWords(second)}, third ${inWords(third)}.`;
}

export interface ParadeEntryDialogProps {
  showId: number;
  onClose: () => void;
}

export default function ParadeEntryDialog({
  showId,
  onClose,
}: ParadeEntryDialogProps): JSX.Element {
  const queryClient = useQueryClient();
  const { refetchProfile } = useAuth();
  const options = useShowEntryOptions(showId);
  const inventory = useInventory();
  const barns = useCustomBarns();
  const [chosenId, setChosenId] = useState<number | null>(null);
  const [entered, setEntered] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const show = options.data?.show;
  const owned = useMemo(() => options.data?.horses ?? [], [options.data]);
  const horses = useMemo(() => owned.filter((h) => h.offered !== false), [owned]);
  const activeBarnName = barns.data?.barns.find((barn) => barn.isActive)?.name;
  // The first horse that can go is chosen until the player picks another.
  const chosen: ShowEntryOptionHorse | undefined =
    horses.find((h) => h.horseId === chosenId) ?? horses.find((h) => h.eligible);

  const refreshAfterDress = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: competitionKeys.entryOptions(showId) }),
      queryClient.invalidateQueries({ queryKey: ['inventory'] }),
      queryClient.invalidateQueries({ queryKey: ['equippable'] }),
    ]);

  const dress = useMutation<unknown, unknown, () => Promise<unknown>>({
    mutationFn: (action) => action(),
    onSuccess: async () => {
      setError(null);
      await refreshAfterDress();
    },
    onError: (err) => {
      setError(actionMessageFor(err, equipRefused, paradeDressCodes));
      // What was on screen no longer matches what the server judged: read it again.
      void refreshAfterDress();
    },
  });

  const enter = useMutation<
    unknown,
    unknown,
    { competitionId: number; horseId: number; horseName: string }
  >({
    mutationKey: enterShowKey,
    mutationFn: ({ competitionId, horseId }) => competitionsApi.enter({ competitionId, horseId }),
    onSuccess: async (_data, sent) => {
      setError(null);
      setEntered(sent.horseName);
      await noteEntered(queryClient, sent);
      // The entry is made: a re-read that fails must not read as a refused entry.
      void Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: competitionKeys.all }),
        queryClient.invalidateQueries({ queryKey: activeDisciplineTypesQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: stableHomeQueryKey }),
        queryClient.invalidateQueries({ queryKey: ['transactions'] }),
        refetchProfile(),
      ]);
    },
    onError: (err) => {
      setError(actionMessageFor(err, enterShowRefused, paradeEntryCodes));
      void refreshAfterDress();
    },
  });

  // A failed or unfinished inventory read is not an empty inventory: no entry until it is in.
  const inventoryReady = !inventory.isLoading && !inventory.error;
  // Equoria-4ixyu.6: this Parade's entry, read from the cache, so a reopened window shows it.
  const entering = useMutationCacheNow((client) => isEnteringShow(client, showId));
  const busy = dress.isPending || entering;
  const title = show ? show.name : 'Parade';

  return (
    <GameDialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <GameDialogContent
        size="lg"
        data-testid="parade-entry-dialog"
        onInteractOutside={(e) => {
          if (busy) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <GameDialogHeader>
          <GameDialogTitle variant="ceremonial">{title}</GameDialogTitle>
          <GameDialogDescription>
            {show
              ? `${heldByLine(show.heldBy)} · Entries close ${formatDate(show.closeDate)}`
              : 'Reading your stable…'}
          </GameDialogDescription>
        </GameDialogHeader>

        <GameDialogBody>
          <div className="parade-entry">
            {options.isLoading && <SectionLoading label="Reading your stable" minHeight="120px" />}

            {options.error && !entered && (
              <div className="parade-program__error">
                <InlineError
                  message={`Couldn't read your horses for this Parade. ${userMessageFor(options.error).message}`}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void options.refetch()}
                >
                  Try again
                </Button>
              </div>
            )}

            {entered && show && (
              <p className="parade-entry__entered" role="status" data-testid="parade-entered">
                <strong>{entered}</strong> is on the list for {show.name}. The ribbon, Horse Points
                and prizes arrive with the results after parade night.
              </p>
            )}

            {show && !entered && (
              <>
                <p className="parade-entry__judging">
                  The judges weigh <strong>presentation 40</strong>, <strong>movement 30</strong>,{' '}
                  <strong>temperament 20</strong> and <strong>conformation 10</strong>. Grooming
                  counts toward presentation. Each decoration worn on parade night adds its own
                  points straight to the Parade score.
                </p>
                {show.themeMaterial && (
                  <p className="parade-entry__material">{materialLine(show.themeMaterial)}</p>
                )}

                {owned.length === 0 && (
                  <p className="parade-program__empty">
                    You have no horses to bring to this Parade.
                  </p>
                )}

                {/* Horses held back by the server mean a barn is Active: wait for its name. */}
                {owned.length > 0 && horses.length === 0 && !barns.isPending && (
                  <p className="parade-program__empty">
                    {activeBarnName
                      ? `Your Active barn, ${activeBarnName}, has no horses to enter.`
                      : 'Your Active barn has no horses to enter.'}
                  </p>
                )}

                {horses.length > 0 && (
                  <fieldset className="parade-entry__horses">
                    <legend className="parade-entry__legend">Which horse walks the route?</legend>
                    {horses.map((horse) => (
                      <label
                        key={horse.horseId}
                        className="parade-entry__horse"
                        data-ready={horse.eligible ? 'yes' : 'no'}
                        data-testid={`parade-horse-${horse.horseId}`}
                      >
                        <input
                          type="radio"
                          name={`parade-${showId}-horse`}
                          value={horse.horseId}
                          checked={chosen?.horseId === horse.horseId}
                          disabled={!horse.eligible || busy}
                          onChange={() => setChosenId(horse.horseId)}
                        />
                        <span className="parade-entry__horse-name">{horse.name}</span>
                        <span className="parade-entry__horse-note">
                          {horse.alreadyEntered
                            ? 'Already entered'
                            : horse.eligible
                              ? 'Ready'
                              : horse.reason}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                )}

                {chosen && inventory.isLoading && (
                  <p
                    className="parade-entry__quiet"
                    role="status"
                    data-testid="parade-inventory-loading"
                  >
                    Looking through your decorations&hellip;
                  </p>
                )}

                {chosen && !inventory.isLoading && inventory.error && (
                  <div
                    className="parade-entry__refusal"
                    role="alert"
                    data-testid="parade-inventory-error"
                  >
                    <p>
                      Your decorations could not be loaded, so this horse cannot be dressed yet.
                    </p>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => void inventory.refetch()}
                    >
                      Try again
                    </Button>
                  </div>
                )}

                {chosen && inventoryReady && (
                  <HorseTurnout
                    horse={chosen}
                    places={show.decorationPlaces ?? 4}
                    sprayTodayLasts={show.glitterSprayTodayLasts !== false}
                    inventory={inventory.items}
                    busy={busy}
                    onDress={(action) => {
                      // A re-read must not move the player to another horse.
                      setChosenId(chosen.horseId);
                      dress.mutate(action);
                    }}
                  />
                )}
              </>
            )}

            {error && (
              <p className="parade-entry__refusal" role="alert">
                {error}
              </p>
            )}
          </div>
        </GameDialogBody>

        <GameDialogFooter>
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            {entered ? 'Close' : 'Not now'}
          </Button>
          {show && !entered && (
            <Button
              type="button"
              onClick={() => {
                // Asked of the cache, not the last render: a second press can come before the redraw.
                if (!chosen || isEnteringShow(queryClient, showId)) return;
                setChosenId(chosen.horseId);
                enter.mutate({
                  competitionId: showId,
                  horseId: chosen.horseId,
                  horseName: chosen.name,
                });
              }}
              disabled={!chosen || !chosen.eligible || !show.entryOpen || !inventoryReady || busy}
              pending={entering}
              data-testid="parade-enter"
            >
              {entryFeeLabel(show.entryFee)}
            </Button>
          )}
        </GameDialogFooter>
      </GameDialogContent>
    </GameDialog>
  );
}

interface HorseTurnoutProps {
  horse: ShowEntryOptionHorse;
  places: number;
  /** Whether a Glitter Spray used today would still be on by parade night. */
  sprayTodayLasts: boolean;
  inventory: InventoryItem[];
  busy: boolean;
  onDress: (action: () => Promise<unknown>) => void;
}

/** The chosen horse's rider, groom and decorations, with put-on and take-off. */
function HorseTurnout({
  horse,
  places,
  sprayTodayLasts,
  inventory,
  busy,
  onDress,
}: HorseTurnoutProps): JSX.Element {
  const worn = horse.decorations ?? [];
  const glitter = horse.glitterSprayOnRunNight === true;
  const used = worn.length + (glitter ? 1 : 0);
  // The count is parade night's. Put on is judged today, so a spray that is on now
  // but gone by then still holds a place (Equoria-v2ims).
  const wearsOff = horse.glitterSprayWearsOff === true;
  const full = used + (wearsOff ? 1 : 0) >= places;
  const sprayNoteId = `parade-spray-note-${horse.horseId}`;
  const wornIds = new Set(worn.map((d) => d.itemId));
  const decorative = inventory.filter((item) => item.category === 'decorative');
  // The inventory record a worn decoration came from, so it can be taken off.
  const recordOf = (itemId: string) =>
    decorative.find((item) => item.itemId === itemId && item.equippedToHorseId === horse.horseId);
  // One spare of each decoration the horse is not already wearing.
  const spares = decorative.filter(
    (item, i, all) =>
      item.itemId !== glitterSprayItemId &&
      !item.equippedToHorseId &&
      !wornIds.has(item.itemId) &&
      all.findIndex((other) => other.itemId === item.itemId && !other.equippedToHorseId) === i
  );
  const spray = decorative.find((item) => item.itemId === glitterSprayItemId && item.quantity > 0);
  const sprayNote = glitter
    ? null
    : wearsOff
      ? 'Its Glitter Spray wears off before parade night.'
      : spray && !sprayTodayLasts
        ? 'A spray used today wears off before parade night.'
        : null;

  return (
    <section className="parade-entry__turnout" aria-label={`${horse.name}'s turnout`}>
      <p className="parade-entry__team">
        <span>
          Ridden by <strong>{horse.rider ? horse.rider.name : 'no rider yet'}</strong>
        </span>
        <span>
          Groomed by <strong>{horse.groom ? horse.groom.name : 'no groom yet'}</strong>
        </span>
      </p>

      <h3 className="parade-entry__subhead">
        Decorations <span className="parade-entry__count">{`${used} of ${places} places`}</span>
      </h3>
      <ul className="parade-entry__worn" data-testid="parade-worn">
        {worn.map((d) => {
          const record = recordOf(d.itemId);
          return (
            <li key={d.itemId} className="parade-entry__ornament">
              <span>{d.name}</span>
              {record && (
                <Button
                  type="button"
                  variant="link"
                  disabled={busy}
                  onClick={() =>
                    onDress(() => inventoryApi.unequipItem({ inventoryItemId: record.id }))
                  }
                >
                  Take off
                </Button>
              )}
            </li>
          );
        })}
        <li className="parade-entry__ornament" data-glitter={glitter ? 'on' : 'off'}>
          {glitter ? (
            <span>Glitter Spray sparkles through parade night</span>
          ) : (
            <span className="parade-entry__quiet">No Glitter Spray on parade night</span>
          )}
          {!glitter && spray && (
            <Button
              type="button"
              variant="link"
              disabled={busy || full || wearsOff}
              aria-describedby={sprayNote ? sprayNoteId : undefined}
              onClick={() =>
                onDress(() =>
                  inventoryApi.applyGlitterSpray({
                    inventoryItemId: spray.id,
                    horseId: horse.horseId,
                  })
                )
              }
            >
              Use Glitter Spray
            </Button>
          )}
          {sprayNote && (
            <p id={sprayNoteId} className="parade-entry__quiet parade-entry__spray-note">
              {sprayNote}
            </p>
          )}
        </li>
      </ul>

      {spares.length > 0 && (
        <ul className="parade-entry__spares" aria-label="Decorations you own">
          {spares.map((item) => (
            <li key={item.id} className="parade-entry__ornament">
              <span>{item.name}</span>
              <Button
                type="button"
                variant="link"
                disabled={busy || full}
                onClick={() =>
                  onDress(() =>
                    inventoryApi.equipItem({ inventoryItemId: item.id, horseId: horse.horseId })
                  )
                }
              >
                Put on
              </Button>
            </li>
          ))}
        </ul>
      )}
      {spares.length === 0 && worn.length === 0 && !spray && (
        <p className="parade-entry__quiet">
          Decorations for Parades are sold in the Tack Shop&rsquo;s Decorative &amp; Parade range.
        </p>
      )}
      {full && (
        <p className="parade-entry__quiet">
          {used >= places
            ? 'All four places are taken.'
            : 'No more can go on for now: its Glitter Spray holds a place while it lasts.'}
        </p>
      )}
    </section>
  );
}

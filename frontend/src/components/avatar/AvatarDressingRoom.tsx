/**
 * AvatarDressingRoom (Equoria-e31ko.1; design draft U-04, U-07, F-14): the creator.
 * Her rider stands at the top (the "mid" tier), the choices sit below it, and one button
 * wears the look. Nothing here knows how the room is dressed visually beyond plain
 * authored CSS: the look of the room is waiting on the owner (S6).
 *
 * Only a ready catalog reaches this component; the page decides what to show before then.
 */

import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/state/InlineError';
import { userMessageFor } from '@/lib/http/userMessage';
import type { AvatarCatalogReady, AvatarDocument, OwnAvatar } from '@/lib/api/avatar';
import { useSaveAvatar } from '@/hooks/api/useAvatar';
import { clashes, colorsFor, pieceFor, startingLook, wearableItems } from '@/lib/utils/avatarLook';
import { AvatarFigure } from './AvatarFigure';
import { AvatarOptionGroup } from './AvatarOptionGroup';
import '@/styles/avatar.css';

/** The server's own refusals are authored sentences; these are the only ones shown as sent. */
const authoredRefusals = new Set([
  "The dressing room isn't open yet",
  "That look isn't available",
  "You don't own that color yet",
  "You don't have that piece anymore",
  "Those two don't go together",
]);

const clashCopy = "Those two don't go together";

function refusalCopy(error: unknown): string {
  const message =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message: unknown }).message)
      : '';
  return authoredRefusals.has(message) ? message : userMessageFor(error).message;
}

const slotTitles: Record<string, { title: string; none: string }> = {
  shirt: { title: 'Shirt', none: 'No shirt' },
  legwear: { title: 'Pants', none: 'No pants' },
  boots: { title: 'Boots', none: 'No boots' },
  jacket: { title: 'Jacket', none: 'No jacket' },
  gloves: { title: 'Gloves', none: 'No gloves' },
  headwear: { title: 'Hat or helmet', none: 'Bare headed' },
  eyewear: { title: 'Glasses', none: 'No glasses' },
};

export interface AvatarDressingRoomProps {
  catalog: AvatarCatalogReady;
  own: OwnAvatar;
  /** The smaller room used inside the first-time setup. */
  compact?: boolean;
  onSaved?: (look: AvatarDocument) => void;
  /** The save button's words; the first-time setup says "Continue". */
  saveLabel?: string;
}

export function AvatarDressingRoom({
  catalog,
  own,
  compact = false,
  onSaved,
  saveLabel = 'Wear this look',
}: AvatarDressingRoomProps) {
  const [look, setLook] = useState<AvatarDocument>(() =>
    startingLook(catalog, own.avatar, own.entries)
  );
  const [saved, setSaved] = useState(false);
  const save = useSaveAvatar();
  const clash = useMemo(() => clashes(catalog, look), [catalog, look]);

  function change(patch: Partial<AvatarDocument>) {
    setLook((previous) => ({ ...previous, ...patch }));
    setSaved(false);
    if (save.isError) save.reset();
  }

  function chooseItem(slot: string, itemId: string | null) {
    const item = itemId ? catalog.items.find((entry) => entry.id === itemId) : undefined;
    if (!item) {
      change({ outfit: { ...look.outfit, [slot]: null } });
      return;
    }
    const colors = colorsFor(item, own.entries);
    const current = look.outfit[slot]?.color;
    const color = current && colors.includes(current) ? current : colors[0];
    change({ outfit: { ...look.outfit, [slot]: pieceFor(item, color, own.entries) } });
  }

  function chooseColor(slot: string, color: string) {
    const piece = look.outfit[slot];
    const item = piece ? catalog.items.find((entry) => entry.id === piece.item) : undefined;
    if (!item) return;
    change({ outfit: { ...look.outfit, [slot]: pieceFor(item, color, own.entries) } });
  }

  function wear() {
    setSaved(false);
    save.mutate(look, {
      onSuccess: () => {
        setSaved(true);
        onSaved?.(look);
      },
    });
  }

  const required = (field: string | null) => (id: string | null) => {
    if (id !== null) change({ [field as string]: id } as Partial<AvatarDocument>);
  };

  return (
    <section
      className={compact ? 'avatar-room avatar-room--compact' : 'avatar-room'}
      aria-label="Dressing room"
      data-testid="avatar-dressing-room"
    >
      <div className="avatar-room__mirror">
        <AvatarFigure catalog={catalog} look={look} tier="mid" />
      </div>

      <div className="avatar-room__rail">
        <AvatarOptionGroup
          label="Body"
          options={catalog.bases}
          value={look.base}
          onChange={required('base')}
        />
        <AvatarOptionGroup
          label="Skin tone"
          options={catalog.skinTones}
          value={look.skinTone}
          onChange={required('skinTone')}
        />
        <AvatarOptionGroup
          label="Eye color"
          options={catalog.eyeColors}
          value={look.eyeColor}
          onChange={required('eyeColor')}
        />
        <AvatarOptionGroup
          label="Hair style"
          options={catalog.hairStyles}
          value={look.hairStyle}
          onChange={required('hairStyle')}
        />
        <AvatarOptionGroup
          label="Hair length"
          options={catalog.hairLengths}
          value={look.hairLength}
          onChange={required('hairLength')}
        />
        <AvatarOptionGroup
          label="Hair color"
          options={catalog.hairColors}
          value={look.hairColor}
          onChange={required('hairColor')}
        />

        {catalog.slots.map(({ slot, required: mustWear }) => {
          const names = slotTitles[slot] ?? { title: 'Something new', none: 'None' };
          const options = wearableItems(catalog, slot, own.entries);
          if (options.length === 0) return null;
          const piece = look.outfit[slot];
          const item = piece ? catalog.items.find((entry) => entry.id === piece.item) : undefined;
          const colors = item
            ? catalog.garmentColors.filter((color) =>
                colorsFor(item, own.entries).includes(color.id)
              )
            : [];
          return (
            <div key={slot} className="avatar-room__slot">
              <AvatarOptionGroup
                label={names.title}
                options={options}
                value={piece?.item ?? null}
                onChange={(id) => chooseItem(slot, id)}
                noneLabel={mustWear ? undefined : names.none}
              />
              {item && colors.length > 1 && (
                <AvatarOptionGroup
                  label={`${names.title} color`}
                  options={colors}
                  value={piece?.color ?? null}
                  onChange={(id) => id && chooseColor(slot, id)}
                />
              )}
            </div>
          );
        })}

        <div className="avatar-room__save">
          <Button type="button" onClick={wear} disabled={save.isPending || clash}>
            {save.isPending ? 'Saving...' : saveLabel}
          </Button>
          {clash && <InlineError message={clashCopy} />}
          {save.isError && <InlineError message={refusalCopy(save.error)} />}
          {saved && !save.isError && (
            <p role="status" className="avatar-room__saved">
              Your look is saved.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

export default AvatarDressingRoom;

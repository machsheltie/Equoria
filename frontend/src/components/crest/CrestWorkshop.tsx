/**
 * CrestWorkshop (Equoria-e31ko.2; design draft CU-04, CF-08, CF-10, CF-16): the builder.
 * Her banner hangs at the top, the choices sit below it, "Try another" rolls a new
 * ready-made crest and one button saves it. It opens on her stored crest, or on a
 * random ready-made one so a single click works. The painted worktable scene is the
 * owner's commissioned art and is not here; this is plain authored layout.
 *
 * A retired part she still holds stays shown and chosen in the field that holds it, and
 * counts in the readability check with the data the server sent. While a save is under
 * way the choices are locked, and "saved" is only ever said of the crest that was sent.
 *
 * Only a ready catalog reaches this component; the page decides what to show before then.
 */

import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/state/InlineError';
import { userMessageFor } from '@/lib/http/userMessage';
import { useProfile } from '@/hooks/useAuth';
import { useSaveCrest } from '@/hooks/api/useCrest';
import type { CrestCatalogReady, CrestDocument, OwnCrest } from '@/lib/api/crest';
import {
  randomCrest,
  readableTextIds,
  sameCrest,
  startingCrest,
  withRetiredParts,
} from '@/lib/utils/crestLook';
import { CrestChoiceGroup } from './CrestChoiceGroup';
import { StableBanner } from './StableBanner';
import '@/styles/crest.css';

/** The server's own refusals are authored sentences; these are the only ones shown as sent. */
const authoredRefusals = new Set([
  "The crest workshop isn't open yet",
  "That crest isn't available",
  "That text color won't show up on this crest",
  "That crest can't be read",
]);

const lowContrastCopy = "That text color won't show up on this crest";

function refusalCopy(error: unknown): string {
  const message =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message: unknown }).message)
      : '';
  return authoredRefusals.has(message) ? message : userMessageFor(error).message;
}

export interface CrestWorkshopProps {
  catalog: CrestCatalogReady;
  own: OwnCrest;
  onSaved?: (crest: CrestDocument) => void;
}

export function CrestWorkshop({ catalog, own, onSaved }: CrestWorkshopProps) {
  const [crest, setCrest] = useState<CrestDocument | null>(() => startingCrest(catalog, own.crest));
  const [savedCrest, setSavedCrest] = useState<CrestDocument | null>(null);
  const save = useSaveCrest();
  const { data: profile } = useProfile();
  const stored = own.crest;

  // The catalog plus the retired parts she holds: for drawing, and for readability.
  const resolved = useMemo(() => withRetiredParts(catalog, stored), [catalog, stored]);
  const readable = useMemo(
    () => (crest ? readableTextIds(resolved, crest) : []),
    [resolved, crest]
  );

  if (!crest) {
    return (
      <p className="crest-page__closed" data-testid="crest-closed">
        The crest workshop isn&apos;t open yet
      </p>
    );
  }
  const current = crest;
  const textShows = readable.includes(current.textColor);
  // Said only of the crest that was sent, and only while it is the one shown.
  const saved = savedCrest !== null && sameCrest(savedCrest, current);
  const locked = save.isPending;

  /** A color option for one field: the offered colors, and the retired one she holds there. */
  const colorsFor = (field: 'crestColor' | 'borderColor' | 'textColor') => {
    const heldId = stored?.retired?.[field] ? stored[field] : null;
    return resolved.colors.filter(
      (color) => catalog.colors.some((offered) => offered.id === color.id) || color.id === heldId
    );
  };

  function change(patch: Partial<CrestDocument>) {
    if (locked) return;
    const next = { ...current, ...patch };
    const nowReadable = readableTextIds(resolved, next);
    // A change that hides her text color moves it to one that shows, when there is one.
    if (!nowReadable.includes(next.textColor)) {
      const textIds = colorsFor('textColor').map((color) => color.id);
      const replacement = nowReadable.find((id) => textIds.includes(id));
      if (replacement) next.textColor = replacement;
    }
    setCrest(next);
    if (save.isError) save.reset();
  }

  function tryAnother() {
    if (locked) return;
    const next = randomCrest(catalog);
    if (next) {
      setCrest(next);
      if (save.isError) save.reset();
    }
  }

  function raise() {
    const submitted = current;
    setSavedCrest(null);
    save.mutate(submitted, {
      onSuccess: () => {
        setSavedCrest(submitted);
        onSaved?.(submitted);
      },
    });
  }

  const required = (field: keyof CrestDocument) => (id: string | null) => {
    if (id !== null) change({ [field]: id } as Partial<CrestDocument>);
  };

  const colorChoices = (field: 'crestColor' | 'borderColor' | 'textColor') =>
    colorsFor(field).map((color) => ({
      id: color.id,
      label: color.label,
      swatch: color.swatch,
      disabledReason:
        field === 'textColor' && !readable.includes(color.id) && color.id !== current.textColor
          ? "Won't show on this crest"
          : undefined,
    }));

  return (
    <section className="crest-room" aria-label="Crest workshop" data-testid="crest-workshop">
      <div className="crest-room__banner">
        <StableBanner
          catalog={catalog}
          document={current}
          stored={stored}
          stableName={profile?.user?.stableName}
        />
      </div>

      <div className="crest-room__rail">
        <CrestChoiceGroup
          label="Crest shape"
          choices={resolved.shapes}
          value={current.shape}
          locked={locked}
          onChange={required('shape')}
        />
        <CrestChoiceGroup
          label="Split"
          choices={resolved.fieldPatterns}
          value={current.fieldPattern}
          locked={locked}
          onChange={required('fieldPattern')}
        />
        <CrestChoiceGroup
          label="Emblem"
          choices={[{ id: null, label: 'No emblem' }, ...resolved.emblems]}
          value={current.emblem}
          locked={locked}
          onChange={(id) => change({ emblem: id })}
        />
        <CrestChoiceGroup
          label="Crest color"
          choices={colorChoices('crestColor')}
          value={current.crestColor}
          locked={locked}
          onChange={required('crestColor')}
        />
        <CrestChoiceGroup
          label="Border color"
          choices={colorChoices('borderColor')}
          value={current.borderColor}
          locked={locked}
          onChange={required('borderColor')}
        />
        <CrestChoiceGroup
          label="Text color"
          choices={colorChoices('textColor')}
          value={current.textColor}
          locked={locked}
          onChange={required('textColor')}
        />
        <CrestChoiceGroup
          label="Banner shape"
          choices={resolved.bannerCuts}
          value={current.bannerCut}
          locked={locked}
          onChange={required('bannerCut')}
        />

        <div className="crest-room__save">
          <Button type="button" variant="secondary" onClick={tryAnother} disabled={locked}>
            Try another
          </Button>
          <Button type="button" onClick={raise} disabled={save.isPending || !textShows}>
            {save.isPending ? 'Saving...' : 'Raise these colors'}
          </Button>
          {!textShows && <InlineError message={lowContrastCopy} />}
          {save.isError && <InlineError message={refusalCopy(save.error)} />}
          {saved && !save.isError && (
            <p role="status" className="crest-room__saved">
              Your colors are raised.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

export default CrestWorkshop;

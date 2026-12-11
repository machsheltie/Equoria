/**
 * CrestWorkshop (Equoria-e31ko.2; design draft CU-04, CF-08, CF-10, CF-16): the builder.
 * Her banner hangs at the top, the choices sit below it, "Try another" rolls a new
 * ready-made crest and one button saves it. It opens on her stored crest, or on a
 * random ready-made one so a single click works. The painted worktable scene is the
 * owner's commissioned art and is not here; this is plain authored layout.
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
  optionsWithRetired,
  randomCrest,
  readableTextIds,
  startingCrest,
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
  const [saved, setSaved] = useState(false);
  const save = useSaveCrest();
  const { data: profile } = useProfile();
  const retired = own.crest?.retired;

  const readable = useMemo(() => (crest ? readableTextIds(catalog, crest) : []), [catalog, crest]);

  if (!crest) {
    return (
      <p className="crest-page__closed" data-testid="crest-closed">
        The crest workshop isn&apos;t open yet
      </p>
    );
  }
  const current = crest;
  const textShows = readable.includes(current.textColor);

  function change(patch: Partial<CrestDocument>) {
    const next = { ...current, ...patch };
    const nowReadable = readableTextIds(catalog, next);
    // A change that hides her text color moves it to one that shows, when there is one.
    if (!nowReadable.includes(next.textColor) && nowReadable.length > 0) {
      next.textColor = nowReadable[0];
    }
    setCrest(next);
    setSaved(false);
    if (save.isError) save.reset();
  }

  function tryAnother() {
    const next = randomCrest(catalog);
    if (next) {
      setCrest(next);
      setSaved(false);
      if (save.isError) save.reset();
    }
  }

  function raise() {
    setSaved(false);
    save.mutate(current, {
      onSuccess: () => {
        setSaved(true);
        onSaved?.(current);
      },
    });
  }

  const required = (field: keyof CrestDocument) => (id: string | null) => {
    if (id !== null) change({ [field]: id } as Partial<CrestDocument>);
  };

  const colorChoices = (field: 'crestColor' | 'borderColor' | 'textColor') =>
    optionsWithRetired(catalog.colors, current[field], retired?.[field]).map((color) => ({
      id: color.id,
      label: color.label,
      swatch: (color as { swatch?: string }).swatch,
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
          stored={own.crest}
          stableName={profile?.user?.stableName}
        />
      </div>

      <div className="crest-room__rail">
        <CrestChoiceGroup
          label="Crest shape"
          choices={optionsWithRetired(catalog.shapes, current.shape, retired?.shape)}
          value={current.shape}
          onChange={required('shape')}
        />
        <CrestChoiceGroup
          label="Split"
          choices={catalog.fieldPatterns}
          value={current.fieldPattern}
          onChange={required('fieldPattern')}
        />
        <CrestChoiceGroup
          label="Emblem"
          choices={[
            { id: null, label: 'No emblem' },
            ...optionsWithRetired(catalog.emblems, current.emblem, retired?.emblem),
          ]}
          value={current.emblem}
          onChange={(id) => change({ emblem: id })}
        />
        <CrestChoiceGroup
          label="Crest color"
          choices={colorChoices('crestColor')}
          value={current.crestColor}
          onChange={required('crestColor')}
        />
        <CrestChoiceGroup
          label="Border color"
          choices={colorChoices('borderColor')}
          value={current.borderColor}
          onChange={required('borderColor')}
        />
        <CrestChoiceGroup
          label="Text color"
          choices={colorChoices('textColor')}
          value={current.textColor}
          onChange={required('textColor')}
        />
        <CrestChoiceGroup
          label="Banner shape"
          choices={optionsWithRetired(catalog.bannerCuts, current.bannerCut, retired?.bannerCut)}
          value={current.bannerCut}
          onChange={required('bannerCut')}
        />

        <div className="crest-room__save">
          <Button type="button" variant="secondary" onClick={tryAnother}>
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

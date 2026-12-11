/**
 * StableCrest (Equoria-e31ko.2; design draft CU-04, CA-09, CU-12): the pure renderer. It
 * stacks the crest's layers in the fixed order from the paths the server sent. A layer
 * with no file in this tier is left out; a layer that fails to load is hidden. No
 * document draws nothing, unless it is her own view and the catalog has the placeholder.
 */

import { useMemo } from 'react';
import { TintedLayer } from '@/components/identity/TintedLayer';
import type { CrestCatalogReady, CrestDocument, CrestTier, StoredCrest } from '@/lib/api/crest';
import { crestLayers, describeCrest, withRetiredParts } from '@/lib/utils/crestLook';
import '@/styles/crest.css';

export interface StableCrestProps {
  catalog: CrestCatalogReady;
  document: CrestDocument | null;
  tier?: CrestTier;
  /** Her own view: a missing crest shows the plain shield ("No crest yet"). */
  own?: boolean;
  /** The stored crest, for the art, tint and labels of any retired part it still holds. */
  stored?: StoredCrest | null;
  /** Empty alt text, for a crest that sits beside a visible player name. */
  decorative?: boolean;
}

export function StableCrest({
  catalog,
  document,
  tier = 'mid',
  own = false,
  stored,
  decorative = false,
}: StableCrestProps) {
  // A retired option keeps its art and tint: the server sends them with the crest.
  const resolved = useMemo(() => withRetiredParts(catalog, stored), [catalog, stored]);
  if (!document) {
    const shield = own ? catalog.placeholderShield?.[tier] : undefined;
    if (!shield) return null;
    return (
      <div
        className={`stable-crest stable-crest--${tier}`}
        role={decorative ? 'presentation' : 'img'}
        aria-label={decorative ? undefined : 'No crest yet'}
        data-testid="stable-crest"
      >
        <TintedLayer path={shield} name="placeholderShield" />
      </div>
    );
  }
  const layers = crestLayers(resolved, document, tier);
  return (
    <div
      className={`stable-crest stable-crest--${tier}`}
      role={decorative ? 'presentation' : 'img'}
      aria-label={decorative ? undefined : describeCrest(resolved, document, stored)}
      data-testid="stable-crest"
    >
      {layers.length === 0 && <div className="stable-crest__plain" aria-hidden="true" />}
      {layers.map(({ role, path, tint }) => (
        <TintedLayer key={`${role}:${path}`} name={role} path={path} tint={tint} />
      ))}
    </div>
  );
}

export default StableCrest;

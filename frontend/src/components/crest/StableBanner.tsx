/**
 * StableBanner (Equoria-e31ko.2; design draft CU-04, CU-06, CA-09): her banner. Cloth
 * layers back to front, the crest in its anchor box, and the stable name as live text
 * in the name band. A blank name leaves the band as plain cloth: the username is never
 * shown in its place. The name is isolated so a right-to-left name never reorders the
 * text around it, wraps rather than being cut, and is never given an ellipsis.
 */

import { useMemo } from 'react';
import { TintedLayer } from '@/components/identity/TintedLayer';
import type { CrestCatalogReady, CrestDocument, StoredCrest } from '@/lib/api/crest';
import { bannerLayers, withRetiredParts } from '@/lib/utils/crestLook';
import { StableCrest } from './StableCrest';
import '@/styles/crest.css';

export interface StableBannerProps {
  catalog: CrestCatalogReady;
  document: CrestDocument;
  stored?: StoredCrest | null;
  /** The stable's name; blank or missing shows no name. */
  stableName?: string | null;
}

export function StableBanner({ catalog, document, stored, stableName }: StableBannerProps) {
  const resolved = useMemo(() => withRetiredParts(catalog, stored), [catalog, stored]);
  const layers = bannerLayers(resolved, document, 'mid');
  const name = stableName?.trim() ?? '';
  const textTint = resolved.colors.find((color) => color.id === document.textColor)?.swatch;
  return (
    <div className="stable-banner" data-testid="stable-banner">
      <div className="stable-banner__cloth" aria-hidden="true">
        {layers.map(({ role, path, tint }) => (
          <TintedLayer key={`${role}:${path}`} name={role} path={path} tint={tint} />
        ))}
      </div>
      <div className="stable-banner__crest">
        <StableCrest catalog={catalog} document={document} stored={stored} tier="mid" own />
      </div>
      {name !== '' && (
        <p
          className="stable-banner__name"
          dir="auto"
          style={textTint ? { color: textTint } : undefined}
          data-testid="stable-banner-name"
        >
          <bdi>{name}</bdi>
        </p>
      )}
    </div>
  );
}

export default StableBanner;

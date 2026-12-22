/**
 * StableBanner (Equoria-e31ko.2; design draft CU-04, CU-06, CA-09): her banner. Cloth
 * layers back to front, the crest in its anchor box, and the stable name as live text
 * in the name band. A blank name leaves the band as plain cloth: the username is never
 * shown in its place. The name is isolated so a right-to-left name never reorders the
 * text around it, wraps rather than being cut, and is never given an ellipsis. A name the
 * band cannot hold (long, a narrow banner, or large text) moves to a caption under the
 * banner (Equoria-e31ko.11).
 */

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  const bandRef = useRef<HTMLParagraphElement>(null);
  const textRef = useRef<HTMLElement>(null);
  const [spills, setSpills] = useState(false);
  // Measured, not counted: the fit depends on the glyphs, the banner's width and her text size.
  useLayoutEffect(() => {
    const band = bandRef.current;
    const text = textRef.current;
    if (!band || !text) {
      setSpills(false);
      return;
    }
    const measure = () =>
      setSpills(text.offsetHeight > band.clientHeight || text.scrollWidth > band.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(band);
    observer.observe(text);
    return () => observer.disconnect();
  }, [name]);
  return (
    <div className="stable-banner-figure">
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
            ref={bandRef}
            className="stable-banner__name"
            dir="auto"
            style={textTint ? { color: textTint } : undefined}
            data-testid="stable-banner-name"
            data-spills={spills || undefined}
          >
            <bdi ref={textRef}>{name}</bdi>
          </p>
        )}
      </div>
      {name !== '' && spills && (
        <p className="stable-banner__caption" dir="auto" data-testid="stable-banner-caption">
          <bdi>{name}</bdi>
        </p>
      )}
    </div>
  );
}

export default StableBanner;

/**
 * AvatarFigure (Equoria-e31ko.1; design draft U-04, A-12): her rider, drawn from the
 * server's layer list in the fixed back-to-front order. Paths come from the catalog
 * response (the browser builds none), a layer that does not exist in the requested tier
 * is left out, and a layer that fails to load is hidden rather than shown broken.
 */

import { useState } from 'react';
import type { AvatarAsset, AvatarCatalogReady, AvatarDocument } from '@/lib/api/avatar';
import { describeLook } from '@/lib/utils/avatarLook';
import '@/styles/avatar.css';

export type AvatarTier = 'full' | 'mid' | 'portrait';

/** Back to front (A-12). Hair, body, eyes, brows and each piece's parts use these names. */
const drawOrder = [
  'hairBack',
  'body',
  'eyes',
  'brows',
  'legwearUpper',
  'legwearLowerTucked',
  'boots',
  'legwearLowerOver',
  'shirt',
  'hairShoulder',
  'jacket',
  'gloves',
  'shirtCuff',
  'jacketCuff',
  'eyewear',
  'hairFront',
  'hairCrown',
  'headwear',
] as const;

interface DrawnLayer {
  asset: AvatarAsset;
  name: string;
  tint?: string;
}

function swatchOf(list: { id: string; swatch?: string }[], id: string): string | undefined {
  return list.find((entry) => entry.id === id)?.swatch;
}

/** The layers this look draws, in order. Exported for tests of the order and conditions. */
export function layersFor(
  catalog: AvatarCatalogReady,
  look: AvatarDocument,
  tier: AvatarTier
): DrawnLayer[] {
  const wearingHeadwear = look.outfit.headwear != null;
  const wearingJacket = look.outfit.jacket != null;
  const wornItems = new Map(
    Object.values(look.outfit)
      .filter((piece) => piece != null)
      .map((piece) => [piece!.item, piece!.color])
  );
  const drawn: DrawnLayer[] = [];

  for (const asset of catalog.assets) {
    const path = asset.paths[tier];
    if (!path) continue;
    const { layer } = asset;
    if (layer.base !== look.base) continue;
    let name: string | undefined;
    let tint: string | undefined;
    if (layer.kind === 'body' && layer.tone === look.skinTone) {
      name = 'body';
    } else if (layer.kind === 'eyes') {
      name = 'eyes';
      tint = swatchOf(catalog.eyeColors, look.eyeColor);
    } else if (layer.kind === 'brows') {
      name = 'brows';
      tint = swatchOf(catalog.hairColors, look.hairColor);
    } else if (
      layer.kind === 'hair' &&
      layer.style === look.hairStyle &&
      layer.length === look.hairLength
    ) {
      name = layer.part;
      tint = swatchOf(catalog.hairColors, look.hairColor);
    } else if (layer.kind === 'item' && layer.item && wornItems.has(layer.item)) {
      name = layer.part;
      tint = swatchOf(catalog.garmentColors, wornItems.get(layer.item) ?? '');
    }
    if (!name || !drawOrder.includes(name as (typeof drawOrder)[number])) continue;
    // A-12: the crown of the hair is hidden under headwear; the shirt cuff under a jacket.
    if (name === 'hairCrown' && wearingHeadwear) continue;
    if (name === 'shirtCuff' && wearingJacket) continue;
    drawn.push({ asset, name, tint });
  }
  return drawn.sort(
    (a, b) =>
      drawOrder.indexOf(a.name as (typeof drawOrder)[number]) -
      drawOrder.indexOf(b.name as (typeof drawOrder)[number])
  );
}

export interface AvatarFigureProps {
  catalog: AvatarCatalogReady;
  look: AvatarDocument;
  tier?: AvatarTier;
  /** Empty alt text, for a figure that sits beside her visible name. */
  decorative?: boolean;
}

export function AvatarFigure({
  catalog,
  look,
  tier = 'mid',
  decorative = false,
}: AvatarFigureProps) {
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const layers = layersFor(catalog, look, tier).filter((l) => !failed.has(l.asset.fileId));
  const alt = decorative ? '' : describeLook(catalog, look);

  return (
    <div
      className={`avatar-figure avatar-figure--${tier}`}
      role={decorative ? 'presentation' : 'img'}
      aria-label={decorative ? undefined : alt}
      data-testid="avatar-figure"
    >
      {layers.length === 0 && <div className="avatar-figure__silhouette" aria-hidden="true" />}
      {layers.map(({ asset, name, tint }) => {
        const path = asset.paths[tier] as string;
        return (
          <span
            key={asset.fileId}
            className={
              tint ? 'avatar-figure__layer avatar-figure__layer--tinted' : 'avatar-figure__layer'
            }
            data-layer={name}
            style={
              tint
                ? ({
                    '--avatar-tint': tint,
                    '--avatar-mask': `url(${JSON.stringify(path)})`,
                  } as React.CSSProperties)
                : undefined
            }
          >
            <img
              src={path}
              alt=""
              draggable={false}
              onError={() => setFailed((previous) => new Set(previous).add(asset.fileId))}
            />
          </span>
        );
      })}
    </div>
  );
}

export default AvatarFigure;

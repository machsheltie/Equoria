/**
 * AvatarFigure (Equoria-e31ko.1; design draft U-04, A-12): her rider, drawn from the
 * server's layer list in the fixed back-to-front order. Paths come from the catalog
 * response (the browser builds none), a layer that does not exist in the requested tier
 * is left out, and a layer that fails to load is hidden rather than shown broken.
 */

import { useState, type CSSProperties } from 'react';
import type { AvatarAsset, AvatarCatalogReady, AvatarDocument } from '@/lib/api/avatar';
import { describeLook } from '@/lib/utils/avatarLook';
import '@/styles/avatar.css';

export type AvatarTier = 'full' | 'mid' | 'portrait';

const canvasSizes = {
  full: { width: 1024, height: 1536 },
  mid: { width: 512, height: 768 },
};

interface DrawnLayer {
  asset: AvatarAsset;
  name: string;
  tint?: string;
}

function swatchOf(list: { id: string; swatch?: string }[], id: string): string | undefined {
  return list.find((entry) => entry.id === id)?.swatch;
}

function itemLayerName(
  item: AvatarCatalogReady['items'][number],
  part: string | undefined
): string | undefined {
  if (!part) return undefined;
  if (part === 'main') return item.slot;
  if (part === 'cuff') return `${item.slot}Cuff`;
  if (part === 'upper') return `${item.slot}Upper`;
  if (part === 'lower' && item.slot === 'legwear') {
    return item.overBoots ? 'legwearLowerOver' : 'legwearLowerTucked';
  }
  if (part === 'detail') return `${item.slot}Detail`;
  return undefined;
}

function orderAnchor(name: string): string {
  if (name === 'legwearDetail') return 'legwearUpper';
  return name.endsWith('Detail') ? name.slice(0, -'Detail'.length) : name;
}

function orderOf(drawOrder: string[], name: string): number {
  const anchor = orderAnchor(name);
  const index = drawOrder.indexOf(anchor);
  return index < 0 ? index : index + (name.endsWith('Detail') ? 0.5 : 0);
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
  const items = new Map(catalog.items.map((item) => [item.id, item]));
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
      const item = items.get(layer.item);
      name = item ? itemLayerName(item, layer.part) : undefined;
      if (layer.part !== 'detail') {
        tint = swatchOf(catalog.garmentColors, wornItems.get(layer.item) ?? '');
      }
    }
    if (!name || orderOf(catalog.drawOrder, name) < 0) continue;
    // A-12: the crown of the hair is hidden under headwear; the shirt cuff under a jacket.
    if (name === 'hairCrown' && wearingHeadwear) continue;
    if (name === 'shirtCuff' && wearingJacket) continue;
    drawn.push({ asset, name, tint });
  }
  return drawn.sort(
    (a, b) => orderOf(catalog.drawOrder, a.name) - orderOf(catalog.drawOrder, b.name)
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
        const style: CSSProperties = {};
        const box = tier === 'portrait' ? undefined : asset.trim?.[tier];
        let className = 'avatar-figure__layer';
        if (box && tier !== 'portrait') {
          const canvas = canvasSizes[tier];
          style.left = `${(box.x / canvas.width) * 100}%`;
          style.top = `${(box.y / canvas.height) * 100}%`;
          style.width = `${(box.width / canvas.width) * 100}%`;
          style.height = `${(box.height / canvas.height) * 100}%`;
          className += ' avatar-figure__layer--trimmed';
        }
        if (tint) {
          Object.assign(style, {
            '--avatar-tint': tint,
            '--avatar-mask': `url(${JSON.stringify(path)})`,
          });
          className += ' avatar-figure__layer--tinted';
        }
        return (
          <span key={asset.fileId} className={className} data-layer={name} style={style}>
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

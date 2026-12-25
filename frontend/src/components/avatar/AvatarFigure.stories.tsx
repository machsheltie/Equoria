import type { Meta, StoryObj } from '@storybook/react';
import { expect } from 'storybook/test';
import { AvatarFigure, type AvatarTier } from './AvatarFigure';
import { readyCatalog } from './__tests__/avatarFixture';

const meta = {
  component: AvatarFigure,
  title: 'Avatar/Figure',
  args: { catalog: readyCatalog, look: readyCatalog.defaultLook },
} satisfies Meta<typeof AvatarFigure>;
export default meta;

const sizes = {
  full: { width: 1024, height: 1536 },
  mid: { width: 512, height: 768 },
  portrait: { width: 192, height: 192 },
};
const boxes = {
  full: { x: 128, y: 384, width: 384, height: 288 },
  mid: { x: 64, y: 192, width: 192, height: 144 },
  portrait: { x: 24, y: 48, width: 72, height: 36 },
};

function boxFor(tier: AvatarTier, tinted: boolean) {
  const box = boxes[tier];
  const width = box.width / 2;
  // Separate the untinted and tinted shapes so both contribute visible pixels.
  return { ...box, x: box.x + (tinted ? width : 0), width };
}

function catalogFor(catalog: typeof readyCatalog, tier: AvatarTier, cropped: boolean) {
  const usesCrop = cropped && tier !== 'portrait';
  const assets = catalog.assets
    .filter(({ layer }) => layer.kind === 'body' || layer.kind === 'eyes')
    .map((asset) => {
      const tinted = asset.layer.kind === 'eyes';
      const box = boxFor(tier, tinted);
      const { width, height } = usesCrop ? box : sizes[tier];
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#808080';
      context.fillRect(usesCrop ? 0 : box.x, usesCrop ? 0 : box.y, box.width, box.height);
      return {
        ...asset,
        paths: { [tier]: canvas.toDataURL() },
        ...(cropped ? { trim: { full: boxFor('full', tinted), mid: boxFor('mid', tinted) } } : {}),
      };
    });
  return { ...catalog, assets };
}

async function screenshotPixels(base64: string) {
  const image = new Image();
  image.src = `data:image/png;base64,${base64}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [image.width, image.height];
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

function alignmentStory(tier: AvatarTier): StoryObj<typeof meta> {
  return {
    render: ({ catalog, look }) => (
      <div
        data-testid="avatar-alignment"
        style={{
          display: 'inline-grid',
          gridTemplateColumns: `repeat(2, ${tier === 'portrait' ? 96 : 256}px)`,
          background: '#fff',
        }}
      >
        {[false, true].map((cropped) => (
          <AvatarFigure
            key={String(cropped)}
            catalog={catalogFor(catalog, tier, cropped)}
            look={look}
            tier={tier}
          />
        ))}
      </div>
    ),
    play: async ({ canvasElement }) => {
      // Standalone Storybook shows the same pair. The test runner can also capture pixels.
      if (import.meta.env.MODE !== 'test') return;
      const { page } = await import('vitest/browser');
      // Fit the pair inside the runner iframe without its fractional scaling.
      await page.viewport(600, 440);
      await Promise.all([...canvasElement.querySelectorAll('img')].map((image) => image.decode()));
      const screenshot = await page.screenshot({
        element: page.getByTestId('avatar-alignment'),
        save: false,
        scale: 'css',
      });
      const { data, width, height } = await screenshotPixels(screenshot);
      const half = width / 2;
      const scale = half / sizes[tier].width;
      await expect(height).toBe(sizes[tier].height * scale);
      const pixel = (x: number, y: number) => {
        const offset = (y * width + x) * 4;
        return [...data.slice(offset, offset + 4)];
      };
      const box = boxFor(tier, true);
      const left = box.x * scale;
      const top = box.y * scale;
      const right = (box.x + box.width) * scale - 1;
      const bottom = (box.y + box.height) * scale - 1;
      const tinted = pixel(left + 2, top + 2);
      const [red, green, blue] = tinted;
      await expect(red).toBeLessThan(128);
      await expect(red).toBeGreaterThan(green);
      await expect(green).toBeGreaterThan(blue);
      await expect(pixel(right - 2, bottom - 2)).toEqual(tinted);
      await expect(pixel(left - 3, top + 2)).toEqual([128, 128, 128, 255]);
      for (const [x, y] of [
        [left + 2, top - 3],
        [right + 3, bottom - 2],
        [right - 2, bottom + 3],
      ]) {
        await expect(pixel(x, y)).toEqual([255, 255, 255, 255]);
      }
      const pairedChannels = half * 4;
      const firstDifference = data.findIndex(
        (value, index) =>
          index % (width * 4) < pairedChannels && value !== data[index + pairedChannels]
      );
      await expect(firstDifference, 'First differing screenshot channel').toBe(-1);
    },
  };
}

export const FullAlignment = alignmentStory('full');
export const MidAlignment = alignmentStory('mid');
export const PortraitAlignment = alignmentStory('portrait');

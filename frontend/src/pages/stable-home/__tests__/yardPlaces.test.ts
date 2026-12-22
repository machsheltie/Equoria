/**
 * The numbers in yardPlaces.css (Equoria-7ho8q.5): jsdom has no layout, so this
 * reads them. When the approved paintings bring new positions, this checks them.
 * It cannot see real heights: whether words fit is only measurable in a browser.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { yardPaintings } from '../yardPaintings';

const css = readFileSync(
  path.resolve(process.cwd(), 'src/pages/stable-home/yardPlaces.css'),
  'utf8'
).replace(/\/\*[\s\S]*?\*\//g, '');
const oneSpace = (text: string) => text.replace(/\s+/g, ' ').trim();

const [tabletCss, ...screens] = css.split('@media ');
const screenCss = screens.map((text) => ({
  media: oneSpace(text.slice(0, text.indexOf('{'))),
  text: text.slice(text.indexOf('{') + 1),
}));

function rules(text: string) {
  return Object.fromEntries(
    [...text.matchAll(/\.([\w-]+)\s*\{([^}]*)\}/g)].map(([, name, body]) => [
      name.replace(/^yard-place--/, ''),
      Object.fromEntries(
        [...body.matchAll(/--([\w-]+):\s*(-?[\d.]+)(?:px)?;/g)].map(([, key, n]) => [
          key,
          Number(n),
        ])
      ),
    ])
  );
}

interface Box {
  name: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const stalls = ['first', 'second', 'third'];

function boxes(places: ReturnType<typeof rules>): Box[] {
  const box = (name: string, x: number, y: number, w: number, h: number) => ({
    name,
    left: x,
    top: y,
    right: x + w,
    bottom: y + h,
  });
  return [
    ...['door', 'slate'].map((name) => {
      const p = places[name];
      return box(name, p.x, p.y, p.w, p.h);
    }),
    ...stalls.flatMap((name) => {
      const p = places[name];
      return [
        box(name, p.x, p.y, p.w, p.h),
        box(`${name} sill`, p['sill-x'], p.y + p.h, p['sill-w'], p['sill-h']),
      ];
    }),
  ];
}

// The part of each painting that always shows, and the narrowest it is drawn.
const views = [
  { view: 'phone', text: screenCss[0].text, safe: [30, 0, 870, 1800], narrowest: 320 },
  { view: 'tablet', text: tabletCss, safe: [84, 0, 1116, 1200], narrowest: 640 },
  { view: 'wide', text: screenCss[1].text, safe: [96, 180, 1824, 900], narrowest: 1024 },
];

describe('yardPlaces.css', () => {
  it('asks the same screen questions as the paintings', () => {
    expect(screenCss.map(({ media }) => media)).toEqual(
      yardPaintings.filter(({ media }) => media).map(({ media }) => media)
    );
    expect(yardPaintings.map(({ view }) => view)).toEqual(['phone', 'wide', 'tablet']);
    expect(yardPaintings.at(-1)?.media).toBeNull();
  });

  it.each(views)('$view: every piece shows, none overlap, no two feet line up', (item) => {
    const all = boxes(rules(item.text));
    expect(all).toHaveLength(8);
    for (const { left, top, right, bottom } of all) {
      expect(left).toBeGreaterThanOrEqual(item.safe[0]);
      expect(top).toBeGreaterThanOrEqual(item.safe[1]);
      expect(right).toBeLessThanOrEqual(item.safe[2]);
      expect(bottom).toBeLessThanOrEqual(item.safe[3]);
    }
    const overlaps = all.flatMap((a, i) =>
      all
        .slice(i + 1)
        .filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
        .map((b) => `${a.name} and ${b.name}`)
    );
    expect(overlaps).toEqual([]);
    const feet = all.filter(({ name }) => !stalls.includes(name)).map(({ bottom }) => bottom);
    expect(new Set(feet).size).toBe(feet.length);
  });

  it.each(views)('$view: the door can be pressed, and the slate hangs from its post', (item) => {
    const places = rules(item.text);
    const scale = item.narrowest / places['stable-yard__view']['art-w'];
    const { door, slate, post } = places;
    expect(door.w * scale).toBeGreaterThanOrEqual(44);
    expect(door.h * scale).toBeGreaterThanOrEqual(44);
    expect(places['stable-yard__view']['door-foot']).toBe(door.y + door.h);

    expect(post['hook-x']).toBe(slate.x + slate.w / 2);
    expect(post['hook-x']).toBe(post.x + post.w / 2);
    expect(post['hook-y']).toBeLessThan(slate.y);
    // The slate is never under 200 px wide; it must still clear the door.
    const halfSlate = Math.max(200, slate.w * scale) / 2;
    if (door.y < slate.y + slate.h && slate.y < door.y + door.h) {
      expect(slate.x * scale + (slate.w * scale) / 2 + halfSlate).toBeLessThan(door.x * scale);
    }
  });

  it('phone: the rows start where the slate and the lower stalls do', () => {
    const { first, second, third, slate, 'stable-yard__view': view } = rules(screenCss[0].text);
    expect(view['slate-row']).toBe(slate.y);
    expect(view['slate-row']).toBeGreaterThan(first.y + first.h + first['sill-h']);
    expect(view['lower-row']).toBe(Math.min(second.y, third.y));
    expect(view['lower-row']).toBeGreaterThan(slate.y + slate.h);
  });
});

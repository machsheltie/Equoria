/**
 * Which painting of the yard goes on which screen (Equoria-7ho8q.5).
 *
 * The first entry whose `media` matches is used; the last one is the rest. The
 * same questions choose the positions in yardPlaces.css. Until the approved
 * paintings arrive (Equoria-7ho8q.7) all three show the game's barn at night.
 */
export interface YardPainting {
  view: 'phone' | 'wide' | 'tablet';
  media: string | null;
  src: string;
  width: number;
  height: number;
}

const barnAtNight = { src: '/images/bg-stable.webp', width: 1584, height: 672 };

export const yardPaintings: YardPainting[] = [
  { view: 'phone', media: '(max-width: 639.98px)', ...barnAtNight },
  {
    view: 'wide',
    media: '(min-width: 1024px) and (min-aspect-ratio: 1 / 1), (min-width: 1376px)',
    ...barnAtNight,
  },
  { view: 'tablet', media: null, ...barnAtNight },
];

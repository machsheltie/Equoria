/**
 * The pictures at the top of the stable page (Equoria-7ho8q.6.4).
 *
 * All are cut from Stacey's own picture of the stable. The approved paintings
 * replace them here (Equoria-7ho8q.7). Where a painting sits in its band is in
 * stableScene.css.
 */
export interface StablePicture {
  src: string;
  width: number;
  height: number;
}

const barnWithRider: StablePicture = {
  src: '/images/stable/barn-with-rider.webp',
  width: 853,
  height: 444,
};

export const stableArt = {
  wideScene: barnWithRider,
  phoneScene: barnWithRider,
  playerPortrait: {
    src: '/images/stable/player-portrait.webp',
    width: 124,
    height: 124,
  },
} satisfies Record<string, StablePicture>;

/** Screens that show the phone painting. */
export const phoneSceneMedia = '(max-width: 719.98px)';

/** Screens with Tonight's Care beside the horses; narrower ones open it as a sheet. */
export const careSideMedia = '(min-width: 1200px)';

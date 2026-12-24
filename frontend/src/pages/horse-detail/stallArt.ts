/**
 * The painted pieces of the horse page's stall (Equoria-mz0at.3). The only place
 * that names their files. A null entry is not painted yet and is drawn in CSS
 * (stalls: Equoria-uoww; nameplate and rosettes: Equoria-yzupv).
 */
export interface StallArtPicture {
  src: string;
  width: number;
  height: number;
}

/** One painting for each shape of screen: 16:9, 4:3 and 3:4. */
export interface StallPaintings {
  wide: StallArtPicture;
  tablet: StallArtPicture;
  phone: StallArtPicture;
}

export type RosetteColor = 'gold' | 'blue' | 'red' | 'yellow';

export const stallArt: {
  paintings: StallPaintings | null;
  rosettes: Record<RosetteColor, StallArtPicture> | null;
  actions: Record<'feed' | 'groom' | 'train' | 'tack' | 'show', StallArtPicture> | null;
  tags: Record<'shoe' | 'rider' | 'sale', StallArtPicture> | null;
} = { paintings: null, rosettes: null, actions: null, tags: null };

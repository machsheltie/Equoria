/**
 * The Hall of Fame's pictures and where its horse stands (Equoria-r7nhc.2). The
 * only place that names the files. A null entry is not painted yet and is drawn
 * in CSS (the arch: Equoria-r7nhc.6).
 */
export interface HallArtPicture {
  src: string;
  width: number;
  height: number;
}

/** The arch and its view as one painting, for each shape of screen: 4:3 and 3:4. */
export interface ArchPaintings {
  wide: HallArtPicture;
  phone: HallArtPicture;
}

export const hallArt: {
  arch: ArchPaintings | null;
  /** Seen through the drawn arch. hallArchway.css shows its top 62% only: horses stand lower down. */
  valley: HallArtPicture;
  /** The hooves, up from the bottom edge of the arch, as a share of its height. */
  sillHeight: string;
} = {
  arch: null,
  valley: { src: '/images/bg-1.1.webp', width: 1024, height: 1024 },
  sillHeight: '5%',
};

/** One photograph of the home page banner. 1 is the left panel, 3 the right. */
export interface BannerPanel {
  position: number;
  imageUrl: string;
  altText: string;
}

export const BANNER_PLACES = [
  { position: 1, label: 'Left' },
  { position: 2, label: 'Middle' },
  { position: 3, label: 'Right' },
] as const;

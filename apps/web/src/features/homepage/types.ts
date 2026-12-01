export interface HeroBackdropSummary {
  id: string;
  name: string;
  imageUrl: string;
  focalPoint: string;
  scrimStrength: number;
  altText: string;
  isActive: boolean;
  width: number | null;
  height: number | null;
  byteSize: number | null;
  createdAt: string;
}

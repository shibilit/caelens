export type HeroAssetKind = 'BACKDROP' | 'GARMENT';

export interface HeroAsset {
  id: string;
  kind: HeroAssetKind;
  name: string;
  imageUrl: string;
  altText: string;
  isActive: boolean;
  /** Backdrop: CSS object-position. */
  focalPoint: string;
  /** Backdrop: 0-100, how strongly the left of the hero is darkened. */
  scrimStrength: number;
  /** Garment: glTF binary. When set, the 3D hero renders it. */
  modelUrl: string | null;
  modelByteSize: number | null;
  /** Garment: draw the halo and orbit rings. */
  showRings: boolean;
  /** Garment: soften the edges of a shot that is not a cutout. */
  maskEdges: boolean;
  /** Garment: size relative to its slot, as a percentage. */
  scalePercent: number;
  /** Garment: vertical nudge, as a percentage of its slot. */
  offsetYPercent: number;
  width: number | null;
  height: number | null;
  byteSize: number | null;
  createdAt: string;
}

export interface HeroComposition {
  backdrop: HeroAsset | null;
  garment: HeroAsset | null;
}

import {
  ClampToEdgeWrapping,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  PlaneGeometry,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
} from 'three';
import type { Wood } from '../themes';
import {
  grainField,
  paintWood,
  type GrainField,
  type GrainOptions,
  type PaintOptions,
} from './woodGrain';

/** A texture's width and height, in pixels. */
export type TextureSize = readonly [width: number, height: number];

/** The size of every image texture in the scene, in pixels, for a tier's `textureSize`. */
export const textureSizes = (
  textureSize: number,
): Record<'surface' | 'rail' | 'table' | 'spot', TextureSize> => ({
  surface: [textureSize, textureSize],
  /** Rails are long and thin, and their grain runs along them. */
  rail: [textureSize, textureSize / 8],
  /** The table is mostly out of focus at the edge of the view. */
  table: [256, 256],
  /** The soft spot under each piece, and the one for powder puffs. */
  spot: [64, 64],
});

/** GPU memory for an RGBA8 texture with its mipmaps, which add about a third. */
export const textureBytes = ([width, height]: TextureSize) =>
  Math.round((width * height * 4 * 4) / 3);

/** Grain fields are slow to make and don't depend on colour, so each size is made once. */
const fields = new Map<string, GrainField>();

function cachedField(width: number, height: number, options: GrainOptions): GrainField {
  const key = `${String(width)}x${String(height)}:${String(options.rings)}:${String(options.seed)}`;
  let field = fields.get(key);
  if (!field) {
    field = grainField(width, height, options);
    fields.set(key, field);
  }
  return field;
}

/** An sRGB texture from RGBA pixels, repeating, with mipmaps. */
export function pixelTexture(pixels: Uint8Array, width: number, height: number): DataTexture {
  const texture = new DataTexture(pixels, width, height, RGBAFormat);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export interface WoodTextureSpec extends GrainOptions, PaintOptions {
  readonly width: number;
  readonly height: number;
}

/** A wood texture in the given colours. Dispose it when done. */
export const woodTexture = (wood: Wood, spec: WoodTextureSpec): DataTexture =>
  pixelTexture(
    paintWood(cachedField(spec.width, spec.height, spec), wood, spec),
    spec.width,
    spec.height,
  );

/** A soft round spot fading out from the middle: black for shadows, white for glows. */
export function spotTexture(colour: 'black' | 'white', size = 64): DataTexture {
  const pixels = new Uint8Array(size * size * 4);
  const value = colour === 'white' ? 255 : 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2;
      const fade = Math.max(0, 1 - r);
      const i = (y * size + x) * 4;
      pixels.fill(value, i, i + 3);
      pixels[i + 3] = Math.round(255 * fade * fade * (3 - 2 * fade));
    }
  }
  const texture = pixelTexture(pixels, size, size);
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  return texture;
}

/** A 1 × 1 square lying flat on the board, facing up: for shadows, puffs and glows. */
export const flatQuad = (): PlaneGeometry => new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

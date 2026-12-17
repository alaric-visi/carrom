import type { Ref } from 'react';
import type { MeshStandardMaterial, Texture } from 'three';
import { useQuality } from './quality';

interface LacquerProps {
  readonly color?: string;
  readonly map?: Texture | null;
  /** Roughness of what's under the lacquer. */
  readonly roughness?: number;
  /** Strength of the clear coat, from 0 to 1. */
  readonly gloss?: number;
  readonly vertexColors?: boolean;
  /** For pieces that glow: the glow's colour. */
  readonly emissive?: string;
  readonly ref?: Ref<MeshStandardMaterial>;
}

/**
 * Lacquered wood or polished resin: a glossy clear coat over the colour where
 * the tier can afford it, a plainer satin finish otherwise.
 */
export const Lacquer = ({
  color = '#ffffff',
  map = null,
  roughness = 0.55,
  gloss = 1,
  vertexColors = false,
  emissive = '#000000',
  ref,
}: LacquerProps) => {
  const { lacquer } = useQuality();
  return lacquer ? (
    <meshPhysicalMaterial
      ref={ref}
      emissive={emissive}
      color={color}
      map={map}
      roughness={roughness}
      clearcoat={gloss}
      clearcoatRoughness={0.1}
      vertexColors={vertexColors}
    />
  ) : (
    <meshStandardMaterial
      ref={ref}
      emissive={emissive}
      color={color}
      map={map}
      roughness={roughness * 0.75}
      vertexColors={vertexColors}
    />
  );
};

/** Paint for the board's markings, under the same lacquer as the wood. */
export const Ink = ({ color }: { color: string }) => <Lacquer color={color} roughness={0.7} />;

/**
 * Brass and other metal fittings. Metal needs something to reflect, so
 * without reflections it's shown as a coloured satin instead of going dark.
 */
export const Metal = ({ color, polish = 0.28 }: { color: string; polish?: number }) => {
  const { reflections } = useQuality();
  return (
    <meshStandardMaterial
      color={color}
      metalness={reflections ? 0.9 : 0.35}
      roughness={reflections ? polish : 0.4}
    />
  );
};

import { useEffect, useMemo } from 'react';
import { Lacquer } from '../look/materials';
import { useQuality } from '../look/quality';
import { textureSizes, woodTexture } from '../look/textures';
import type { BoardTheme } from '../themes';
import { surfaceGeometry, surfaceShade } from './shapes';

/** The lacquered playing surface, with its pocket holes and baked shading. */
export const Surface = ({ theme }: { theme: BoardTheme }) => {
  const { textureSize } = useQuality();
  const geometry = useMemo(() => surfaceGeometry(), []);
  const texture = useMemo(
    () =>
      woodTexture(theme.surface, {
        width: textureSizes(textureSize).surface[0],
        height: textureSizes(textureSize).surface[1],
        rings: 14,
        seed: 3,
        occlusion: surfaceShade,
      }),
    [theme.surface, textureSize],
  );
  useEffect(() => () => texture.dispose(), [texture]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <mesh geometry={geometry} receiveShadow>
      <Lacquer map={texture} roughness={0.5} />
    </mesh>
  );
};

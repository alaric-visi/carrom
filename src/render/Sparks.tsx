import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, Color, Matrix4, type InstancedMesh } from 'three';
import { SURFACE_HEIGHT } from '../game/constants';
import { sparks } from './effects';
import { particleAt } from './effects/sparks';
import { flatQuad, spotTexture } from './look/textures';

/** Board powder kicked up by a hard hit, and the faint track a fast striker leaves in it. */
const PUFF = new Color('#fff3df').multiplyScalar(0.32);
const TRAIL = new Color('#fff1d6').multiplyScalar(0.35);
const place = new Matrix4();
const colour = new Color();

/** Powder puffs from hard hits and the fading trail of a fast striker, in one draw call. */
export const Sparks = () => {
  const mesh = useRef<InstancedMesh>(null);
  const texture = useMemo(() => spotTexture('white'), []);
  const quad = useMemo(() => flatQuad(), []);
  useEffect(
    () => () => {
      texture.dispose();
      quad.dispose();
    },
    [texture, quad],
  );
  // Colours are set up front, so the shader is ready before the first spark.
  useLayoutEffect(() => {
    mesh.current?.setColorAt(0, colour.set(0, 0, 0));
    if (mesh.current) mesh.current.count = 0;
  }, []);

  useFrame(({ clock }) => {
    if (!mesh.current) return;
    const time = clock.elapsedTime;
    const live = sparks.live(time);
    live.forEach((particle, i) => {
      const { x, z, left } = particleAt(particle, time);
      const spark = particle.kind === 'spark';
      // Puffs spread as they fade.
      const size = particle.size * 2 * (spark ? 1.7 - 0.7 * left : 1);
      mesh.current?.setMatrixAt(
        i,
        place.makeScale(size, 1, size).setPosition(x, SURFACE_HEIGHT + 0.02, z),
      );
      mesh.current?.setColorAt(i, colour.copy(spark ? PUFF : TRAIL).multiplyScalar(left * left));
    });
    mesh.current.count = live.length;
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[quad, undefined, sparks.capacity]} frustumCulled={false}>
      <meshBasicMaterial
        map={texture}
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
        toneMapped={false}
      />
    </instancedMesh>
  );
};

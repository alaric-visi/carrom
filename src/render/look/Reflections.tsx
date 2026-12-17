import { useThree } from '@react-three/fiber';
import { useLayoutEffect } from 'react';
import {
  BackSide,
  BoxGeometry,
  CircleGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  PlaneGeometry,
  Scene,
} from 'three';
import { useQuality } from './quality';

/**
 * A simple room to reflect: dim walls, a warm lamp overhead and a window to
 * one side. Made in code, so there's no HDR image to download or host.
 */
function room(daylight: boolean): Scene {
  const scene = new Scene();
  const glow = (hex: string, strength: number) =>
    new MeshBasicMaterial({ color: new Color(hex).multiplyScalar(strength) });

  const walls = new Mesh(
    new BoxGeometry(24, 12, 24),
    new MeshBasicMaterial({ color: daylight ? '#8f877a' : '#2b2119', side: BackSide }),
  );
  walls.position.y = 5;
  const lamp = new Mesh(new CircleGeometry(2.4, 24), glow('#ffd49e', daylight ? 3 : 9));
  lamp.rotation.x = Math.PI / 2;
  lamp.position.set(-1.5, 10.9, 1.5);
  const window = new Mesh(
    new PlaneGeometry(7, 4.5),
    glow(daylight ? '#e3ecff' : '#7083ad', daylight ? 7 : 1.2),
  );
  window.rotation.y = -Math.PI / 2;
  window.position.set(11.9, 4.5, -3);
  scene.add(walls, lamp, window);
  return scene;
}

/** Lights the lacquer and metal with reflections of the room, on tiers that have them. */
export const Reflections = ({ daylight }: { daylight: boolean }) => {
  const get = useThree((state) => state.get);
  const { reflections } = useQuality();

  useLayoutEffect(() => {
    if (!reflections) return;
    const { gl, scene, invalidate } = get();
    const generator = new PMREMGenerator(gl);
    const source = room(daylight);
    const target = generator.fromScene(source, 0.035);
    generator.dispose();
    source.traverse((object) => {
      if (object instanceof Mesh) {
        (object.geometry as BoxGeometry).dispose();
        (object.material as MeshBasicMaterial).dispose();
      }
    });
    scene.environment = target.texture;
    scene.environmentIntensity = daylight ? 0.9 : 0.75;
    invalidate();
    return () => {
      scene.environment = null;
      target.dispose();
    };
  }, [get, reflections, daylight]);

  return null;
};

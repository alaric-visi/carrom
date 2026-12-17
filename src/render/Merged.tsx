import { useThree } from '@react-three/fiber';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import type { Group } from 'three';
import { mergeMeshes } from './merge';

/**
 * Draws static children in as few draw calls as possible: they're built in a
 * hidden group, which never reaches the GPU, and drawn as merged copies.
 * `version` must change whenever the children's look does (the theme, say).
 */
export const Merged = ({ version, children }: { version: string; children: ReactNode }) => {
  const source = useRef<Group>(null);
  const output = useRef<Group>(null);
  const invalidate = useThree((state) => state.invalidate);

  useLayoutEffect(() => {
    const from = source.current;
    const to = output.current;
    if (!from || !to) return;
    const merged = mergeMeshes(from);
    to.add(...merged.meshes);
    invalidate();
    return () => {
      to.remove(...merged.meshes);
      merged.dispose();
    };
  }, [version, invalidate]);

  return (
    <>
      <group ref={source} visible={false}>
        {children}
      </group>
      <group ref={output} />
    </>
  );
};

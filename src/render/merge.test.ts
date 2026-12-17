import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { mergeMeshes } from './merge';

/** A flat square marking at (x, z), lying in the board plane. */
function square(x: number, z: number, material: MeshStandardMaterial) {
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0, z);
  return mesh;
}

const paint = (color: string) => new MeshStandardMaterial({ color });
const shiny = (color: string) => new MeshStandardMaterial({ color, metalness: 0.8 });
const vertexCount = (mesh: Mesh | undefined) => mesh?.geometry.getAttribute('position').count;

describe('mergeMeshes', () => {
  it('draws same-finish meshes in one call, keeping each colour per vertex', () => {
    const board = new Group();
    board.add(square(0, 0, paint('#ff0000')), square(0.5, 0, paint('#0000ff')));
    const { meshes } = mergeMeshes(board);
    expect(meshes).toHaveLength(1);
    const colors = Array.from(meshes[0]?.geometry.getAttribute('color').array ?? []);
    // Red's four corners, then blue's: blue is drawn last, over red, as before.
    expect(colors.slice(0, 3)).toEqual([1, 0, 0]);
    expect(colors.slice(-3)).toEqual([0, 0, 1]);
  });

  it('joins an earlier batch when nothing drawn in between touches the mesh', () => {
    const board = new Group();
    board.add(
      square(0, 0, paint('#ff0000')),
      square(5, 0, shiny('#888888')),
      square(10, 0, paint('#0000ff')),
    );
    expect(mergeMeshes(board).meshes.map(vertexCount)).toEqual([8, 4]);
  });

  it('starts a new batch when something drawn in between overlaps the mesh', () => {
    const board = new Group();
    board.add(
      square(0, 0, paint('#ff0000')),
      square(0.5, 0, shiny('#888888')),
      square(1, 0, paint('#0000ff')),
    );
    const { meshes } = mergeMeshes(board);
    expect(meshes).toHaveLength(3);
    expect(meshes.map((mesh) => mesh.renderOrder)).toEqual([-3, -2, -1]);
  });

  it('leaves transparent meshes unmerged, with their own material', () => {
    const board = new Group();
    const glass = new MeshStandardMaterial({ color: '#ff0000', transparent: true, opacity: 0.5 });
    board.add(square(0, 0, glass), square(5, 0, glass), square(10, 0, paint('#ff0000')));
    const { meshes } = mergeMeshes(board);
    expect(meshes.map((mesh) => mesh.material)).toEqual([expect.anything(), glass, glass]);
  });

  it('merges hand-built geometry that has no normals or uvs', () => {
    const triangle = new BufferGeometry();
    triangle.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]), 3),
    );
    const board = new Group();
    board.add(square(0, 0, paint('#ff0000')), new Mesh(triangle, paint('#0000ff')));
    // The square is unindexed to match the triangle: 6 corners, plus 3.
    expect(mergeMeshes(board).meshes.map(vertexCount)).toEqual([9]);
  });

  it('positions merged geometry where the meshes were, relative to their group', () => {
    const board = new Group();
    board.position.set(100, 0, 0);
    board.add(square(3, 4, paint('#ff0000')));
    const [mesh] = mergeMeshes(board).meshes;
    mesh?.geometry.computeBoundingBox();
    expect(mesh?.geometry.boundingBox?.getCenter(new Vector3())).toMatchObject({ x: 3, z: 4 });
  });

  it('frees what it created, but not the materials it borrowed', () => {
    const board = new Group();
    const glass = new MeshStandardMaterial({ transparent: true });
    board.add(square(0, 0, paint('#ff0000')), square(5, 0, glass));
    const merged = mergeMeshes(board);
    const created = merged.meshes[0]?.material as MeshStandardMaterial;
    const disposed: unknown[] = [];
    for (const material of [glass, created]) {
      material.addEventListener('dispose', () => disposed.push(material));
    }
    merged.dispose();
    expect(disposed).toEqual([created]);
  });
});

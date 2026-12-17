import {
  Box3,
  BufferAttribute,
  Mesh,
  type BufferGeometry,
  type Color,
  type Material,
  type Matrix4,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Meshes this close together count as touching. */
const TOUCH = 1e-5;

type ColoredMaterial = Material & { color?: Color; emissive?: Color; map?: unknown };
type SourceMesh = Mesh<BufferGeometry, ColoredMaterial>;

interface Part {
  readonly geometry: BufferGeometry;
  readonly box: Box3;
}

interface Batch {
  readonly key: string;
  /** A mesh whose material and shadow settings the batch shares. */
  readonly model: SourceMesh;
  readonly parts: Part[];
}

export interface MergedMeshes {
  /** The meshes to draw, positioned relative to the source group. */
  readonly meshes: readonly Mesh[];
  /** Frees the geometry and materials the merge created. */
  dispose(): void;
}

/**
 * Identifies meshes that draw the same apart from their colour, so they can
 * share a draw call with the colour stored per vertex. Null for anything that
 * can't be merged safely: transparent materials (drawn back to front),
 * textured ones, and ones already using vertex colours.
 */
function batchKey({ material, castShadow, receiveShadow }: SourceMesh): string | null {
  if (material.transparent || material.map || material.vertexColors || !material.color) return null;
  const fields = material as unknown as Record<string, unknown>;
  return JSON.stringify([
    material.type,
    material.emissive?.getHexString(),
    fields.roughness,
    fields.metalness,
    fields.clearcoat,
    fields.clearcoatRoughness,
    fields.flatShading,
    material.side,
    castShadow,
    receiveShadow,
  ]);
}

/** A copy of the mesh's geometry in the source group's space, coloured per vertex. */
function coloredGeometry(mesh: SourceMesh, transform: Matrix4) {
  const geometry = mesh.geometry.clone().applyMatrix4(transform);
  // Nothing merged is textured, and merging needs every part to have the same attributes.
  for (const name of Object.keys(geometry.attributes)) {
    if (name !== 'position' && name !== 'normal') geometry.deleteAttribute(name);
  }
  if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals();
  const { r, g, b } = mesh.material.color ?? { r: 1, g: 1, b: 1 };
  const count = geometry.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  return geometry;
}

function combine(geometries: BufferGeometry[]): BufferGeometry {
  const [only] = geometries;
  if (geometries.length === 1 && only) return only;
  const indexed = geometries.every((geometry) => geometry.index !== null);
  // Typed as always succeeding, but returns null when the parts don't match.
  const combined = mergeGeometries(
    indexed
      ? geometries
      : geometries.map((geometry) => (geometry.index ? geometry.toNonIndexed() : geometry)),
    false,
  ) as BufferGeometry | null;
  for (const geometry of geometries) geometry.dispose();
  if (!combined) throw new Error('Meshes could not be merged');
  return combined;
}

/**
 * Merges a group of static meshes into as few draw calls as possible, without
 * changing what's drawn. Three.js draws opaque meshes in material-creation
 * order, and where flat markings lie in the same plane the one drawn last
 * shows. So meshes are taken in that order, and a mesh only joins an earlier
 * batch if nothing in a batch between, touches it. Within a batch, triangles
 * are drawn in the order they were added, so overlaps come out as before.
 */
export function mergeMeshes(source: Object3D): MergedMeshes {
  source.updateWorldMatrix(true, true);
  const toSource = source.matrixWorld.clone().invert();
  const transformOf = (mesh: Object3D) => toSource.clone().multiply(mesh.matrixWorld);

  const meshes: SourceMesh[] = [];
  source.traverse((object) => {
    if (object instanceof Mesh && !Array.isArray(object.material))
      meshes.push(object as SourceMesh);
  });
  meshes.sort((a, b) => a.material.id - b.material.id);

  const standalone: Mesh[] = [];
  const batches: Batch[] = [];
  for (const mesh of meshes) {
    const key = batchKey(mesh);
    if (key === null) {
      const copy = new Mesh(mesh.geometry.clone().applyMatrix4(transformOf(mesh)), mesh.material);
      copy.castShadow = mesh.castShadow;
      copy.receiveShadow = mesh.receiveShadow;
      copy.renderOrder = mesh.renderOrder;
      standalone.push(copy);
      continue;
    }
    const geometry = coloredGeometry(mesh, transformOf(mesh));
    geometry.computeBoundingBox();
    const box = (geometry.boundingBox ?? new Box3()).expandByScalar(TOUCH);
    const part: Part = { geometry, box };

    let target: Batch | null = null;
    for (let i = batches.length - 1; i >= 0; i--) {
      const batch = batches[i];
      if (!batch) continue;
      if (batch.key === key) target = batch;
      else if (batch.parts.some((other) => other.box.intersectsBox(box))) break;
    }
    if (target) target.parts.push(part);
    else batches.push({ key, model: mesh, parts: [part] });
  }

  const merged = batches.map(({ model, parts }, index) => {
    const material = model.material.clone();
    material.vertexColors = true;
    material.color?.setRGB(1, 1, 1);
    const mesh = new Mesh(combine(parts.map((part) => part.geometry)), material);
    mesh.castShadow = model.castShadow;
    mesh.receiveShadow = model.receiveShadow;
    // New materials would otherwise be drawn after everything else: keep the
    // batches in order, and ahead of the rest of the scene as before.
    mesh.renderOrder = index - batches.length;
    return mesh;
  });

  return {
    meshes: [...merged, ...standalone],
    dispose() {
      for (const mesh of merged) {
        mesh.geometry.dispose();
        (mesh.material as Material).dispose();
      }
      for (const mesh of standalone) mesh.geometry.dispose();
    },
  };
}

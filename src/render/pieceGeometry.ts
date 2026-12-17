import { Color, Float32BufferAttribute, LatheGeometry, Vector2 } from 'three';
import type { PieceColours } from './themes';

/** A point on a turned piece's outline: radius, height, and whether it's in a marking. */
interface OutlinePoint {
  readonly r: number;
  readonly y: number;
  readonly mark: boolean;
}

export interface TurnedPiece {
  readonly radius: number;
  readonly height: number;
  /** Rings (inner and outer radius) inlaid in the mark colour on the top face. A ring from 0 is a dot. */
  readonly marks: readonly (readonly [number, number])[];
  /** Radii of shallow turned grooves on the top face. */
  readonly grooves: readonly number[];
}

/** Half the width of a colour edge: small, so markings have crisp edges. */
const EDGE = 0.0006;
const GROOVE_WIDTH = 0.005;
const GROOVE_DEPTH = 0.0035;
/** How far the rounded edges reach in from the side and down from the faces. */
const ROUND = 0.012;

/** The outline of a turned piece, from the middle of its bottom round to the middle of its top. */
export function outline({ radius, height, marks, grooves }: TurnedPiece): OutlinePoint[] {
  const top = height / 2;
  const marked = (r: number) => marks.some(([inner, outer]) => r >= inner && r <= outer);
  const dip = (r: number) =>
    Math.max(0, ...grooves.map((g) => GROOVE_DEPTH * (1 - Math.abs(r - g) / GROOVE_WIDTH)));

  const radii = new Set<number>([radius - ROUND, 0]);
  for (const [inner, outer] of marks) {
    for (const r of [inner - EDGE, inner + EDGE, outer - EDGE, outer + EDGE]) {
      if (r > 0 && r < radius - ROUND) radii.add(r);
    }
  }
  for (const g of grooves) for (const r of [g - GROOVE_WIDTH, g, g + GROOVE_WIDTH]) radii.add(r);
  const face = [...radii]
    .sort((a, b) => b - a)
    .map((r) => ({ r, y: top - dip(r), mark: marked(r) }));

  const plain = (r: number, y: number) => ({ r, y, mark: false });
  return [
    plain(0, -top),
    plain(radius - ROUND, -top),
    plain(radius - ROUND / 3, -top + ROUND / 3),
    plain(radius, -top + ROUND),
    plain(radius, top - ROUND),
    plain(radius - ROUND / 3, top - ROUND / 3),
    ...face,
  ];
}

/** A piece turned on a lathe, its markings coloured per vertex. */
export function turnedGeometry(piece: TurnedPiece, colours: PieceColours, segments = 40) {
  const points = outline(piece);
  const geometry = new LatheGeometry(
    points.map((p) => new Vector2(p.r, p.y)),
    segments,
  );
  const body = new Color(colours.body);
  const mark = new Color(colours.mark);
  const values: number[] = [];
  for (let around = 0; around <= segments; around++) {
    for (const point of points) values.push(...(point.mark ? mark : body).toArray());
  }
  geometry.setAttribute('color', new Float32BufferAttribute(values, 3));
  return geometry;
}

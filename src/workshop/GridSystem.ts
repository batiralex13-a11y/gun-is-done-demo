import * as THREE from 'three';
import { partDef, type PartType } from '../components/ComponentCatalog';

export type Vec3 = [number, number, number];

/** Build volume in cells. y = 0 is the bench surface. */
export const BOUNDS = { min: [-16, 0, -8] as Vec3, max: [16, 14, 8] as Vec3 };

/** Size of a part after quarter-turn rotations. */
export function dims(type: PartType, rot: Vec3): Vec3 {
  const v = new THREE.Vector3(...partDef(type).size).applyEuler(toEuler(rot));
  return [Math.round(Math.abs(v.x)), Math.round(Math.abs(v.y)), Math.round(Math.abs(v.z))];
}

export const toEuler = (rot: Vec3) =>
  new THREE.Euler((rot[0] * Math.PI) / 2, (rot[1] * Math.PI) / 2, (rot[2] * Math.PI) / 2, 'YZX');

export const inBounds = (pos: Vec3, size: Vec3) =>
  pos.every((p, i) => p >= BOUNDS.min[i] && p + size[i] <= BOUNDS.max[i]);

export const overlaps = (a: Vec3, as: Vec3, b: Vec3, bs: Vec3) =>
  a.every((p, i) => p < b[i] + bs[i] && b[i] < p + as[i]);

/** Face contact: separated on no axis and only edge-to-edge on none but one. */
export function touches(a: Vec3, as: Vec3, b: Vec3, bs: Vec3): boolean {
  let flush = 0;
  for (let i = 0; i < 3; i++) {
    const depth = Math.min(a[i] + as[i], b[i] + bs[i]) - Math.max(a[i], b[i]);
    if (depth < 0) return false;
    if (depth === 0) flush++;
  }
  return flush <= 1;
}

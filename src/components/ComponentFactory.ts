import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { InstanceSource } from '../graphics/blockInstancer';
import type { MaterialId, MaterialManager } from '../materials/MaterialManager';
import { partDef, type PartType } from './ComponentCatalog';

export const CELL = 0.25;

const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) =>
  new RoundedBoxGeometry(w * CELL, h * CELL, d * CELL, 2, 0.02).translate(x * CELL, y * CELL, z * CELL);

/** Cylinder along X (forward). */
const tube = (r: number, length: number, x = 0, y = 0, z = 0) =>
  new THREE.CylinderGeometry(r * CELL, r * CELL, length * CELL, 24)
    .rotateZ(Math.PI / 2)
    .translate(x * CELL, y * CELL, z * CELL)
    .toNonIndexed();

/** Returns [body, glow?, accent?] geometry lists, built only from primitives. */
function shapes(type: PartType): THREE.BufferGeometry[][] {
  switch (type) {
    case 'woodBlock':
      return [[box(2, 2, 2)]];
    case 'metalBlock':
      return [[box(1.96, 1.96, 1.96), box(1.4, 2, 1.4), box(2, 1.4, 1.4)]];
    case 'barrel':
      return [[tube(0.62, 5.6, -0.2), tube(0.95, 0.7, -2.65), tube(0.82, 0.6, 2.7)], [], [tube(0.66, 0.15, 2.1)]];
    case 'handle':
      return [[box(1.5, 3.4, 1.7, 0, -0.3), box(2, 0.6, 2, 0, 1.7), box(1.7, 0.4, 1.9, 0, -1.8)]];
    case 'plate':
      return [[box(4, 0.7, 2), tube(0.18, 4, 0, 0.3, 0.6), tube(0.18, 4, 0, 0.3, -0.6)]];
    case 'connector':
      return [[box(2, 0.5, 2, 0, -0.25), tube(0.3, 2, 0, 0.2)]];
    case 'mechanical':
      return [
        [box(4, 2.4, 1.6, 0, -0.3), box(3, 0.6, 1.2, 0, 1.2), tube(0.5, 3.8, 0, 0.5)],
        [],
        [box(0.3, 1.2, 2, -0.8, -0.3), box(0.3, 1.2, 2, 0.8, -0.3)],
      ];
    case 'energy':
      return [
        [box(0.6, 2, 2, -1.2), box(0.6, 2, 2, 1.2), box(3, 0.4, 2, 0, -0.8), box(3, 0.3, 0.8, 0, 0.85)],
        [tube(0.6, 1.8)],
      ];
    case 'knifeBlade':
      // Short blade with a tapered tip, a crossguard and a grip behind it.
      return [[box(2.6, 0.5, 1.2, 0.4), box(0.9, 0.3, 0.8, 2.1, -0.05), box(0.25, 1.2, 1.5, -0.95), box(1.2, 0.6, 1.0, -1.7)]];
    case 'machete':
      // Long single-edged blade, a grip and a tip that is slightly rounded.
      return [[box(4.6, 0.4, 1.2, 0.9), box(1.0, 0.3, 1.0, 3.5, -0.05), box(1.5, 0.7, 1.4, -1.85), box(0.5, 0.5, 1.6, -2.6)]];
    case 'chainsaw':
      // Bar and chain out front, a heavy body, and a rear handle.
      return [[box(3.4, 1.6, 1.6, -1.6), box(3.6, 0.3, 0.5, 1.9, 0.2), box(3.6, 0.15, 0.2, 1.9, 0.5), box(1.4, 0.4, 1.8, -3.3, 1.1)]];
    case 'magazine':
      // Box magazine with a ridged body and a follower cap.
      return [[box(0.9, 2.6, 1.6), box(1.1, 0.4, 1.8, 0, -1.4)]];
    case 'electricMagazine':
      // Box magazine with a charge cell on the side.
      return [[box(0.9, 2.6, 1.6), box(1.1, 0.4, 1.8, 0, -1.4), box(0.3, 1.2, 0.8, 0.6, 0.4)]];
    case 'miniGenerator':
      return [[box(2, 1.6, 1.8), box(0.6, 0.6, 0.6, 1.2, 0.5)]];
    case 'fuelTank':
      return [[box(2, 1.8, 2), box(0.8, 0.4, 0.8, 0, 1.1)]];
    case 'axeHead':
      // Flat blade with a bit at the front, and a short socket for the haft.
      return [[box(1.6, 2.4, 0.5, 0.5, 0.4), box(0.6, 1.8, 0.5, 1.4, 0.3), box(1.0, 0.8, 0.7, -0.6, -0.4)]];
  }
}

export class ComponentFactory {
  private geometries = new Map<PartType, THREE.BufferGeometry>();

  constructor(private materials: MaterialManager) {}

  /** key = "type|material|color", one instanced mesh per key. */
  source = (key: string): InstanceSource => {
    const [type, material, color] = key.split('|') as [PartType, MaterialId, string];
    const lists = shapes(type);
    let geometry = this.geometries.get(type);
    if (!geometry) {
      const merged = lists.filter((l) => l.length).map((l) => mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g))));
      geometry = mergeGeometries(merged, true);
      this.geometries.set(type, geometry);
    }
    const palette = [this.materials.get(material, color), this.materials.glow, this.materials.accent];
    return { geometry, material: palette.filter((_, i) => lists[i]?.length) };
  };

  create(type: PartType, material: MaterialId = partDef(type).material, color = '#ffffff'): THREE.Mesh {
    const s = this.source(`${type}|${material}|${color}`);
    return new THREE.Mesh(s.geometry, s.material);
  }
}

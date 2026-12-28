import * as THREE from 'three';
import type { PartType } from '../components/ComponentCatalog';
import { CELL, type ComponentFactory } from '../components/ComponentFactory';
import type { Builder } from './Builder';
import { BOUNDS, dims, type Vec3 } from './GridSystem';

/** Ghost preview and snapping of a part to the bench or to another part's face. */
export class PlacementSystem {
  readonly ghost = new THREE.Group();
  type: PartType | null = null;
  rot: Vec3 = [0, 0, 0];
  pos: Vec3 | null = null;
  valid = false;
  /** Snap step along free axes, in cells. */
  step = 1;
  moving: number | undefined;
  private material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false });

  constructor(private builder: Builder, private factory: ComponentFactory) {}

  start(type: PartType, moving?: number, rot: Vec3 = this.rot): void {
    this.stop();
    this.type = type;
    this.moving = moving;
    this.rot = [...rot];
    const mesh = this.factory.create(type);
    mesh.material = this.material;
    this.ghost.add(mesh);
    this.ghost.visible = false;
  }

  stop(): void {
    this.type = null;
    this.moving = undefined;
    this.pos = null;
    this.ghost.clear();
  }

  /** ray is in assembly space. */
  update(ray: THREE.Ray): void {
    if (!this.type) return;
    this.pos = this.find(ray);
    this.ghost.visible = !!this.pos;
    if (!this.pos) return;
    this.valid = this.builder.canPlace(this.type, this.pos, this.rot, this.moving);
    this.material.color.set(this.valid ? 0x00d4ff : 0xff3030);
    this.ghost.position.set(0, 0, 0);
    this.ghost.quaternion.identity();
    const mesh = this.ghost.children[0];
    this.builder.matrixOf({ type: this.type, pos: this.pos, rot: this.rot }).decompose(mesh.position, mesh.quaternion, mesh.scale);
  }

  private find(ray: THREE.Ray): Vec3 | null {
    const size = dims(this.type!, this.rot);
    const hit = new THREE.Vector3();
    let best: { point: THREE.Vector3; box: THREE.Box3 | null; dist: number } | null = null;

    for (const part of this.builder.parts) {
      if (part.id === this.moving) continue;
      const box = this.builder.boxOf(part);
      if (ray.intersectBox(box, hit)) {
        const dist = ray.origin.distanceTo(hit);
        if (!best || dist < best.dist) best = { point: hit.clone(), box, dist };
      }
    }
    if (ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) {
      const dist = ray.origin.distanceTo(hit);
      if (!best || dist < best.dist) best = { point: hit.clone(), box: null, dist };
    }
    if (!best) return null;

    const p = best.point.toArray().map((v) => v / CELL);
    const snap = (i: number) => {
      const v = Math.round((p[i] - size[i] / 2) / this.step) * this.step;
      return THREE.MathUtils.clamp(v, BOUNDS.min[i], BOUNDS.max[i] - size[i]);
    };
    const pos: Vec3 = [snap(0), snap(1), snap(2)];
    if (!best.box) {
      pos[1] = 0;
      return pos;
    }

    // Stick to the face of the box that was hit.
    const lo = best.box.min.toArray().map((v) => Math.round(v / CELL));
    const hi = best.box.max.toArray().map((v) => Math.round(v / CELL));
    let axis = 0;
    let high = false;
    let nearest = Infinity;
    for (let i = 0; i < 3; i++) {
      for (const [face, isHigh] of [[lo[i], false], [hi[i], true]] as const) {
        const d = Math.abs(p[i] - face);
        if (d < nearest) [nearest, axis, high] = [d, i, isHigh];
      }
    }
    pos[axis] = high ? hi[axis] : lo[axis] - size[axis];
    return pos;
  }
}

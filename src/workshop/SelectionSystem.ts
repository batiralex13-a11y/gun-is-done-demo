import * as THREE from 'three';
import type { Builder } from './Builder';

export class SelectionSystem {
  selected: number | null = null;
  readonly outline = new THREE.Box3Helper(new THREE.Box3(), 0xff6b1a);

  constructor(private builder: Builder) {
    this.outline.visible = false;
  }

  pick(ray: THREE.Ray): number | null {
    const hit = new THREE.Vector3();
    let best: number | null = null;
    let dist = Infinity;
    for (const part of this.builder.parts) {
      if (ray.intersectBox(this.builder.boxOf(part), hit) && ray.origin.distanceTo(hit) < dist) {
        dist = ray.origin.distanceTo(hit);
        best = part.id;
      }
    }
    return best;
  }

  select(id: number | null): void {
    this.selected = id;
    this.refresh();
  }

  refresh(): void {
    const part = this.selected === null ? undefined : this.builder.get(this.selected);
    if (!part) this.selected = null;
    this.outline.visible = !!part;
    if (part) this.outline.box.copy(this.builder.boxOf(part)).expandByScalar(0.015);
  }
}

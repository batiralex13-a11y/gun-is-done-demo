import * as THREE from 'three';
import type { Hittable } from '../physics/PhysicsManager';

export const RADIUS = 0.75;

/** A ringed target facing +Z, optionally sliding sideways. */
export class Target implements Hittable {
  readonly group = new THREE.Group();
  private down = 0;
  onHit: (points: number, at: THREE.Vector3) => void = () => {};

  constructor(
    private x: number,
    y: number,
    z: number,
    private sway = 0,
    private speed = 1,
  ) {
    const colors = [0x7d838c, 0xd4550f, 0x7d838c, 0xd4550f];
    colors.forEach((color, i) => {
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(RADIUS * (1 - i * 0.25), 40),
        new THREE.MeshStandardMaterial({ color, roughness: 0.6 }),
      );
      disc.position.z = i * 0.004;
      this.group.add(disc);
    });
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, y, 0.1), new THREE.MeshStandardMaterial({ color: 0x3a4049, metalness: 0.8, roughness: 0.4 }));
    post.position.set(0, -y / 2, -0.08);
    this.group.add(post);
    this.group.position.set(x, y, z);
  }

  reset(): void {
    this.down = 0;
    this.group.visible = true;
  }

  update(dt: number, time: number): void {
    this.group.position.x = this.x + Math.sin(time * this.speed) * this.sway;
    if (this.down > 0 && (this.down -= dt) <= 0) this.group.visible = true;
  }

  /** Where an aiming ray crosses this target, if it does. */
  pick(ray: THREE.Ray): THREE.Vector3 | null {
    if (!this.group.visible) return null;
    const c = this.group.position;
    const hit = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -c.z), new THREE.Vector3());
    return hit && hit.distanceTo(c) <= RADIUS ? hit : null;
  }

  test(a: THREE.Vector3, b: THREE.Vector3): boolean {
    const c = this.group.position;
    if (!this.group.visible || a.z < c.z || b.z > c.z) return false;
    const t = (a.z - c.z) / (a.z - b.z || 1);
    const off = Math.hypot(a.x + (b.x - a.x) * t - c.x, a.y + (b.y - a.y) * t - c.y);
    if (off > RADIUS) return false;
    const ring = 4 - Math.min(3, Math.floor((off / RADIUS) * 4));
    this.onHit(Math.round(ring * 10 * (-c.z / 8)), c.clone());
    this.group.visible = false;
    this.down = 1.2;
    return true;
  }
}

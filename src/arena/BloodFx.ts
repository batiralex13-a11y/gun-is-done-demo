import * as THREE from 'three';

interface Drop {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  landed: boolean;
  age: number;
}

interface Pool {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
}

interface Gib {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  radius: number;
  age: number;
}

const MAX_GIBS = 24;
const GIB_LIFE = 30;
const MAX_DROPS = 240;
const MAX_POOLS = 40;
const POOL_LIFE = 14;
const DROP_LIFE = 3;

const rand = (a: number, b: number): number => a + Math.random() * (b - a);

/**
 * Blood for hits and deaths: droplets spray out, fall and splash, and leave a dark pool on the ground
 * that dries and fades. Object counts are capped, and everything is removed by clear().
 */
export class BloodFx {
  private drops: Drop[] = [];
  private gibs: Gib[] = [];
  private pools: Pool[] = [];
  private dropGeometry = new THREE.SphereGeometry(0.035, 6, 4);
  private dropMaterial = new THREE.MeshBasicMaterial({ color: 0x7a0a0a });
  private poolGeometry = new THREE.CircleGeometry(0.5, 16);

  constructor(private scene: THREE.Scene) {}

  /** Sprays drops from a point. `strength` scales speed and count; a kill passes a bigger one and also leaves a pool. */
  burst(at: THREE.Vector3, count: number, strength: number, pool: boolean): void {
    for (let i = 0; i < count && this.drops.length < MAX_DROPS; i++) {
      const mesh = new THREE.Mesh(this.dropGeometry, this.dropMaterial);
      mesh.position.copy(at).add(new THREE.Vector3(rand(-0.08, 0.08), rand(-0.05, 0.1), rand(-0.08, 0.08)));
      mesh.scale.setScalar(rand(0.6, 1.4));
      this.scene.add(mesh);
      const velocity = new THREE.Vector3(rand(-1, 1), rand(0.4, 1.6), rand(-1, 1)).multiplyScalar(strength * 1.8);
      this.drops.push({ mesh, velocity, landed: false, age: 0 });
    }
    if (pool) this.addPool(at.x, at.z, 0.6 + 0.25 * strength);
  }

  /** A severed body part: it flies off, tumbles, leaves a blood trail and comes to rest on the ground. */
  gib(at: THREE.Vector3, velocity: THREE.Vector3, kind: 'head' | 'limb', size: number, color: number): void {
    if (this.gibs.length >= MAX_GIBS) {
      const old = this.gibs.shift();
      if (old) this.scene.remove(old.mesh);
    }
    const geometry = kind === 'head' ? new THREE.SphereGeometry(0.13 * size, 12, 10) : new THREE.CapsuleGeometry(0.06 * size, 0.5 * size, 4, 8);
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.8, emissive: 0x2a0303 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(at);
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.gibs.push({ mesh, velocity: velocity.clone(), spin: new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)), radius: kind === 'head' ? 0.13 * size : 0.06 * size, age: 0 });
  }

  private addPool(x: number, z: number, size: number): void {
    if (this.pools.length >= MAX_POOLS) {
      const old = this.pools.shift();
      if (old) this.removePool(old);
    }
    const material = new THREE.MeshBasicMaterial({ color: 0x3a0606, transparent: true, opacity: 0.9, depthWrite: false });
    const mesh = new THREE.Mesh(this.poolGeometry, material);
    mesh.rotation.set(-Math.PI / 2, 0, rand(0, Math.PI * 2));
    mesh.position.set(x, 0.012, z);
    mesh.scale.set(size * rand(0.8, 1.2), size * rand(0.8, 1.2), 1);
    this.scene.add(mesh);
    this.pools.push({ mesh, material, age: 0 });
  }

  update(dt: number): void {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += dt;
      if (!d.landed) {
        d.velocity.y -= 9.8 * dt;
        d.mesh.position.addScaledVector(d.velocity, dt);
        if (d.mesh.position.y <= 0.02) {
          // A splash: a small pool beside the landing point, and the drop stops.
          d.mesh.position.y = 0.02;
          d.landed = true;
          if (Math.random() < 0.35 && this.pools.length < MAX_POOLS) this.addPool(d.mesh.position.x, d.mesh.position.z, 0.15);
        }
      }
      if (d.age > DROP_LIFE || (d.landed && d.age > 1.2)) {
        this.scene.remove(d.mesh);
        this.drops.splice(i, 1);
      }
    }
    for (let i = this.gibs.length - 1; i >= 0; i--) {
      const g = this.gibs[i];
      g.age += dt;
      g.velocity.y -= 9.8 * dt;
      g.mesh.position.addScaledVector(g.velocity, dt);
      const speed = g.velocity.length();
      if (g.mesh.position.y <= g.radius) {
        g.mesh.position.y = g.radius;
        g.velocity.y = Math.abs(g.velocity.y) > 1 ? -g.velocity.y * 0.35 : 0;
        g.velocity.x *= 0.6;
        g.velocity.z *= 0.6;
        g.spin.multiplyScalar(0.6);
        if (speed > 2 && this.pools.length < MAX_POOLS) this.addPool(g.mesh.position.x, g.mesh.position.z, 0.2);
      }
      g.mesh.rotation.x += g.spin.x * dt;
      g.mesh.rotation.y += g.spin.y * dt;
      g.mesh.rotation.z += g.spin.z * dt;
      // A blood trail while it is still moving fast.
      if (speed > 3 && Math.random() < 0.6) this.burst(g.mesh.position, 1, 0.25, false);
      if (g.age > GIB_LIFE) {
        this.scene.remove(g.mesh);
        this.gibs.splice(i, 1);
      }
    }
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const p = this.pools[i];
      p.age += dt;
      // Fresh blood is dark and wet; it dries and fades out over its lifetime.
      p.material.opacity = Math.max(0, 0.9 * (1 - Math.max(0, p.age - POOL_LIFE * 0.5) / (POOL_LIFE * 0.5)));
      if (p.age > POOL_LIFE) {
        this.removePool(p);
        this.pools.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const g of this.gibs) this.scene.remove(g.mesh);
    this.gibs = [];
    for (const d of this.drops) this.scene.remove(d.mesh);
    for (const p of this.pools) this.removePool(p);
    this.drops = [];
    this.pools = [];
  }

  private removePool(p: Pool): void {
    this.scene.remove(p.mesh);
    p.material.dispose();
  }
}

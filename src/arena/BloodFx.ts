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

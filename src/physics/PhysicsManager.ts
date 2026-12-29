import * as THREE from 'three';

export interface Hittable {
  /** Returns true when the segment from a to b hits it. */
  test(a: THREE.Vector3, b: THREE.Vector3): boolean;
}

interface Projectile {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
}

interface Spark {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
}

/** Arcade energy bolts and sparks. Deliberately abstract, not ballistics. */
export class PhysicsManager {
  private bolts: Projectile[] = [];
  private sparks: Spark[] = [];
  private boltGeometry = new THREE.SphereGeometry(0.09, 12, 8);
  private sparkGeometry = new THREE.BoxGeometry(0.06, 0.06, 0.06);
  private boltMaterial = new THREE.MeshStandardMaterial({ color: 0, emissive: 0x00d4ff, emissiveIntensity: 5 });
  private sparkMaterial = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xff8a30, emissiveIntensity: 4 });

  constructor(private scene: THREE.Scene) {}

  /** Called for every bolt that expires or reaches the back wall without a hit. */
  onMiss: () => void = () => {};

  get activeBolts(): number {
    return this.bolts.length;
  }

  fire(origin: THREE.Vector3, direction: THREE.Vector3, speed: number): void {
    const mesh = new THREE.Mesh(this.boltGeometry, this.boltMaterial);
    mesh.position.copy(origin);
    mesh.scale.z = 3;
    mesh.lookAt(origin.clone().add(direction));
    this.scene.add(mesh);
    this.bolts.push({ mesh, velocity: direction.clone().normalize().multiplyScalar(speed), life: 2 });
  }

  update(dt: number, targets: Hittable[]): void {
    this.bolts = this.bolts.filter((bolt) => {
      const from = bolt.mesh.position.clone();
      bolt.mesh.position.addScaledVector(bolt.velocity, dt);
      bolt.life -= dt;
      const hit = targets.some((t) => t.test(from, bolt.mesh.position));
      if (hit) this.burst(bolt.mesh.position);
      const alive = !hit && bolt.life > 0 && bolt.mesh.position.z > -25.8 && bolt.mesh.position.y > 0;
      if (!alive && !hit) this.onMiss();
      if (!alive) this.scene.remove(bolt.mesh);
      return alive;
    });
    this.sparks = this.sparks.filter((s) => {
      s.velocity.y -= 9 * dt;
      s.mesh.position.addScaledVector(s.velocity, dt);
      s.life -= dt;
      if (s.life <= 0) this.scene.remove(s.mesh);
      return s.life > 0;
    });
  }

  clear(): void {
    for (const item of [...this.bolts, ...this.sparks]) this.scene.remove(item.mesh);
    this.bolts = [];
    this.sparks = [];
  }

  private burst(at: THREE.Vector3): void {
    for (let i = 0; i < 14; i++) {
      const mesh = new THREE.Mesh(this.sparkGeometry, this.sparkMaterial);
      mesh.position.copy(at);
      const velocity = new THREE.Vector3().randomDirection().multiplyScalar(2 + Math.random() * 3);
      this.scene.add(mesh);
      this.sparks.push({ mesh, velocity, life: 0.25 + Math.random() * 0.3 });
    }
  }
}

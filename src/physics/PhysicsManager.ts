import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
}

/** Arcade energy bolts and sparks. Deliberately abstract, not ballistics. */
export class PhysicsManager {
  private bolts: Particle[] = [];
  private sparks: Particle[] = [];
  private boltGeometry = new THREE.SphereGeometry(0.06, 10, 8);
  private sparkGeometry = new THREE.BoxGeometry(0.05, 0.05, 0.05);
  private boltMaterial: THREE.MeshStandardMaterial;
  private sparkMaterial: THREE.MeshStandardMaterial;

  constructor(private scene: THREE.Scene, color = 0x00d4ff) {
    this.boltMaterial = new THREE.MeshStandardMaterial({ color: 0, emissive: color, emissiveIntensity: 5 });
    this.sparkMaterial = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xff8a30, emissiveIntensity: 4 });
  }

  get activeBolts(): number {
    return this.bolts.length;
  }

  fire(origin: THREE.Vector3, direction: THREE.Vector3, speed: number): void {
    const mesh = new THREE.Mesh(this.boltGeometry, this.boltMaterial);
    mesh.position.copy(origin);
    mesh.scale.z = 4;
    mesh.lookAt(origin.clone().add(direction));
    this.scene.add(mesh);
    this.bolts.push({ mesh, velocity: direction.clone().normalize().multiplyScalar(speed), life: 2 });
  }

  /** hit: the bolt struck something that counts; blocked: it struck scenery. */
  update(
    dt: number,
    hit: (a: THREE.Vector3, b: THREE.Vector3) => boolean,
    blocked: (a: THREE.Vector3, b: THREE.Vector3) => boolean,
    miss: () => void = () => {},
  ): void {
    this.bolts = this.bolts.filter((bolt) => {
      const from = bolt.mesh.position.clone();
      const to = bolt.mesh.position.addScaledVector(bolt.velocity, dt);
      bolt.life -= dt;
      // Scenery first only if the bolt cannot reach a target before it.
      const wall = blocked(from, to);
      const struck = !wall && hit(from, to);
      const alive = !wall && !struck && bolt.life > 0;
      if (wall || struck) this.burst(to, struck ? 14 : 6);
      if (!alive) {
        this.scene.remove(bolt.mesh);
        if (!struck) miss();
      }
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

  burst(at: THREE.Vector3, count = 14): void {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.sparkGeometry, this.sparkMaterial);
      mesh.position.copy(at);
      const velocity = new THREE.Vector3().randomDirection().multiplyScalar(1.5 + Math.random() * 3);
      this.scene.add(mesh);
      this.sparks.push({ mesh, velocity, life: 0.2 + Math.random() * 0.3 });
    }
  }

  clear(): void {
    for (const item of [...this.bolts, ...this.sparks]) this.scene.remove(item.mesh);
    this.bolts = [];
    this.sparks = [];
  }
}

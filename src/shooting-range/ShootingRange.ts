import * as THREE from 'three';
import { BlockInstancer } from '../graphics/blockInstancer';
import { createPbrMaterial } from '../graphics/pbrTextures';
import { createReflectiveFloor } from '../graphics/reflectiveFloor';
import type { ComponentFactory } from '../components/ComponentFactory';
import { PhysicsManager } from '../physics/PhysicsManager';
import type { Builder, Stats } from '../workshop/Builder';
import { Target } from './Target';

export const DURATION = 30;

export interface Result {
  score: number;
  shots: number;
  hits: number;
  accuracy: number;
}

export class ShootingRange {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
  readonly floor = createReflectiveFloor(60, 1024);
  running = false;
  firing = false;
  timeLeft = DURATION;
  score = 0;
  shots = 0;
  hits = 0;
  onFinish: (result: Result) => void = () => {};

  private physics = new PhysicsManager(this.scene);
  private instancer: BlockInstancer;
  private mount = new THREE.Group();
  private weapon = new THREE.Group();
  private muzzle = new THREE.Object3D();
  private flash = new THREE.PointLight(0x00d4ff, 0, 6);
  private aim = new THREE.Vector3(0, 1.8, -12);
  private cooldown = 0;
  private recoil = 0;
  private stats!: Stats;
  private targets = [
    new Target(-3, 1.6, -9),
    new Target(3, 2.2, -11),
    new Target(0, 1.5, -14, 4, 0.9),
    new Target(-5, 2.6, -18, 2, 1.6),
    new Target(4, 3, -22, 4, 1.2),
  ];

  constructor(factory: ComponentFactory) {
    this.instancer = new BlockInstancer(factory.source);
    this.scene.background = new THREE.Color(0x0b0e13);
    this.scene.fog = new THREE.Fog(0x0b0e13, 20, 45);
    this.camera.position.set(0, 2.4, 3.2);
    this.camera.lookAt(0, 1.7, -8);

    const sun = new THREE.DirectionalLight(0xffffff, 1.1);
    sun.position.set(3, 8, 4);
    this.scene.add(this.floor, sun, new THREE.HemisphereLight(0xaac4e0, 0x202020, 0.5));

    const wall = createPbrMaterial('polymer');
    wall.color.set(0x8a93a3);
    const back = new THREE.Mesh(new THREE.BoxGeometry(24, 8, 0.3), wall);
    back.position.set(0, 4, -26);
    this.scene.add(back);
    for (const x of [-8, 8]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 30), new THREE.MeshStandardMaterial({ color: 0, emissive: x < 0 ? 0xff6b1a : 0x00d4ff, emissiveIntensity: 2.5 }));
      strip.position.set(x, 0.1, -11);
      this.scene.add(strip);
    }
    for (const t of this.targets) {
      t.onHit = (points) => {
        this.hits++;
        this.score += points;
      };
      this.scene.add(t.group);
    }
    this.weapon.add(this.instancer.group, this.muzzle);
    this.muzzle.add(this.flash);
    this.mount.add(this.weapon);
    this.mount.position.set(0.55, 1.55, 1);
    this.scene.add(this.mount);
  }

  /** Copies the construction onto the firing mount and waits for start(). */
  prepare(builder: Builder): void {
    this.stats = builder.stats();
    this.instancer.rebuild(builder.parts.map((p) => ({ type: `${p.type}|${p.material}|${p.color}`, matrix: builder.matrixOf(p) })));

    const bounds = builder.parts.reduce((box, p) => box.union(builder.boxOf(p)), new THREE.Box3());
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const scale = Math.min(1, 1.8 / Math.max(size.x, size.y, size.z));

    // Bolts leave from the front end (+X) of the foremost barrel.
    const barrels = builder.parts.filter((p) => p.type === 'barrel').map((p) => builder.boxOf(p));
    const front = barrels.sort((a, b) => b.max.x - a.max.x)[0];
    const tip = front.getCenter(new THREE.Vector3()).setX(front.max.x);

    this.instancer.group.position.copy(center).negate();
    this.muzzle.position.copy(tip).sub(center);
    this.weapon.scale.setScalar(scale);
    this.weapon.rotation.y = Math.PI / 2; // +X forward becomes -Z
    this.reset();
  }

  reset(): void {
    this.running = this.firing = false;
    this.timeLeft = DURATION;
    this.score = this.shots = this.hits = 0;
    this.cooldown = this.recoil = 0;
    this.flash.intensity = 0;
    this.physics.clear();
    for (const t of this.targets) t.reset();
  }

  start(): void {
    this.reset();
    this.running = true;
  }

  aimAt(ray: THREE.Ray): void {
    ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 14), this.aim);
  }

  update(dt: number, time: number): void {
    for (const t of this.targets) t.update(dt, time);
    this.mount.lookAt(this.mount.position.clone().multiplyScalar(2).sub(this.aim));
    this.cooldown -= dt;
    this.recoil = Math.max(0, this.recoil - dt * 4);
    this.weapon.position.z = this.recoil * 0.25 * (1 - this.stats.stability / 130);
    this.flash.intensity = Math.max(0, this.flash.intensity - dt * 150);

    if (this.running) {
      if (this.firing && this.cooldown <= 0) this.shoot();
      this.timeLeft = Math.max(0, this.timeLeft - dt);
    }
    this.physics.update(dt, this.targets);
    if (this.running && this.timeLeft === 0 && this.physics.activeBolts === 0) {
      this.running = false;
      const accuracy = this.shots ? Math.round((this.hits / this.shots) * 100) : 0;
      this.onFinish({ score: this.score, shots: this.shots, hits: this.hits, accuracy });
    }
    if (this.timeLeft === 0) this.firing = false;
  }

  private shoot(): void {
    this.cooldown = 1 / this.stats.fireRate;
    this.shots++;
    this.recoil = 1;
    this.flash.intensity = 25;
    this.scene.updateMatrixWorld(true);
    const origin = this.muzzle.getWorldPosition(new THREE.Vector3());
    const spread = (100 - this.stats.accuracy) / 100;
    const direction = this.aim.clone()
      .add(new THREE.Vector3().randomDirection().multiplyScalar(spread * 0.8))
      .sub(origin)
      .normalize();
    this.physics.fire(origin, direction, 25 + this.stats.power * 0.4);
  }
}

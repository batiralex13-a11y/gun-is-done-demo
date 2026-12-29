import * as THREE from 'three';
import { BlockInstancer } from '../graphics/blockInstancer';
import { createPbrMaterial } from '../graphics/pbrTextures';
import { createReflectiveFloor } from '../graphics/reflectiveFloor';
import type { ComponentFactory } from '../components/ComponentFactory';
import { PhysicsManager } from '../physics/PhysicsManager';
import type { Builder, Stats } from '../workshop/Builder';
import { toEuler } from '../workshop/GridSystem';
import { Shooter } from './Shooter';
import { Target } from './Target';

export const DURATION = 30;

function readBest(): number {
  try {
    return Number(localStorage.getItem('gid.best')) || 0;
  } catch {
    return 0;
  }
}

export interface Result {
  score: number;
  shots: number;
  hits: number;
  accuracy: number;
  bestCombo: number;
  record: boolean;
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
  combo = 0;
  bestCombo = 0;
  best = readBest();
  /** -1 left, 1 right, set from the keyboard. */
  strafe = 0;
  onShot: () => void = () => {};
  onHit: (points: number, combo: number, at: THREE.Vector3) => void = () => {};
  onFinish: (result: Result) => void = () => {};

  private physics = new PhysicsManager(this.scene);
  private instancer: BlockInstancer;
  private mount = new THREE.Group();
  private weapon = new THREE.Group();
  private muzzle = new THREE.Object3D();
  private shooter = new Shooter();
  private rightGrip = new THREE.Object3D();
  private leftGrip = new THREE.Object3D();
  private shooterX = -1.15;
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
    // Third person, behind the right shoulder: the shooter stands left of the view's centre.
    this.camera.position.set(0, 2.75, 6.2);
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
      t.onHit = (points, at) => {
        this.hits++;
        this.combo++;
        this.bestCombo = Math.max(this.bestCombo, this.combo);
        const gained = points * Math.min(5, this.combo);
        this.score += gained;
        this.onHit(gained, this.combo, at);
      };
      this.scene.add(t.group);
    }
    this.physics.onMiss = () => (this.combo = 0);
    this.weapon.add(this.instancer.group, this.muzzle);
    this.muzzle.add(this.flash);
    this.mount.add(this.weapon);
    this.mount.add(this.rightGrip, this.leftGrip);
    this.scene.add(this.mount, this.shooter.group);
  }

  /** Copies the construction onto the firing mount and waits for start(). */
  prepare(builder: Builder): void {
    this.stats = builder.stats();
    this.instancer.rebuild(builder.parts.map((p) => ({ type: `${p.type}|${p.material}|${p.color}`, matrix: builder.matrixOf(p) })));

    const bounds = builder.parts.reduce((box, p) => box.union(builder.boxOf(p)), new THREE.Box3());
    const center = bounds.getCenter(new THREE.Vector3());

    // The weapon is turned so that its foremost barrel points down range, however it was built.
    const barrels = builder.parts.filter((p) => p.type === 'barrel').map((p) => {
      const axis = new THREE.Vector3(1, 0, 0).applyEuler(toEuler(p.rot)).round();
      const box = builder.boxOf(p);
      const size = box.getSize(new THREE.Vector3());
      const tip = box.getCenter(new THREE.Vector3()).addScaledVector(axis, Math.abs(size.dot(axis)) / 2);
      return { axis, tip };
    });
    const front = barrels.sort((a, b) => b.tip.dot(b.axis) - a.tip.dot(a.axis))[0];
    const turn = new THREE.Quaternion().setFromUnitVectors(front.axis, new THREE.Vector3(0, 0, -1));

    const rotated = bounds.clone().translate(center.clone().negate()).applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(turn));
    const size = rotated.getSize(new THREE.Vector3());
    const scale = Math.min(0.55, 1.15 / Math.max(size.x, size.y, size.z));

    this.instancer.group.position.copy(center).negate();
    this.muzzle.position.copy(front.tip).sub(center);
    this.weapon.quaternion.copy(turn);
    this.weapon.scale.setScalar(scale);

    // Right hand on the first handle if there is one, otherwise under the rear; left hand forward.
    const handle = builder.parts.find((p) => p.type === 'handle');
    if (handle) {
      this.rightGrip.position.copy(builder.boxOf(handle).getCenter(new THREE.Vector3())).sub(center).applyQuaternion(turn).multiplyScalar(scale);
    } else {
      this.rightGrip.position.set(0, (-size.y / 2) * scale, (size.z / 4) * scale);
    }
    this.leftGrip.position.set(-0.06, (-size.y / 6) * scale, (-size.z / 5) * scale);
    this.reset();
  }

  reset(): void {
    this.running = this.firing = false;
    this.timeLeft = DURATION;
    this.score = this.shots = this.hits = this.combo = this.bestCombo = 0;
    this.strafe = 0;
    this.cooldown = this.recoil = 0;
    this.flash.intensity = 0;
    this.physics.clear();
    for (const t of this.targets) t.reset();
  }

  start(): void {
    this.reset();
    this.running = true;
  }

  /** Aims at the target under the cursor, or at a point far down range. */
  aimAt(ray: THREE.Ray): void {
    for (const t of this.targets) {
      const hit = t.pick(ray);
      if (hit) {
        this.aim.copy(hit);
        return;
      }
    }
    ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 14), this.aim);
  }

  update(dt: number, time: number): void {
    for (const t of this.targets) t.update(dt, time);
    this.cooldown -= dt;
    this.recoil = Math.max(0, this.recoil - dt * 4);
    this.flash.intensity = Math.max(0, this.flash.intensity - dt * 150);
    this.pose(dt);

    if (this.running) {
      if (this.firing && this.cooldown <= 0) this.shoot();
      this.timeLeft = Math.max(0, this.timeLeft - dt);
    }
    this.physics.update(dt, this.targets);
    if (this.running && this.timeLeft === 0 && this.physics.activeBolts === 0) {
      this.running = false;
      const accuracy = this.shots ? Math.round((this.hits / this.shots) * 100) : 0;
      const record = this.score > this.best;
      if (record) {
        this.best = this.score;
        try {
          localStorage.setItem('gid.best', String(this.best));
        } catch {
          /* storage blocked */
        }
      }
      this.onFinish({ score: this.score, shots: this.shots, hits: this.hits, accuracy, bestCombo: this.bestCombo, record });
    }
    if (this.timeLeft === 0) this.firing = false;
  }

  private pose(dt: number): void {
    this.shooterX = THREE.MathUtils.clamp(this.shooterX + this.strafe * dt * 2.5, -2.6, 0.4);
    this.camera.position.x = this.shooterX + 1.15;
    this.shooter.group.position.set(this.shooterX, 0, 2.3);
    const yaw = THREE.MathUtils.clamp(Math.atan2(this.shooterX - this.aim.x, 2.3 - this.aim.z), -0.8, 0.8);
    const kick = this.recoil * 0.12 * (1 - this.stats.stability / 130);
    this.mount.position.set(this.shooterX + 0.2, 1.33, 1.75 + kick);
    // Object3D.lookAt turns +Z to the point, so look away from the aim to send -Z at it.
    this.mount.lookAt(this.mount.position.clone().multiplyScalar(2).sub(this.aim));
    this.mount.updateMatrixWorld(true);
    this.shooter.pose(yaw, this.rightGrip.getWorldPosition(new THREE.Vector3()), this.leftGrip.getWorldPosition(new THREE.Vector3()));
  }

  private shoot(): void {
    this.cooldown = 1 / this.stats.fireRate;
    this.shots++;
    this.recoil = 1;
    this.flash.intensity = 25;
    this.onShot();
    this.scene.updateMatrixWorld(true);
    const origin = this.muzzle.getWorldPosition(new THREE.Vector3());
    const spread = (100 - this.stats.accuracy) / 100;
    const direction = this.aim.clone()
      .add(new THREE.Vector3().randomDirection().multiplyScalar(spread * 0.45))
      .sub(origin)
      .normalize();
    this.physics.fire(origin, direction, 25 + this.stats.power * 0.4);
  }
}

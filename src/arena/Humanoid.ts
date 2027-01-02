import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type Look = 'zombie' | 'runner' | 'brute' | 'bot';

/** What the arena needs from a zombie body. Implemented by Humanoid and GlbZombie. */
export interface Body {
  readonly group: THREE.Group;
  readonly scale: number;
  readonly dead: boolean;
  readonly gone: boolean;
  hurt(): void;
  /** Starts a visible attack swing, if the figure has one. */
  swipe?(): void;
  die(): void;
  update(dt: number, moving: boolean, attacking: boolean): void;
  /** Hit zones in world space (head, torso, arms, legs). When present, shots are tested against these. */
  limbs?(): LimbZone[];
  /** Removes a body part and returns where it was, or null when the figure cannot lose it. */
  sever?(part: Part): THREE.Vector3 | null;
  /** Drops the figure to the ground to crawl (both legs gone). */
  crawl?(): void;
}

export type Part = 'head' | 'armL' | 'armR' | 'legL' | 'legR';
export interface LimbZone {
  part: Part | 'torso';
  pos: THREE.Vector3;
  radius: number;
}

const capsule = (r: number, length: number, drop = 0) => new THREE.CapsuleGeometry(r, length, 4, 10).translate(0, -drop, 0);
const rounded = (w: number, h: number, d: number, r = 0.06) => new RoundedBoxGeometry(w, h, d, 3, r);
const ball = (r: number) => new THREE.SphereGeometry(r, 16, 12);

const G = {
  chest: rounded(0.52, 0.44, 0.3, 0.13),
  belly: rounded(0.36, 0.3, 0.22, 0.09),
  hips: rounded(0.4, 0.2, 0.26, 0.08),
  neck: capsule(0.07, 0.08),
  skull: ball(0.17).scale(0.95, 1.08, 1),
  jaw: rounded(0.19, 0.08, 0.17, 0.03),
  mouth: rounded(0.13, 0.05, 0.03, 0.01),
  teeth: new THREE.BoxGeometry(0.12, 0.018, 0.02),
  socket: ball(0.045),
  eye: ball(0.022),
  upperArm: capsule(0.075, 0.24, 0.17),
  foreArm: capsule(0.058, 0.26, 0.17),
  hand: rounded(0.09, 0.12, 0.06, 0.025),
  finger: capsule(0.013, 0.08, 0.05),
  thigh: capsule(0.1, 0.28, 0.2),
  shin: capsule(0.072, 0.3, 0.2),
  foot: rounded(0.15, 0.1, 0.3, 0.04),
  rag: new THREE.BoxGeometry(0.13, 0.22, 0.015),
  wound: ball(0.07).scale(1, 1.3, 0.35),
  rib: new THREE.BoxGeometry(0.17, 0.018, 0.02),
  hair: ball(0.05).scale(1, 0.6, 1.4),
  stump: ball(0.06),
  gun: new THREE.BoxGeometry(0.12, 0.14, 0.75),
};

const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

interface Limb {
  root: THREE.Group;
  joint: THREE.Group;
}

/** A person built from rounded parts. Zombies are hunched, torn and each a little different. Faces +Z. */
export class Humanoid implements Body {
  readonly group = new THREE.Group();
  readonly scale: number;
  private body = new THREE.Group();
  private upper = new THREE.Group();
  private head = new THREE.Group();
  private jaw = new THREE.Group();
  private arms: Limb[] = [];
  private legs: Limb[] = [];
  private materials: THREE.MeshStandardMaterial[] = [];
  private flinch = 0;
  private dying = 0;
  private phase = Math.random() * 6;
  private zombie: boolean;
  private hunch: number;
  private tilt = (Math.random() - 0.5) * 0.5;
  private limp = 0.5 + Math.random() * 0.5;

  constructor(look: Look) {
    this.zombie = look !== 'bot';
    this.scale = look === 'brute' ? 1.35 : look === 'runner' ? 0.92 : 0.95 + Math.random() * 0.1;
    this.hunch = !this.zombie ? 0 : look === 'runner' ? 0.55 : 0.28 + Math.random() * 0.15;

    const make = (color: number, roughness = 0.85) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness });
      this.materials.push(m);
      return m;
    };
    const skin = make(this.zombie ? pick([0x8a9178, 0x7d8a74, 0x9a8f82, 0x6f7f6a]) : 0x9aa4b2, this.zombie ? 0.65 : 0.4);
    const shirt = make(this.zombie ? pick([0x4b4a3f, 0x5a3b36, 0x33465a, 0x6b6257, 0x3f4f3a]) : 0xb4420f);
    const pants = make(this.zombie ? pick([0x2c3038, 0x3b3428, 0x22252b]) : 0x30353e);
    const dark = make(0x1a1210, 0.9);
    const blood = make(0x4a0d0a, 0.35);
    const bone = make(0xc9c0a4, 0.6);
    const eyes = new THREE.MeshStandardMaterial({ color: 0, emissive: this.zombie ? pick([0xffe6a0, 0xff5030, 0xd8f0ff]) : 0x00d4ff, emissiveIntensity: 2 });

    const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const pivot = (parent: THREE.Object3D, x: number, y: number, z = 0) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      parent.add(g);
      return g;
    };

    // Hips and legs.
    add(this.body, G.hips, pants, 0, 0.92);
    for (const side of [-1, 1]) {
      const root = pivot(this.body, side * 0.12, 0.9);
      add(root, G.thigh, pants);
      const joint = pivot(root, 0, -0.42);
      add(joint, G.shin, this.zombie && Math.random() < 0.25 ? skin : pants);
      add(joint, G.foot, dark, 0, -0.44, 0.06);
      this.legs.push({ root, joint });
    }

    // Upper body bends at the waist.
    this.upper.position.y = 0.98;
    this.body.add(this.upper);
    add(this.upper, G.belly, this.zombie ? skin : shirt, 0, 0.09);
    add(this.upper, G.chest, shirt, 0, 0.38);
    add(this.upper, G.neck, skin, 0, 0.64, 0.02);

    this.head.position.set(0, 0.78, 0.04);
    this.upper.add(this.head);
    add(this.head, G.skull, skin);
    this.jaw.position.set(0, -0.09, 0.05);
    this.head.add(this.jaw);
    add(this.jaw, G.jaw, skin, 0, -0.06, 0.04);
    for (const x of [-0.065, 0.065]) {
      add(this.head, G.socket, dark, x, 0.02, 0.135);
      add(this.head, G.eye, eyes, x, 0.02, 0.172);
    }

    // Arms.
    const lost = this.zombie && look !== 'brute' && Math.random() < 0.15 ? pick([0, 1]) : -1;
    [-1, 1].forEach((side, i) => {
      const root = pivot(this.upper, side * 0.32, 0.52);
      add(root, G.upperArm, this.zombie && Math.random() < 0.5 ? skin : shirt);
      const joint = pivot(root, 0, -0.34);
      if (i === lost) {
        add(joint, G.stump, blood);
      } else {
        add(joint, G.foreArm, skin);
        add(joint, G.hand, skin, 0, -0.38);
        if (this.zombie) {
          for (const x of [-0.028, 0, 0.028]) add(joint, G.finger, skin, x, -0.43, 0.015).rotation.x = -0.35;
        }
      }
      this.arms.push({ root, joint });
    });

    if (this.zombie) {
      add(this.head, G.mouth, dark, 0, -0.085, 0.15);
      add(this.head, G.teeth, bone, 0, -0.07, 0.17);
      add(this.jaw, G.teeth, bone, 0, -0.025, 0.12);
      for (let i = 0; i < 6; i++) {
        const hair = add(this.head, G.hair, dark, (Math.random() - 0.5) * 0.22, 0.14 + Math.random() * 0.04, (Math.random() - 0.7) * 0.18);
        hair.rotation.y = Math.random() * 3;
        hair.visible = Math.random() < 0.7;
      }
      // Torn shirt tails, wounds and exposed ribs.
      for (let i = 0; i < 5; i++) {
        const rag = add(this.upper, G.rag, shirt, -0.18 + i * 0.09, 0.08 + Math.random() * 0.07, i % 2 ? 0.14 : -0.14);
        rag.rotation.z = (Math.random() - 0.5) * 0.7;
      }
      const side = pick([-1, 1]);
      add(this.upper, G.wound, blood, side * 0.12, 0.36, 0.14);
      for (let i = 0; i < 3; i++) add(this.upper, G.rib, bone, side * 0.12, 0.31 + i * 0.05, 0.172);
      add(this.upper, G.wound, blood, -side * 0.1, 0.1, 0.11);
      add(this.head, G.wound, blood, side * 0.11, 0.06, 0.12).scale.setScalar(0.6);
    } else {
      add(this.upper, G.gun, dark, 0.22, 0.28, 0.45);
    }

    if (look === 'brute') {
      this.upper.scale.set(1.3, 1.1, 1.25);
      this.head.scale.setScalar(0.72);
    }
    this.group.add(this.body);
    this.group.scale.setScalar(this.scale);
    this.update(0, false, false);
  }

  get dead(): boolean {
    return this.dying > 0;
  }

  /** True once the death animation has finished. */
  get gone(): boolean {
    return this.dying > 2.2;
  }

  hurt(): void {
    this.flinch = 1;
  }

  die(): void {
    this.dying = Math.max(this.dying, 0.001);
  }

  update(dt: number, moving: boolean, attacking: boolean): void {
    this.flinch = Math.max(0, this.flinch - dt * 5);
    for (const m of this.materials) m.emissive.setRGB(this.flinch * 0.8, this.flinch * 0.08, this.flinch * 0.04);

    if (this.dying > 0) {
      this.dying += dt;
      const fall = Math.min(1, this.dying / 0.7);
      this.body.rotation.x = (-Math.PI / 2) * fall * fall;
      this.body.position.y = 0.2 * fall - Math.max(0, this.dying - 1.5) * 0.8;
      this.upper.rotation.x = this.hunch * (1 - fall);
      this.jaw.rotation.x = 0.6 * fall;
      this.arms.forEach((a, i) => a.root.rotation.set(-0.6 * (1 - fall), 0, (i ? 1 : -1) * 1.2 * fall));
      this.legs.forEach((l, i) => (l.joint.rotation.x = i ? 0.7 * fall : 0));
      return;
    }

    this.phase += dt * (moving ? 6 + this.hunch * 6 : attacking ? 12 : 1.5);
    const swing = moving ? Math.sin(this.phase) * 0.65 : 0;
    this.legs.forEach((l, i) => {
      // One leg drags a little behind the other.
      const s = (i ? -swing : swing) * (this.zombie && i ? this.limp : 1);
      l.root.rotation.x = s;
      l.joint.rotation.x = Math.max(0, -s) * 1.2 + (moving ? 0.1 : 0);
    });
    this.upper.rotation.set(this.hunch - this.flinch * 0.35, swing * 0.18, this.zombie ? Math.sin(this.phase * 0.5) * 0.1 : 0);
    this.head.rotation.set(-this.hunch * 0.8, 0, this.zombie ? this.tilt + Math.sin(this.phase * 0.7) * 0.12 : 0);
    this.jaw.rotation.x = this.zombie ? 0.18 + Math.abs(Math.sin(this.phase * (attacking ? 1 : 0.4))) * (attacking ? 0.5 : 0.2) : 0;

    this.arms.forEach((a, i) => {
      const side = i ? 1 : -1;
      if (!this.zombie) {
        a.root.rotation.set(-0.7, 0, side * 0.1);
        a.joint.rotation.x = -0.8;
        return;
      }
      const claw = attacking ? Math.sin(this.phase + i * 2.5) * 0.9 : 0;
      a.root.rotation.set(-1.35 + claw + swing * side * 0.2 - this.hunch * 0.5, 0, side * (0.12 + (i ? 0.15 : 0)));
      a.joint.rotation.x = -0.25 - Math.max(0, claw) * 0.6;
    });
  }
}

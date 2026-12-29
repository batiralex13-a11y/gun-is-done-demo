import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { Body, Look } from './Humanoid';

/*
 * Two skinned models, each loaded once and cloned per figure:
 * - Zombie2.glb: the zombie mesh (Blender export, no clips). Its motion is procedural: legs swing, arms reach, head hangs.
 * - Xbot.glb: a human (three.js examples, MIT). Used for bots, with its idle/walk/run clips and a rifle in the right hand.
 */
let zombieSource: GLTF | null = null;
let humanSource: GLTF | null = null;

export async function loadZombieModel(url: string): Promise<void> {
  zombieSource = await new GLTFLoader().loadAsync(url);
}

export async function loadHumanModel(url: string): Promise<void> {
  humanSource = await new GLTFLoader().loadAsync(url);
}

export const zombieModelReady = (): boolean => zombieSource !== null;
export const humanModelReady = (): boolean => humanSource !== null;

const TINTS = [0x7d8f6a, 0x6e7d66, 0x8c8a74, 0x5f6e6a, 0x7a6f5c, 0x88937a];
const BOT_TINTS = [0x4f6a8a, 0x5d6b78, 0x6b7f94, 0x3f5573];
const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

/** Clones a scene, gives every mesh its own tinted material copies, and returns the copy. */
function cloneTinted(src: THREE.Object3D, tints: number[], shade: number, roughness: number, materials: THREE.MeshStandardMaterial[]): THREE.Object3D {
  const model = SkeletonUtils.clone(src);
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = true;
    const tint = new THREE.Color(pick(tints));
    const copy = (m: THREE.Material) => {
      const c = (m as THREE.MeshStandardMaterial).clone();
      c.color.multiply(tint).multiplyScalar(shade * (0.95 + Math.random() * 0.1));
      c.roughness = Math.max(c.roughness, roughness);
      materials.push(c);
      return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(copy) : copy(o.material);
  });
  return model;
}

/** Shared death: fall forward, sink, then the arena removes the body. */
function fallForward(model: THREE.Object3D, dying: number): void {
  const fall = Math.min(1, dying / 0.7);
  model.rotation.x = (-Math.PI / 2) * fall * fall;
  model.position.y = Math.max(0, 0.2 * fall - Math.max(0, dying - 1.5) * 0.8);
}

// Blender export is about 1.75 m tall; this brings it to roughly the old primitive height.
const ZOMBIE_SCALE = 1.05;

// The model's texture is dark, so the tint multiplies a brighter base to keep the zombies readable.

/** Bone names as three.js sanitizes them (dots removed) in Zombie2.glb. */
const Z = {
  head: 'Bone005',
  lUpper: 'Bone007L', rUpper: 'Bone007R',
  lFore: 'Bone008L', rFore: 'Bone008R',
  lThigh: 'Bone029L', rThigh: 'Bone029R',
  lShin: 'Bone030L', rShin: 'Bone030R',
};

/** Procedural zombie on the Zombie2 rig. Every pose is rest rotation times a per-frame delta, so nothing accumulates. */
export class GlbZombie implements Body {
  readonly group = new THREE.Group();
  readonly scale: number;
  private model: THREE.Object3D;
  private materials: THREE.MeshStandardMaterial[] = [];
  private rest = new Map<THREE.Object3D, THREE.Quaternion>();
  private bones: Partial<Record<keyof typeof Z, THREE.Object3D>> = {};
  private flinch = 0;
  private dying = 0;
  private look: Look;
  private phase = Math.random() * 6;
  private stride = 0;

  constructor(look: Look) {
    const src = zombieSource;
    if (!src) throw new Error('Zombie model is not loaded');
    this.look = look;
    this.scale = look === 'brute' ? 1.35 : look === 'runner' ? 0.92 : 0.95 + Math.random() * 0.1;

    this.model = cloneTinted(src.scene, TINTS, look === 'brute' ? 2.0 : 2.4, 0.85, this.materials);
    this.model.scale.setScalar(ZOMBIE_SCALE);
    this.group.add(this.model);
    this.group.scale.setScalar(this.scale);

    for (const key of Object.keys(Z) as (keyof typeof Z)[]) {
      const bone = this.model.getObjectByName(Z[key]);
      if (!bone) continue;
      this.bones[key] = bone;
      this.rest.set(bone, bone.quaternion.clone());
    }
  }

  get dead(): boolean {
    return this.dying > 0;
  }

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
    for (const m of this.materials) m.emissive.setRGB(this.flinch * 0.8, this.flinch * 0.06, this.flinch * 0.04);

    if (this.dying > 0) {
      this.dying += dt;
      fallForward(this.model, this.dying);
      return;
    }

    this.phase += dt * (moving ? (this.look === 'runner' ? 9 : 5.5) : 2);
    this.stride += moving ? dt : 0;
    const s = Math.sin(this.phase);
    const amp = moving ? (this.look === 'runner' ? 0.7 : 0.45) : 0.05;

    // Legs: thighs swing opposite, shins bend on the back swing.
    this.pose('lThigh', s * amp, 0, 0);
    this.pose('rThigh', -s * amp, 0, 0);
    this.pose('lShin', -Math.max(0, -s) * amp * 1.1, 0, 0);
    this.pose('rShin', -Math.max(0, s) * amp * 1.1, 0, 0);

    // Arms reach forward; while attacking they swing in and out. A slow sway while walking.
    const sway = moving ? Math.sin(this.phase * 0.5) * 0.12 : Math.sin(this.phase * 0.3) * 0.04;
    const reach = attacking ? -1.2 + Math.sin(this.phase * 3) * 0.35 : -1.0;
    this.pose('lUpper', 0, reach, 0.2 + sway);
    this.pose('rUpper', 0, reach, -0.2 - sway);
    this.pose('lFore', attacking ? -0.6 : -0.3, 0, 0);
    this.pose('rFore', attacking ? -0.6 : -0.3, 0, 0);

    this.pose('head', 0.35 - this.flinch * 0.3, 0, Math.sin(this.phase * 0.4) * 0.08);
    // Body rises slightly on each step; the feet still plant on the ground.
    this.model.position.y = moving ? Math.abs(s) * amp * 0.06 : 0;
  }

  private pose(key: keyof typeof Z, x: number, y: number, z: number): void {
    const bone = this.bones[key];
    const rest = bone && this.rest.get(bone);
    if (!bone || !rest) return;
    bone.quaternion.copy(rest).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)));
  }
}

/** Human bot on Xbot: AnimationMixer clips for idle, walk and run, and a rifle in the right hand. */
export class GlbHuman implements Body {
  readonly group = new THREE.Group();
  readonly scale = 1;
  private model: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private actions: Record<'idle' | 'walk' | 'run', THREE.AnimationAction>;
  private state: 'idle' | 'walk' | 'run' | '' = '';
  private materials: THREE.MeshStandardMaterial[] = [];
  private flinch = 0;
  private dying = 0;
  private look: Look;

  constructor(look: Look) {
    const src = humanSource;
    if (!src) throw new Error('Human model is not loaded');
    this.look = look;

    this.model = cloneTinted(src.scene, BOT_TINTS, 1, 0.7, this.materials);
    this.group.add(this.model);

    this.mixer = new THREE.AnimationMixer(this.model);
    const clip = (name: string) => {
      const found = src.animations.find((a) => a.name === name);
      if (!found) throw new Error(`Animation "${name}" is missing from the human model`);
      return found;
    };
    this.actions = {
      idle: this.mixer.clipAction(clip('idle')),
      walk: this.mixer.clipAction(clip('walk')),
      run: this.mixer.clipAction(clip('run')),
    };
    this.setState('idle');

    // The rig's bones carry a small world scale, so the rifle is sized and placed against the hand's own scale.
    const hand = this.model.getObjectByName('mixamorigRightHand');
    if (hand) {
      this.model.updateWorldMatrix(true, true);
      const handScale = hand.getWorldScale(new THREE.Vector3()).x || 1;
      const rifle = makeRifle(handScale);
      hand.add(rifle);
    }
  }

  get dead(): boolean {
    return this.dying > 0;
  }

  get gone(): boolean {
    return this.dying > 2.2;
  }

  hurt(): void {
    this.flinch = 1;
  }

  die(): void {
    this.dying = Math.max(this.dying, 0.001);
    this.mixer.stopAllAction();
    this.state = '';
  }

  update(dt: number, moving: boolean, _attacking: boolean): void {
    this.flinch = Math.max(0, this.flinch - dt * 5);
    for (const m of this.materials) m.emissive.setRGB(this.flinch * 0.8, this.flinch * 0.06, this.flinch * 0.04);

    if (this.dying > 0) {
      this.dying += dt;
      fallForward(this.model, this.dying);
      return;
    }

    this.setState(moving ? (this.look === 'runner' ? 'run' : 'walk') : 'idle');
    this.mixer.update(dt);
  }

  private setState(next: 'idle' | 'walk' | 'run'): void {
    if (next === this.state) return;
    const to = this.actions[next];
    const from = this.state ? this.actions[this.state] : null;
    to.reset().setEffectiveWeight(1).play();
    if (from) from.crossFadeTo(to, 0.25, false);
    this.state = next;
  }
}

/** A simple rifle built from boxes, held along the hand's forward axis. */
function makeRifle(handScale: number): THREE.Group {
  const rifle = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.5, metalness: 0.4 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.8 });
  const add = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    rifle.add(mesh);
  };
  add(0.06, 0.08, 0.7, 0, 0, 0.25, metal);   // receiver and barrel
  add(0.05, 0.06, 0.2, 0, -0.01, -0.12, wood); // stock
  add(0.03, 0.12, 0.05, 0, -0.1, 0.18, metal); // magazine
  // Local units are the hand's, so divide out its world scale to get a rifle about 0.7 m long.
  rifle.position.set(0, 0.02, 0.06).multiplyScalar(1 / handScale);
  rifle.scale.setScalar(1 / handScale);
  return rifle;
}

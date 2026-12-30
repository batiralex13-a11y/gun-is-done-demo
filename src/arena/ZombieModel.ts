import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { Body, Look } from './Humanoid';

/*
 * Skinned models, each loaded once and cloned per figure:
 * - Zombie2.glb: a zombie from a Blender export (no clips). Motion is procedural.
 * - Marine.glb: a zombie soldier on a biped rig (no usable clips). Motion is procedural.
 * - Xbot.glb: a human (three.js examples, MIT) for bots, with its idle/walk/run clips and a rifle.
 */
let zombieSource: GLTF | null = null;
let marineSource: GLTF | null = null;
let humanSource: GLTF | null = null;
let walkerSource: GLTF | null = null;

export async function loadZombieModel(url: string): Promise<void> {
  zombieSource = await new GLTFLoader().loadAsync(url);
}

export async function loadMarineModel(url: string): Promise<void> {
  marineSource = await new GLTFLoader().loadAsync(url);
}

/** Walker.glb: a zombie with its own mesh, rig and a Mixamo walk clip. Runners play the same clip faster. */
export async function loadWalkerModel(url: string): Promise<void> {
  walkerSource = await new GLTFLoader().loadAsync(url);
}

export async function loadHumanModel(url: string): Promise<void> {
  humanSource = await new GLTFLoader().loadAsync(url);
}

export const zombieModelReady = (): boolean => zombieSource !== null;
export const marineModelReady = (): boolean => marineSource !== null;
export const humanModelReady = (): boolean => humanSource !== null;
export const walkerModelReady = (): boolean => walkerSource !== null;

const TINTS = [0x7d8f6a, 0x6e7d66, 0x8c8a74, 0x5f6e6a, 0x7a6f5c, 0x88937a];
const MARINE_TINTS = [0x9aa58a, 0x8f9a80, 0xa39d86];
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

/** Bone names for each zombie rig, as three.js sanitizes them (dots removed). */
interface Rig {
  head: string;
  lUpper: string; rUpper: string;
  lFore: string; rFore: string;
  lThigh: string; rThigh: string;
  lShin: string; rShin: string;
  chest?: string;
  /** Maps the procedural reach and sway amounts to this rig's arm Euler angles. */
  arm: (reach: number, sway: number) => [number, number, number];
  scale: number;
}

// Zombie2: the arms rest in a T-pose, so reach is a rotation around the bone's Y axis.
const ZOMBIE_RIG: Rig = {
  head: 'Bone005',
  lUpper: 'Bone007L', rUpper: 'Bone007R',
  lFore: 'Bone008L', rFore: 'Bone008R',
  lThigh: 'Bone029L', rThigh: 'Bone029R',
  lShin: 'Bone030L', rShin: 'Bone030R',
  chest: 'Bone001',
  arm: (reach, sway) => [0, reach, sway],
  scale: 1.05,
};

// Marine: the arms already hang forward in the rest pose, so reach only nudges them.
const MARINE_RIG: Rig = {
  head: 'Bip001_Head',
  lUpper: 'Bip001_L_UpperArm', rUpper: 'Bip001_R_UpperArm',
  lFore: 'Bip001_L_Forearm', rFore: 'Bip001_R_Forearm',
  lThigh: 'Bip001_L_Thigh', rThigh: 'Bip001_R_Thigh',
  lShin: 'Bip001_L_Calf', rShin: 'Bip001_R_Calf',
  arm: (reach, sway) => [(reach + 1) * 0.6, 0, sway],
  scale: 0.0182, // the file is in centimetres (about 71 units tall)
};

/** Procedural zombie: legs swing, arms reach, the body bobs. Each pose is rest times a per-frame delta. */
export class GlbZombie implements Body {
  readonly group = new THREE.Group();
  readonly scale: number;
  private model: THREE.Object3D;
  private materials: THREE.MeshStandardMaterial[] = [];
  private rest = new Map<THREE.Object3D, THREE.Quaternion>();
  private bones: Partial<Record<keyof Omit<Rig, 'arm' | 'scale' | 'chest'>, THREE.Object3D>> = {};
  private chest: THREE.Object3D | null = null;
  private rig: Rig;
  private flinch = 0;
  private dying = 0;
  private look: Look;
  private phase = Math.random() * 6;

  constructor(look: Look) {
    // Brutes are always the marine; runners are the Blender zombie; the rest are a mix.
    const brute = look === 'brute';
    const wantMarine = brute || (look !== 'runner' && Math.random() < 0.5);
    // If only one of the two zombie files loaded, use that one.
    const useMarine = marineSource !== null && (wantMarine || zombieSource === null);
    const src = useMarine ? marineSource : zombieSource;
    if (!src) throw new Error('Zombie model is not loaded');
    this.look = look;
    this.rig = useMarine ? MARINE_RIG : ZOMBIE_RIG;
    this.scale = brute ? 1.35 : look === 'runner' ? 0.92 : 0.95 + Math.random() * 0.1;

    // The texture is dark, so the tint multiplies a brighter base to keep the zombies readable.
    const shade = useMarine ? 1.6 : 2.4;
    this.model = cloneTinted(src.scene, useMarine ? MARINE_TINTS : TINTS, shade, 0.85, this.materials);
    this.model.scale.setScalar(this.rig.scale);
    this.group.add(this.model);
    this.group.scale.setScalar(this.scale);

    const keys = ['head', 'lUpper', 'rUpper', 'lFore', 'rFore', 'lThigh', 'rThigh', 'lShin', 'rShin'] as const;
    for (const key of keys) {
      const bone = this.model.getObjectByName(this.rig[key]);
      if (!bone) continue;
      this.bones[key] = bone;
      this.rest.set(bone, bone.quaternion.clone());
    }
    if (this.rig.chest) this.chest = this.model.getObjectByName(this.rig.chest) ?? null;
    if (this.chest) this.rest.set(this.chest, this.chest.quaternion.clone());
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
    const s = Math.sin(this.phase);
    const amp = moving ? (this.look === 'runner' ? 0.7 : 0.45) : 0.05;

    // Legs: thighs swing opposite, shins bend on the back swing. Hip-swing axis checked on both rigs.
    this.pose('lThigh', s * amp, 0, 0);
    this.pose('rThigh', -s * amp, 0, 0);
    this.pose('lShin', -Math.max(0, -s) * amp * 1.1, 0, 0);
    this.pose('rShin', -Math.max(0, s) * amp * 1.1, 0, 0);

    // Arms reach forward and swing while attacking; a slow sway while walking.
    const sway = moving ? Math.sin(this.phase * 0.5) * 0.12 : Math.sin(this.phase * 0.3) * 0.04;
    const reach = attacking ? -1.2 + Math.sin(this.phase * 3) * 0.35 : -1.0;
    this.poseArm('lUpper', reach, 0.2 + sway);
    this.poseArm('rUpper', reach, -0.2 - sway);
    this.pose('lFore', attacking ? -0.6 : -0.3, 0, 0);
    this.pose('rFore', attacking ? -0.6 : -0.3, 0, 0);

    this.pose('head', 0.35 - this.flinch * 0.3, 0, Math.sin(this.phase * 0.4) * 0.08);
    if (this.chest) this.rotate(this.chest, moving ? 0.1 + Math.sin(this.phase * 2) * 0.03 : 0.06, 0, 0);
    // Body rises slightly on each step; the feet still plant on the ground.
    this.model.position.y = moving ? Math.abs(s) * amp * 0.06 : 0;
  }

  private pose(key: 'head' | 'lThigh' | 'rThigh' | 'lShin' | 'rShin' | 'lFore' | 'rFore', x: number, y: number, z: number): void {
    const bone = this.bones[key];
    if (bone) this.rotate(bone, x, y, z);
  }

  private poseArm(key: 'lUpper' | 'rUpper', reach: number, sway: number): void {
    const bone = this.bones[key];
    if (!bone) return;
    const [x, y, z] = this.rig.arm(reach, sway);
    this.rotate(bone, x, y, z);
  }

  private rotate(bone: THREE.Object3D, x: number, y: number, z: number): void {
    const rest = this.rest.get(bone);
    if (!rest) return;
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

    // The rig's bones carry a small world scale, so the rifle is sized against the hand's own scale.
    const hand = this.model.getObjectByName('mixamorigRightHand');
    if (hand) {
      this.model.updateWorldMatrix(true, true);
      const handScale = hand.getWorldScale(new THREE.Vector3()).x || 1;
      hand.add(makeRifle(handScale));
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

/** A simple rifle built from boxes, sized and placed against the hand bone's world scale. */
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

/** Picks the zombie body for a figure: the walker for runners and half the rest, the rigged zombies otherwise. */
export function createZombie(look: Look): Body | null {
  // Every zombie with a walk clip uses it, so they all walk the same way; the rigged models are only a fallback.
  if (walkerSource) return new GlbWalker(look);
  if (zombieSource || marineSource) return new GlbZombie(look);
  return null;
}

/** Walker zombie driven by its own walk clip. The clip's root drift is removed, so the arena sets the speed. */
export class GlbWalker implements Body {
  readonly group = new THREE.Group();
  readonly scale: number;
  private model: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private action: THREE.AnimationAction;
  private hips: THREE.Object3D | null;
  private hipsRest: THREE.Vector3 | null = null;
  private arms: THREE.Object3D[] = [];
  /** Bones that fold during a death, with the pose each held when the death began. */
  private deathBones: { bone: THREE.Object3D; role: DeathRole; start: THREE.Quaternion }[] = [];
  private fallDir = 1;
  private materials: THREE.MeshStandardMaterial[] = [];
  private speed = 0;
  private flinch = 0;
  private dying = 0;
  private look: Look;
  private phase = Math.random() * 6;

  constructor(look: Look) {
    const src = walkerSource;
    if (!src) throw new Error('Walker model is not loaded');
    this.look = look;
    this.scale = look === 'brute' ? 1.35 : look === 'runner' ? 0.95 : 0.95 + Math.random() * 0.1;

    this.model = cloneTinted(src.scene, [0xffffff, 0xe0e4d0, 0xd0c8b8], 1, 0.7, this.materials);
    this.group.add(this.model);
    this.group.scale.setScalar(this.scale);

    this.mixer = new THREE.AnimationMixer(this.model);
    this.action = this.mixer.clipAction(src.animations[0]);
    this.action.play();

    this.hips = this.model.getObjectByName('mixamorigHips') ?? null;
    if (this.hips) this.hipsRest = this.hips.position.clone();
    for (const side of ['Left', 'Right']) {
      const up = this.model.getObjectByName(`mixamorig${side}Arm`);
      if (up) this.arms.push(up);
    }
    for (const [name, role] of DEATH_ROLES) {
      const bone = this.model.getObjectByName(name);
      if (bone) this.deathBones.push({ bone, role, start: new THREE.Quaternion() });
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
    if (this.dying > 0) return;
    this.dying = 0.001;
    this.mixer.stopAllAction();
    // Hold the pose the walk left behind, then fold from it. Each death leans to a random side.
    for (const d of this.deathBones) d.start.copy(d.bone.quaternion);
    this.fallDir = Math.random() < 0.5 ? 1 : -1;
  }

  update(dt: number, moving: boolean, attacking: boolean): void {
    this.flinch = Math.max(0, this.flinch - dt * 5);
    for (const m of this.materials) m.emissive.setRGB(this.flinch * 0.8, this.flinch * 0.06, this.flinch * 0.04);

    if (this.dying > 0) {
      this.dying += dt;
      this.updateDeath();
      return;
    }

    // Walk speed eases toward the target; standing still freezes the clip on its first pose.
    // Runners and bosses run (faster clip); normal zombies walk slowly.
    const fast = this.look === 'runner' || this.look === 'brute';
    const target = moving ? (fast ? 2.1 : 0.6) : 0;
    this.speed += (target - this.speed) * Math.min(1, dt * 6);
    this.action.timeScale = this.speed;
    this.mixer.update(dt);

    // Remove the clip's drift from the hips, so the figure stays where the arena moves it.
    if (this.hips && this.hipsRest) {
      this.hips.position.x = this.hipsRest.x;
      this.hips.position.z = this.hipsRest.z;
    }

    // Arms stay stretched forward while walking and swing harder when attacking (positive X reaches forward on this rig).
    this.phase += dt * 4;
    if (attacking || moving) {
      const reach = attacking ? 0.9 + Math.sin(this.phase * 3) * 0.25 : 0.6;
      const spread = attacking ? 0 : 0.35;
      // Left arm (index 0) spreads out to +Z, right arm to -Z.
      this.arms.forEach((arm, i) => {
        const side = i === 0 ? 1 : -1;
        arm.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(reach, 0, spread * side)));
      });
    }
  }

  /** Death in two beats: the knees give way and the body folds and goes slack, then it topples onto the ground. */
  private updateDeath(): void {
    const p = Math.min(1, this.dying / 1.1);
    const fold = smooth(Math.min(1, p / 0.6));
    const dir = this.fallDir;
    for (const d of this.deathBones) {
      const [x, y, z] = deathPose(d.role, fold, dir);
      d.bone.quaternion.copy(d.start).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)));
    }
    const topple = smooth(Math.max(0, (p - 0.45) / 0.55));
    this.model.rotation.x = -(Math.PI / 2) * 0.95 * topple;
    this.model.rotation.z = dir * 0.25 * topple;
  }
}

type DeathRole = 'spine' | 'legL' | 'legR' | 'shinL' | 'shinR' | 'armL' | 'armR' | 'foreL' | 'foreR';

const DEATH_ROLES: [string, DeathRole][] = [
  ['mixamorigSpine', 'spine'], ['mixamorigSpine1', 'spine'], ['mixamorigSpine2', 'spine'], ['mixamorigNeck', 'spine'], ['mixamorigHead', 'spine'],
  ['mixamorigLeftUpLeg', 'legL'], ['mixamorigRightUpLeg', 'legR'],
  ['mixamorigLeftLeg', 'shinL'], ['mixamorigRightLeg', 'shinR'],
  ['mixamorigLeftArm', 'armL'], ['mixamorigRightArm', 'armR'],
  ['mixamorigLeftForeArm', 'foreL'], ['mixamorigRightForeArm', 'foreR'],
];

/** Joint angles for each death role at fold amount f (0..1). The signs are checked on a rendered frame. */
function deathPose(role: DeathRole, f: number, dir: number): [number, number, number] {
  switch (role) {
    case 'spine': return [-0.7 * f, 0, dir * 0.2 * f];
    case 'legL': return [0.5 * f, 0, 0];
    case 'legR': return [0.5 * f, 0, 0];
    case 'shinL': return [-1.2 * f, 0, 0];
    case 'shinR': return [-1.2 * f, 0, 0];
    case 'armL': return [0.3 * f, 0, -0.9 * f];
    case 'armR': return [0.3 * f, 0, 0.9 * f];
    case 'foreL': return [0.5 * f, 0, 0];
    case 'foreR': return [0.5 * f, 0, 0];
  }
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

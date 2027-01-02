import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { Body, LimbZone, Look, Part } from './Humanoid';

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
let mossSource: GLTF | null = null;
let bossSource: GLTF | null = null;
let bossScale = 1;
let mossScale = 1;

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

/** Moss.glb: a second walking zombie (Mixamo rig, shambling clip with outstretched arms). */
export async function loadMossModel(url: string): Promise<void> {
  const gltf = await new GLTFLoader().loadAsync(url);
  gltf.scene.updateMatrixWorld(true);
  const height = new THREE.Box3().setFromObject(gltf.scene).getSize(new THREE.Vector3()).y;
  mossScale = height > 0 ? 1.8 / height : 1;
  mossSource = gltf;
}

/** Boss.glb: a static hulking zombie mesh (no skeleton), animated as a whole body. */
export async function loadBossModel(url: string): Promise<void> {
  const gltf = await new GLTFLoader().loadAsync(url);
  gltf.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const size = box.getSize(new THREE.Vector3());
  bossScale = size.y > 0 ? 1.8 / size.y : 1;
  // Stand on the ground and centre on the feet.
  gltf.scene.position.set(-(box.min.x + box.max.x) / 2 * bossScale, -box.min.y * bossScale, -(box.min.z + box.max.z) / 2 * bossScale);
  bossSource = gltf;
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

/** Picks the zombie body for a figure: two walking zombies mixed; the rigged models are only a fallback. */
export function createZombie(look: Look): Body | null {
  if (look === 'brute' && bossSource) return new GlbBoss(bossSource, bossScale);
  const moss = mossSource && (look === 'brute' || !walkerSource || Math.random() < 0.6);
  if (moss) return new GlbWalker(look, mossSource!, mossScale, [0xffffff, 0xd8dcc8, 0xc8beb0]);
  if (walkerSource) return new GlbWalker(look, walkerSource, 1, [0xd0d8b8, 0xb8c4a0, 0xc0b0a0]);
  if (zombieSource || marineSource) return new GlbZombie(look);
  return null;
}

type Dir = [number, number, number];

/** Arm directions in model space for the left (+X) and right arm: [upper arm, forearm]. X is outward, so arms never cross. */
const ARM_STYLES: [Dir, Dir][][] = [
  [[[0.2, -0.15, 1], [0.1, 0, 1]], [[0.2, -0.15, 1], [0.1, 0, 1]]],
  [[[0.25, 0.15, 1], [0.15, 0.1, 1]], [[0.3, -0.55, 0.8], [0.2, -0.25, 1]]],
  [[[0.7, -0.15, 0.8], [0.35, 0.1, 1]], [[0.7, -0.15, 0.8], [0.35, 0.1, 1]]],
  [[[0.35, -0.9, 0.35], [0.2, -0.7, 0.7]], [[0.2, 0, 1], [0.15, 0.15, 1]]],
];

const SWIPE_TIME = 0.75;

/** Walking zombie driven by its clip; arms, attacks and the death are posed on top of it. */
export class GlbWalker implements Body {
  readonly group = new THREE.Group();
  readonly scale: number;
  private model: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private action: THREE.AnimationAction;
  private hips: THREE.Object3D | null;
  private hipsRest = new THREE.Vector3();
  private arms: { side: number; upper: THREE.Object3D; fore: THREE.Object3D; hand: THREE.Object3D }[] = [];
  private deathBones: { bone: THREE.Object3D; bend: number; start: THREE.Quaternion }[] = [];
  private style = ARM_STYLES[Math.floor(Math.random() * ARM_STYLES.length)];
  private fallDir = Math.random() < 0.5 ? 1 : -1;
  private materials: THREE.MeshStandardMaterial[] = [];
  private speed = 0;
  private flinch = 0;
  private dying = 0;
  private swiping = 0;
  private severed = new Set<Part>();
  private crawling = 0;
  private wantCrawl = false;
  private zones: { part: LimbZone['part']; bone: THREE.Object3D; radius: number }[] = [];
  private look: Look;
  private sway = Math.random() * 6;

  constructor(look: Look, src: GLTF, modelScale: number, tints: number[]) {
    this.look = look;
    this.scale = look === 'brute' ? 1.35 : look === 'runner' ? 0.95 : 0.93 + Math.random() * 0.15;
    this.model = cloneTinted(src.scene, tints, 1, 0.7, this.materials);
    this.model.scale.multiplyScalar(modelScale);
    this.group.add(this.model);
    this.group.scale.setScalar(this.scale);

    this.mixer = new THREE.AnimationMixer(this.model);
    this.action = this.mixer.clipAction(src.animations[0]);
    this.action.play();
    this.action.time = Math.random() * src.animations[0].duration;
    this.mixer.update(0);

    const bone = (name: string) => this.model.getObjectByName(`mixamorig${name}`);
    this.hips = bone('Hips') ?? null;
    if (this.hips) this.hipsRest.copy(this.hips.position);
    for (const [name, side] of [['Left', 1], ['Right', -1]] as const) {
      const upper = bone(`${name}Arm`), fore = bone(`${name}ForeArm`), hand = bone(`${name}Hand`);
      if (upper && fore && hand) this.arms.push({ side, upper, fore, hand });
    }
    const zone = (part: LimbZone['part'], name: string, radius: number) => {
      const b = bone(name);
      if (b) this.zones.push({ part, bone: b, radius });
    };
    zone('head', 'Head', 0.2);
    zone('torso', 'Spine1', 0.32); zone('torso', 'Hips', 0.28);
    zone('armL', 'LeftArm', 0.13); zone('armL', 'LeftForeArm', 0.13); zone('armR', 'RightArm', 0.13); zone('armR', 'RightForeArm', 0.13);
    zone('legL', 'LeftUpLeg', 0.17); zone('legL', 'LeftLeg', 0.15); zone('legR', 'RightUpLeg', 0.17); zone('legR', 'RightLeg', 0.15);
    // Parents first: positive bends forward, negative backward (radians at full fold).
    for (const [name, bend] of [['Spine', 0.22], ['Spine1', 0.22], ['Spine2', 0.2], ['Neck', 0.25], ['Head', 0.3], ['LeftUpLeg', -0.6], ['LeftLeg', 1.2], ['RightUpLeg', -0.35], ['RightLeg', 0.9]] as const) {
      const b = bone(name);
      if (b) this.deathBones.push({ bone: b, bend, start: new THREE.Quaternion() });
    }
  }

  get dead(): boolean {
    return this.dying > 0;
  }

  get gone(): boolean {
    return this.dying > 3;
  }

  hurt(): void {
    this.flinch = 1;
  }

  swipe(): void {
    this.swiping = SWIPE_TIME;
  }

  limbs(): LimbZone[] {
    this.model.updateWorldMatrix(true, true);
    const out: LimbZone[] = [];
    for (const z of this.zones) {
      if (z.part !== 'torso' && this.severed.has(z.part)) continue;
      out.push({ part: z.part, pos: z.bone.getWorldPosition(new THREE.Vector3()), radius: z.radius * this.scale });
    }
    return out;
  }

  private static BONE: Record<Part, string> = { head: 'Head', armL: 'LeftArm', armR: 'RightArm', legL: 'LeftUpLeg', legR: 'RightUpLeg' };

  sever(part: Part): THREE.Vector3 | null {
    if (this.severed.has(part)) return null;
    const bone = this.model.getObjectByName(`mixamorig${GlbWalker.BONE[part]}`);
    if (!bone) return null;
    const at = bone.getWorldPosition(new THREE.Vector3());
    this.severed.add(part);
    bone.scale.setScalar(0.0001);
    return at;
  }

  crawl(): void {
    this.wantCrawl = true;
  }

  /** Severed parts stay hidden: the clip may rewrite scales every frame, so they are reapplied. */
  private hideSevered(): void {
    for (const part of this.severed) {
      const bone = this.model.getObjectByName(`mixamorig${GlbWalker.BONE[part]}`);
      bone?.scale.setScalar(0.0001);
    }
  }

  die(): void {
    if (this.dying > 0) return;
    this.dying = 0.001;
    // The animation is simply no longer advanced, so the body keeps the pose it died in.
    for (const d of this.deathBones) d.start.copy(d.bone.quaternion);
  }

  update(dt: number, moving: boolean, _attacking: boolean): void {
    this.flinch = Math.max(0, this.flinch - dt * 5);
    for (const m of this.materials) m.emissive.setRGB(this.flinch * 0.35, 0, 0);

    if (this.dying > 0) {
      this.dying += dt;
      this.updateDeath();
      this.hideSevered();
      return;
    }

    if (this.wantCrawl) this.crawling = Math.min(1, this.crawling + dt * 2.5);
    const fast = (this.look === 'runner' || this.look === 'brute') && this.crawling === 0;
    const limping = this.severed.has('legL') || this.severed.has('legR');
    const target = moving ? (this.crawling > 0 ? 0.45 : fast ? 2.1 : limping ? 0.4 : 0.7) : 0.15;
    this.speed += (target - this.speed) * Math.min(1, dt * 6);
    this.action.timeScale = this.speed;
    this.mixer.update(dt);
    this.hideSevered();
    if (this.hips) {
      this.hips.position.x = this.hipsRest.x;
      this.hips.position.z = this.hipsRest.z;
    }

    this.sway += dt * 2;
    this.swiping = Math.max(0, this.swiping - dt);
    const t = this.swiping > 0 ? 1 - this.swiping / SWIPE_TIME : -1;
    // A swipe lifts the arms during the wind-up, then slashes down and forward.
    const lift = t >= 0 && t < 0.45;
    const base = (Math.PI / 2) * 0.96 * smooth(this.crawling);
    this.model.rotation.x = base + (t < 0 ? 0 : lift ? -0.15 * (t / 0.45) : 0.3 * Math.sin(Math.min(1, (t - 0.45) / 0.55) * Math.PI));
    if (this.crawling === 0) this.model.position.y = 0;
    else {
      // Lift the body so the torso rests just above the floor, whatever this model's own origin is.
      const torso = this.zones.find((z) => z.part === 'torso');
      if (torso) {
        this.group.updateWorldMatrix(true, true);
        const height = torso.bone.getWorldPosition(new THREE.Vector3()).y;
        this.model.position.y += ((0.2 * this.scale - height) / this.scale) * Math.min(1, dt * 12);
      }
    }
    this.group.updateWorldMatrix(true, true);
    this.arms.forEach((arm, i) => {
      if (this.severed.has(arm.side === 1 ? 'armL' : 'armR')) return;
      let [upper, fore] = this.style[i];
      if (t >= 0) {
        upper = lift ? [0.4, 0.7, 0.5] : [0.15, -0.5, 0.85];
        fore = lift ? [0.15, 0.9, 0.45] : [0.1, -0.4, 1];
      }
      const bob = Math.sin(this.sway + i * 2) * 0.08;
      this.aim(arm.upper, arm.fore, [upper[0] * arm.side, upper[1] + bob, upper[2]], 1);
      this.aim(arm.fore, arm.hand, [fore[0] * arm.side, fore[1] + bob, fore[2]], 1);
    });
  }

  /** Turns a bone so that the line to its child points along a direction given in the model's own space. */
  private aim(bone: THREE.Object3D, child: THREE.Object3D, dir: Dir, weight: number): void {
    const from = bone.getWorldPosition(new THREE.Vector3());
    const current = child.getWorldPosition(new THREE.Vector3()).sub(from).normalize();
    const wanted = new THREE.Vector3(...dir).normalize().applyQuaternion(this.model.getWorldQuaternion(new THREE.Quaternion()));
    const turn = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(current, wanted), weight);
    this.turnInWorld(bone, turn);
  }

  private turnInWorld(bone: THREE.Object3D, turn: THREE.Quaternion): void {
    const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
    const world = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(turn);
    bone.quaternion.copy(parent.invert().multiply(world));
    bone.updateWorldMatrix(false, true);
  }

  /** The knees give way and the body folds with the arms going slack, then it topples onto the ground. */
  private updateDeath(): void {
    const p = Math.min(1, this.dying / 1.2);
    const fold = smooth(Math.min(1, p / 0.6));
    const topple = smooth(Math.max(0, (p - 0.4) / 0.6));
    this.model.rotation.set((Math.PI / 2) * 0.96 * topple, 0, this.fallDir * 0.2 * topple);
    this.model.position.y = -0.3 * fold * (1 - topple) + 0.12 * topple - Math.max(0, this.dying - 2.3) * 0.7;
    for (const d of this.deathBones) d.bone.quaternion.copy(d.start);
    this.group.updateWorldMatrix(true, true);
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(this.model.getWorldQuaternion(new THREE.Quaternion()));
    for (const d of this.deathBones) this.turnInWorld(d.bone, new THREE.Quaternion().setFromAxisAngle(side, d.bend * fold * (1 - topple * 0.6)));
    for (const arm of this.arms) {
      const out = arm.side * (0.25 + 0.5 * topple);
      const down: Dir = [out, -1, 0.2 * (1 - topple)];
      // Re-apply from the style pose each frame, so the blend follows the fold amount.
      this.aim(arm.upper, arm.fore, down, fold);
      this.aim(arm.fore, arm.hand, down, fold);
    }
  }
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** The boss: one heavy mesh. It lurches side to side while walking, lunges on a swing and topples when killed. */
export class GlbBoss implements Body {
  readonly group = new THREE.Group();
  readonly scale = 1.5;
  private pivot = new THREE.Group();
  private materials: THREE.MeshStandardMaterial[] = [];
  private phase = Math.random() * 6;
  private stride = 0;
  private swiping = 0;
  private flinch = 0;
  private dying = 0;
  private fallDir = Math.random() < 0.5 ? 1 : -1;
  private headGone = false;
  /** Keeps everything below this world height; set far above until the head is cut off. */
  private cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 100);

  constructor(src: GLTF, modelScale: number) {
    const model = cloneTinted(src.scene, [0xffffff], 1.25, 0.8, this.materials);
    model.scale.multiplyScalar(modelScale);
    for (const m of this.materials) {
      m.clippingPlanes = [this.cut];
      m.clipShadows = true;
    }
    this.pivot.add(model);
    this.group.add(this.pivot);
    this.group.scale.setScalar(this.scale);
  }

  get dead(): boolean {
    return this.dying > 0;
  }

  get gone(): boolean {
    return this.dying > 3.5;
  }

  hurt(): void {
    this.flinch = 1;
  }

  swipe(): void {
    this.swiping = 0.75;
  }

  /** Approximate zones on the static mesh; only the head can be removed. */
  limbs(): LimbZone[] {
    const at = (x: number, y: number) => this.group.localToWorld(new THREE.Vector3(x, y, 0));
    const r = this.scale;
    const out: LimbZone[] = [
      { part: 'torso', pos: at(0, 1.1), radius: 0.48 * r },
      { part: 'legL', pos: at(0.2, 0.45), radius: 0.3 * r },
      { part: 'legR', pos: at(-0.2, 0.45), radius: 0.3 * r },
      { part: 'armL', pos: at(0.55, 1.05), radius: 0.25 * r },
      { part: 'armR', pos: at(-0.55, 1.05), radius: 0.25 * r },
    ];
    if (!this.headGone) out.unshift({ part: 'head', pos: at(0, 1.62), radius: 0.22 * r });
    return out;
  }

  sever(part: Part): THREE.Vector3 | null {
    if (part !== 'head' || this.headGone) return null;
    this.headGone = true;
    for (const m of this.materials) m.side = THREE.DoubleSide;
    return this.group.localToWorld(new THREE.Vector3(0, 1.62, 0));
  }

  die(): void {
    if (this.dying === 0) this.dying = 0.001;
  }

  update(dt: number, moving: boolean, _attacking: boolean): void {
    // The cut follows the boss; above the neck nothing is drawn.
    if (this.headGone) this.cut.constant = this.group.position.y + 1.5 * this.scale;
    this.flinch = Math.max(0, this.flinch - dt * 4);
    for (const m of this.materials) m.emissive.setRGB(this.flinch * 0.35, 0, 0);

    if (this.dying > 0) {
      this.dying += dt;
      // Staggers, drops to its knees, then falls heavily on its back and sinks away.
      const p = Math.min(1, this.dying / 1.6);
      const fall = smooth(Math.max(0, (p - 0.35) / 0.65));
      this.pivot.rotation.set(-(Math.PI / 2) * 0.95 * fall + Math.sin(p * 9) * 0.05 * (1 - p), 0, this.fallDir * 0.3 * fall);
      this.pivot.position.y = -0.25 * smooth(Math.min(1, p / 0.35)) * (1 - fall) + 0.2 * fall - Math.max(0, this.dying - 2.8) * 0.6;
      return;
    }

    this.stride += dt * (moving ? 5.2 : 1.4);
    const w = moving ? 1 : 0.25;
    this.swiping = Math.max(0, this.swiping - dt);
    const t = this.swiping > 0 ? 1 - this.swiping / 0.75 : -1;
    // Each footfall bobs down and throws the weight onto the other side.
    this.pivot.position.y = -Math.abs(Math.sin(this.stride)) * 0.09 * w;
    let roll = Math.sin(this.stride) * 0.09 * w;
    let lean = 0.08 * w;
    if (t >= 0) {
      // Rears back, then lunges forward and down.
      lean = t < 0.45 ? -0.25 * smooth(t / 0.45) : -0.25 + 0.7 * smooth((t - 0.45) / 0.3);
      lean = t > 0.75 ? 0.45 * (1 - (t - 0.75) / 0.25) : lean;
      roll = 0;
    }
    this.pivot.rotation.set(lean, 0, roll);
    this.phase += dt;
  }
}

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { Body, Look } from './Humanoid';

/** Rigged character from public/assets/zombies (three.js examples, MIT). Loaded once, cloned per zombie. */
let source: GLTF | null = null;

export async function loadZombieModel(url: string): Promise<void> {
  source = await new GLTFLoader().loadAsync(url);
}

export const zombieModelReady = (): boolean => source !== null;

// Model height is 1.81 m; this brings it to roughly the height of the primitive version.
const MODEL_SCALE = 1.05;
const TINTS = [0x7d8f6a, 0x6e7d66, 0x8c8a74, 0x5f6e6a, 0x7a6f5c, 0x88937a];
const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

/** A skinned zombie driven by AnimationMixer: idle, walk and run from the file, attack and death added in code. */
export class GlbZombie implements Body {
  readonly group = new THREE.Group();
  readonly scale: number;
  private model: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private actions: Record<'idle' | 'walk' | 'run', THREE.AnimationAction>;
  private state: 'idle' | 'walk' | 'run' | '' = '';
  private bones: { lArm: THREE.Object3D | null; rArm: THREE.Object3D | null; lFore: THREE.Object3D | null; rFore: THREE.Object3D | null; head: THREE.Object3D | null };
  private materials: THREE.MeshStandardMaterial[] = [];
  private flinch = 0;
  private dying = 0;
  private look: Look;
  private phase = Math.random() * 6;

  constructor(look: Look) {
    const src = source;
    if (!src) throw new Error('Zombie model is not loaded');
    this.look = look;
    this.scale = look === 'brute' ? 1.35 : look === 'runner' ? 0.92 : 0.95 + Math.random() * 0.1;

    // Each zombie gets its own skeleton and its own material copies, so they can be tinted and flash separately.
    this.model = SkeletonUtils.clone(src.scene);
    this.model.scale.setScalar(MODEL_SCALE);
    this.model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = true;
      const tint = new THREE.Color(pick(TINTS));
      const copy = (m: THREE.Material) => {
        const c = (m as THREE.MeshStandardMaterial).clone();
        c.color.multiply(tint).multiplyScalar(look === 'brute' ? 0.85 : 0.95 + Math.random() * 0.1);
        c.roughness = Math.max(c.roughness, 0.85);
        this.materials.push(c);
        return c;
      };
      o.material = Array.isArray(o.material) ? o.material.map(copy) : copy(o.material);
    });
    this.group.add(this.model);
    this.group.scale.setScalar(this.scale);

    this.mixer = new THREE.AnimationMixer(this.model);
    const clip = (name: string) => {
      const found = src.animations.find((a) => a.name === name);
      if (!found) throw new Error(`Animation "${name}" is missing from the zombie model`);
      return found;
    };
    this.actions = {
      idle: this.mixer.clipAction(clip('idle')),
      walk: this.mixer.clipAction(clip('walk')),
      run: this.mixer.clipAction(clip('run')),
    };
    this.setState('idle');

    const bone = (name: string) => this.model.getObjectByName(name) ?? null;
    this.bones = {
      lArm: bone('mixamorigLeftArm'),
      rArm: bone('mixamorigRightArm'),
      lFore: bone('mixamorigLeftForeArm'),
      rFore: bone('mixamorigRightForeArm'),
      head: bone('mixamorigHead'),
    };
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

  update(dt: number, moving: boolean, attacking: boolean): void {
    this.flinch = Math.max(0, this.flinch - dt * 5);
    for (const m of this.materials) m.emissive.setRGB(this.flinch * 0.8, this.flinch * 0.06, this.flinch * 0.04);

    if (this.dying > 0) {
      // Fall forward, then sink into the floor until the arena removes the body.
      this.dying += dt;
      const fall = Math.min(1, this.dying / 0.7);
      this.model.rotation.x = (-Math.PI / 2) * fall * fall;
      this.model.position.y = Math.max(0, 0.2 * fall - Math.max(0, this.dying - 1.5) * 0.8);
      return;
    }

    const want = moving ? (this.look === 'runner' ? 'run' : 'walk') : 'idle';
    this.setState(want);
    this.mixer.update(dt);

    this.phase += dt * 4;
    // Zombie posture on top of the clip: arms reach forward and sway, head hangs.
    const reach = attacking ? -1.3 + Math.sin(this.phase * 3) * 0.25 : -0.55;
    const sway = moving ? Math.sin(this.phase * 2) * 0.12 : 0;
    this.lift(this.bones.lArm, reach, 0.12 + sway);
    this.lift(this.bones.rArm, reach, -0.12 - sway);
    this.lift(this.bones.lFore, attacking ? -0.5 : -0.2, 0);
    this.lift(this.bones.rFore, attacking ? -0.5 : -0.2, 0);
    if (this.bones.head) this.bones.head.rotation.x += 0.25 - this.flinch * 0.3;
  }

  /** Adds a rotation after the mixer has written the pose. */
  private lift(bone: THREE.Object3D | null, pitch: number, roll: number): void {
    if (!bone) return;
    bone.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, 0, roll)));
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

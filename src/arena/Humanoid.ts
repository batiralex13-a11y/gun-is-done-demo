import * as THREE from 'three';

export type Look = 'zombie' | 'runner' | 'brute' | 'bot';

const LOOKS: Record<Look, { skin: number; shirt: number; pants: number; eyes: number; scale: number }> = {
  zombie: { skin: 0x7c9a63, shirt: 0x4a4038, pants: 0x2c2f36, eyes: 0xff3020, scale: 1 },
  runner: { skin: 0x9aa86a, shirt: 0x6a2f2a, pants: 0x24262b, eyes: 0xffb020, scale: 0.9 },
  brute: { skin: 0x5f7a55, shirt: 0x2b3342, pants: 0x1c1e22, eyes: 0xff2060, scale: 1.35 },
  bot: { skin: 0x9aa4b2, shirt: 0xb4420f, pants: 0x30353e, eyes: 0x00d4ff, scale: 1 },
};

const torso = new THREE.BoxGeometry(0.55, 0.7, 0.3);
const head = new THREE.BoxGeometry(0.34, 0.34, 0.34);
const eye = new THREE.BoxGeometry(0.07, 0.05, 0.02);
const arm = new THREE.BoxGeometry(0.16, 0.65, 0.16).translate(0, -0.27, 0);
const leg = new THREE.BoxGeometry(0.2, 0.85, 0.2).translate(0, -0.42, 0);

/** A blocky person that walks, flinches when hit and topples when it dies. Faces +Z. */
export class Humanoid {
  readonly group = new THREE.Group();
  readonly scale: number;
  private body = new THREE.Group();
  private arms: THREE.Mesh[] = [];
  private legs: THREE.Mesh[] = [];
  private materials: THREE.MeshStandardMaterial[];
  private flinch = 0;
  private dying = 0;
  private phase = Math.random() * 6;
  private raised: boolean;

  constructor(look: Look) {
    const l = LOOKS[look];
    this.scale = l.scale;
    this.raised = look !== 'bot';
    const make = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
    this.materials = [make(l.skin), make(l.shirt), make(l.pants)];
    const [skin, shirt, pants] = this.materials;
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      this.body.add(mesh);
      return mesh;
    };
    add(torso, shirt, 0, 1.22, 0);
    add(head, skin, 0, 1.76, 0.02);
    const eyes = new THREE.MeshStandardMaterial({ color: 0, emissive: l.eyes, emissiveIntensity: 3 });
    for (const x of [-0.08, 0.08]) add(eye, eyes, x, 1.8, 0.2);
    for (const x of [-0.37, 0.37]) this.arms.push(add(arm, skin, x, 1.5, 0));
    for (const x of [-0.15, 0.15]) this.legs.push(add(leg, pants, x, 0.87, 0));
    if (look === 'bot') add(new THREE.BoxGeometry(0.14, 0.14, 0.8), pants, 0.28, 1.3, 0.45);
    this.group.add(this.body);
    this.group.scale.setScalar(l.scale);
  }

  get dead(): boolean {
    return this.dying > 0;
  }

  /** True once the death animation has finished. */
  get gone(): boolean {
    return this.dying > 2;
  }

  hurt(): void {
    this.flinch = 1;
  }

  die(): void {
    this.dying = Math.max(this.dying, 0.001);
  }

  revive(): void {
    this.dying = this.flinch = 0;
    this.body.rotation.set(0, 0, 0);
    this.body.position.set(0, 0, 0);
  }

  update(dt: number, moving: boolean, attacking: boolean): void {
    this.flinch = Math.max(0, this.flinch - dt * 5);
    for (const m of this.materials) m.emissive.setRGB(this.flinch * 0.9, this.flinch * 0.1, this.flinch * 0.05);
    if (this.dying > 0) {
      this.dying += dt;
      const fall = Math.min(1, this.dying / 0.6);
      this.body.rotation.x = (-Math.PI / 2) * fall * fall;
      this.body.position.y = 0.18 * fall - Math.max(0, this.dying - 1.3) * 0.8;
      for (let i = 0; i < 2; i++) this.arms[i].rotation.set(-0.5 * (1 - fall), 0, (i ? 1 : -1) * fall);
      return;
    }
    if (moving) this.phase += dt * 7;
    const swing = moving ? Math.sin(this.phase) * 0.6 : 0;
    this.legs[0].rotation.x = swing;
    this.legs[1].rotation.x = -swing;
    const reach = this.raised ? -1.4 - (attacking ? Math.sin(this.phase * 3) * 0.5 : 0) : -0.9;
    this.arms[0].rotation.x = reach + swing * 0.15;
    this.arms[1].rotation.x = reach - swing * 0.15;
    this.body.rotation.x = -this.flinch * 0.25;
    if (attacking) this.phase += dt * 5;
  }
}

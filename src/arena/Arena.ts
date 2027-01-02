import * as THREE from 'three';
import { createReflectiveFloor } from '../graphics/reflectiveFloor';
import { createVolumetricLight } from '../graphics/volumetricLight';
import type { ComponentFactory } from '../components/ComponentFactory';
import { PhysicsManager } from '../physics/PhysicsManager';
import type { Builder, Stats } from '../workshop/Builder';
import { BloodFx } from './BloodFx';
import type { LimbZone, Part } from './Humanoid';
import { Humanoid, type Body, type Look } from './Humanoid';
import { GlbHuman, createZombie, humanModelReady } from './ZombieModel';
import { createMap, HALF, MAPS, type GameMap, type MapId } from './maps';
import { Target } from './Target';
import { Viewmodel } from './Viewmodel';
import type { Voice } from '../core/voices';

export type Mode = 'arcade' | 'zombie' | 'duel';

export const MAGAZINE = 24;
const EYE = 1.65;
const ARCADE_TIME = 45;
const DUEL_GOAL = 5;
const BOT_MAGAZINE = 12;
const BOT_RELOAD = 1.8;
const FUEL_CHARGES = 30;

export interface Result {
  mode: Mode;
  won: boolean;
  died: boolean;
  score: number;
  kills: number;
  wave: number;
  accuracy: number;
  record: boolean;
}

export interface Hud {
  health: number;
  ammo: number;
  max: number;
  reloading: boolean;
  score: number;
  info: string[];
}

interface Enemy {
  body: Body;
  health: number;
  speed: number;
  damage: number;
  cooldown: number;
  side: number;
  pitch: number;
  moanIn: number;
  ammo: number;
  reload: number;
  /** Damage taken per body part, for tearing limbs off. */
  wounds: Partial<Record<Part, number>>;
  legsLost: number;
  crawling: boolean;
  /** Seconds until a windup swing lands; 0 when none is pending. */
  windup: number;
}

const UP = new THREE.Vector3(0, 1, 0);

/** First-person combat: arcade targets, zombie waves and a duel against a bot. */
export class Arena {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(72, 1, 0.05, 140);
  mode: Mode = 'arcade';
  map: MapId = 'ruins';
  /** Set by the game from keys and mouse. */
  input = { x: 0, z: 0, fire: false, sprint: false };
  onShot: () => void = () => {};
  onHit: (killed: boolean) => void = () => {};
  onGunshot: (pan: number, volume: number) => void = () => {};
  onSaw: () => void = () => {};
  onHurt: () => void = () => {};
  onBanner: (key: string, value?: number) => void = () => {};
  onEnd: (result: Result) => void = () => {};
  running = false;
  onVoice: (kind: Voice, volume: number, pan: number, pitch: number) => void = () => {};
  private voiceGap = 0;

  private maps = new Map<MapId, GameMap>();
  private floor = createReflectiveFloor(HALF * 4, 1024);
  private sun = new THREE.DirectionalLight(0xffffff, 1.6);
  private viewmodel: Viewmodel;
  private bolts = new PhysicsManager(this.scene, 0x00d4ff);
  private enemyBolts = new PhysicsManager(this.scene, 0xff3020);
  private blood = new BloodFx(this.scene);
  private enemies: Enemy[] = [];
  private targets = [
    new Target(-3, 1.6, -9),
    new Target(3, 2.2, -11),
    new Target(0, 1.5, -13, 4, 0.9),
    new Target(-6, 2.6, -16, 2, 1.6),
    new Target(5, 3, -18, 4, 1.2),
  ];
  private stats!: Stats;
  private yaw = 0;
  private pitch = 0;
  private velocityY = 0;
  private height = 0;
  private health = 100;
  private ammo = 0;
  private magSize = 0;
  private reload = 0;
  private fuelLeft = 0;
  private reloadTime = 1.4;
  private cooldown = 0;
  private shake = 0;
  private deathTime = 0;
  private clock = 0;
  private score = 0;
  private shots = 0;
  private hits = 0;
  private kills = 0;
  private deaths = 0;
  private combo = 0;
  private wave = 0;
  private pause = 0;
  private time = ARCADE_TIME;

  constructor(factory: ComponentFactory) {
    this.viewmodel = new Viewmodel(factory);
    this.camera.rotation.order = 'YXZ';
    this.camera.add(this.viewmodel.group);
    // A faint sheen rather than a mirror.
    ((this.floor.children[1] as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.opacity.value = 0.18;
    this.sun.position.set(8, 16, 6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -HALF, right: HALF, top: HALF, bottom: -HALF });
    this.scene.add(this.camera, this.floor, this.sun, new THREE.HemisphereLight(0xbfd4f0, 0x40342c, 0.9));
    this.scene.fog = new THREE.Fog(0, 25, 75);
    for (const { id } of MAPS) {
      const map = createMap(id);
      this.maps.set(id, map);
      this.scene.add(map.scenery, map.cover);
    }
    for (const x of [-9, 9]) {
      const beam = createVolumetricLight(0xaac8ff, 9, 3, 0.08);
      beam.group.position.set(x, 9, -10);
      beam.light.castShadow = false;
      this.scene.add(beam.group);
    }
    for (const t of this.targets) {
      t.onHit = (points) => {
        this.hits++;
        this.combo++;
        this.score += points * Math.min(5, this.combo);
        this.onHit(true);
      };
      this.scene.add(t.group);
    }
    this.select('ruins');
  }

  private get solids(): THREE.Box3[] {
    return this.mode === 'arcade' ? [] : this.maps.get(this.map)!.solids;
  }

  select(id: MapId): void {
    this.map = id;
    for (const [key, map] of this.maps) {
      map.scenery.visible = key === id;
      map.cover.visible = key === id && this.mode !== 'arcade';
    }
    const map = this.maps.get(id)!;
    this.scene.background = new THREE.Color(map.sky);
    this.scene.fog!.color.set(map.sky);
    this.sun.color.set(map.sun);
    const base = this.floor.children[0] as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
    base.material.color.set(map.floor);
  }

  start(mode: Mode, map: MapId, builder: Builder): void {
    this.stop();
    this.mode = mode;
    this.select(map);
    this.stats = builder.stats();
    this.fuelLeft = this.stats.fuel * FUEL_CHARGES;
    this.reloadTime = 1.1 + Math.min(1.2, this.stats.weight / 30);
    this.viewmodel.prepare(builder);
    this.yaw = this.pitch = this.velocityY = this.height = this.shake = this.deathTime = 0;
    this.health = 100;
    this.magSize = this.stats.magazineSize;
    this.ammo = this.magSize;
    this.reload = this.cooldown = this.clock = 0;
    this.score = this.shots = this.hits = this.kills = this.deaths = this.combo = this.wave = 0;
    this.time = ARCADE_TIME;
    this.pause = 2;
    this.camera.position.set(0, EYE, mode === 'arcade' ? 4 : 15);
    for (const t of this.targets) {
      t.reset();
      t.group.visible = mode === 'arcade';
    }
    if (mode === 'duel') this.spawn('bot');
    this.running = true;
    this.onBanner(mode === 'zombie' ? 'Get ready' : mode === 'duel' ? 'First to 5 wins' : 'Hit the targets');
  }

  stop(): void {
    this.running = false;
    this.blood.clear();
    this.input = { x: 0, z: 0, fire: false, sprint: false };
    for (const e of this.enemies) this.scene.remove(e.body.group);
    this.enemies = [];
    this.bolts.clear();
    this.enemyBolts.clear();
  }

  look(dx: number, dy: number): void {
    if (!this.running || this.health <= 0) return;
    this.yaw -= dx * 0.0023;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0023, -1.4, 1.4);
  }

  jump(): void {
    if (this.running && this.health > 0 && this.height === 0) this.velocityY = 5;
  }

  startReload(): void {
    if (this.running && this.reload === 0 && this.magSize > 0 && this.ammo < this.magSize) this.reload = 0.001;
  }

  hud(): Hud {
    const info =
      this.mode === 'zombie' ? [`wave:${this.wave}`, `left:${this.enemies.filter((e) => !e.body.dead).length}`]
      : this.mode === 'duel' ? [`you:${this.kills}`, `bot:${this.deaths}`]
      : [`time:${Math.ceil(this.time)}`, `combo:x${Math.max(1, Math.min(5, this.combo))}`];
    return { health: Math.max(0, Math.ceil(this.health)), ammo: this.ammo, max: this.magSize, reloading: this.reload > 0, score: this.score, info };
  }

  update(dt: number): void {
    this.blood.update(dt);
    if (!this.running) return;
    this.clock += dt;
    this.shake = Math.max(0, this.shake - dt * 3);
    const alive = this.health > 0;
    let moving = false;

    if (alive) {
      moving = this.move(dt);
      if (this.reload > 0) {
        this.reload += dt / this.reloadTime;
        if (this.reload >= 1) {
          this.reload = 0;
          this.ammo = this.magSize;
        }
      }
      this.cooldown -= dt;
      if (this.input.fire && this.cooldown <= 0 && this.reload === 0) {
        // A build without a barrel but with a blade swings it instead of firing.
        if (!this.stats.hasBarrel && this.stats.melee > 0) this.swing();
        else this.shoot();
      }
    } else {
      this.deathTime += dt;
    }

    // Camera, including the fall when the player dies.
    const fall = Math.min(1, this.deathTime / 0.9);
    this.camera.position.y = THREE.MathUtils.lerp(EYE + this.height, 0.25, fall * fall);
    const jitter = this.shake * 0.035;
    this.camera.rotation.set(this.pitch * (1 - fall) + (Math.random() - 0.5) * jitter, this.yaw + (Math.random() - 0.5) * jitter, fall * 1.2);
    this.viewmodel.group.visible = fall < 0.4;
    this.viewmodel.update(dt, moving, this.reload, this.stats.stability);

    for (const t of this.targets) if (this.mode === 'arcade') t.update(dt, this.clock);
    this.updateEnemies(dt);
    this.updateBolts(dt);
    this.updateRules(dt);
  }

  private move(dt: number): boolean {
    this.velocityY -= 14 * dt;
    this.height = Math.max(0, this.height + this.velocityY * dt);
    if (this.height === 0) this.velocityY = Math.max(0, this.velocityY);
    const wish = new THREE.Vector3(this.input.x, 0, this.input.z);
    if (!wish.lengthSq()) return false;
    wish.normalize().applyAxisAngle(UP, this.yaw).multiplyScalar((this.input.sprint ? 7 : 4.5) * dt);
    const p = this.camera.position;
    p.add(wish);
    this.collide(p, 0.4, this.height);
    if (this.mode === 'arcade') {
      p.x = THREE.MathUtils.clamp(p.x, -8, 8);
      p.z = THREE.MathUtils.clamp(p.z, -3, 10);
    }
    return true;
  }

  /** Pushes a circle out of the cover boxes and keeps it inside the walls. */
  private collide(p: THREE.Vector3, radius: number, feet = 0): void {
    for (const box of this.solids) {
      if (feet >= box.max.y) continue;
      const left = p.x - (box.min.x - radius);
      const right = box.max.x + radius - p.x;
      const back = p.z - (box.min.z - radius);
      const front = box.max.z + radius - p.z;
      const least = Math.min(left, right, back, front);
      if (least <= 0) continue;
      if (least === left) p.x -= left;
      else if (least === right) p.x += right;
      else if (least === back) p.z -= back;
      else p.z += front;
    }
    p.x = THREE.MathUtils.clamp(p.x, -HALF + 0.6, HALF - 0.6);
    p.z = THREE.MathUtils.clamp(p.z, -HALF + 0.6, HALF - 0.6);
  }

  /** Distance to the first cover box or the floor along a ray. */
  private wallDistance(ray: THREE.Ray, max: number): number {
    const hit = new THREE.Vector3();
    let best = max;
    for (const box of this.solids) if (ray.intersectBox(box, hit)) best = Math.min(best, ray.origin.distanceTo(hit));
    if (ray.direction.y < 0) best = Math.min(best, -ray.origin.y / ray.direction.y);
    return best;
  }

  private blocked = (a: THREE.Vector3, b: THREE.Vector3): boolean => {
    const length = a.distanceTo(b);
    const ray = new THREE.Ray(a, b.clone().sub(a).normalize());
    return this.wallDistance(ray, length + 1) <= length || Math.abs(b.x) > HALF + 6 || Math.abs(b.z) > HALF + 6;
  };

  /** Melee: a short forward strike that hits every enemy in reach. The chainsaw burns fuel and needs a tank. */
  melee(): void {
    if (this.running && this.cooldown <= 0 && this.health > 0 && this.stats.melee > 0 && !this.stats.hasBarrel) this.swing();
  }

  private swing(): void {
    const chainsaw = this.stats.hasChainsaw;
    if (chainsaw && this.fuelLeft <= 0) return;
    this.cooldown = chainsaw ? 0.35 : 0.5;
    if (chainsaw) {
      this.fuelLeft--;
      this.onSaw();
      this.shake = 0.6;
    }
    this.viewmodel.shoot();
    const range = chainsaw ? 2.4 : 2.0;
    const eye = this.camera.position.clone();
    const forward = this.camera.getWorldDirection(new THREE.Vector3());
    const tip = eye.clone().addScaledVector(forward, range);
    const damage = 8 + this.stats.melee * 2.5;
    for (const e of this.enemies) this.strike(e, eye, tip, damage);
  }

  private shoot(): void {
    if (this.magSize === 0) {
      if (this.stats.electricMissingGenerator) this.onBanner('The electric magazine needs a mini generator');
      else this.onBanner('Add a magazine to the build to fire');
      this.cooldown = 0.6;
      return;
    }
    if (this.ammo <= 0) return this.startReload();
    this.ammo--;
    this.shots++;
    this.cooldown = 1 / Math.max(2, this.stats.fireRate);
    this.viewmodel.shoot();
    this.onShot();
    this.scene.updateMatrixWorld(true);

    // Aim at what is under the crosshair, then send the bolt from the muzzle to it.
    const ray = new THREE.Ray(this.camera.position.clone(), this.camera.getWorldDirection(new THREE.Vector3()));
    let distance = this.wallDistance(ray, 60);
    const point = new THREE.Vector3();
    for (const e of this.enemies) {
      if (e.body.dead) continue;
      const s = e.body.scale;
      const centre = e.body.group.position.clone().setY(1.1 * s);
      if (ray.intersectSphere(new THREE.Sphere(centre, 0.75 * s), point)) distance = Math.min(distance, ray.origin.distanceTo(centre));
    }
    if (this.mode === 'arcade') {
      for (const t of this.targets) {
        const hit = t.pick(ray);
        if (hit) distance = Math.min(distance, ray.origin.distanceTo(hit) + 0.3);
      }
    }
    const aim = ray.at(distance, new THREE.Vector3());
    const origin = this.viewmodel.muzzle.getWorldPosition(new THREE.Vector3());
    const spread = ((100 - this.stats.accuracy) / 100) * 0.025 * origin.distanceTo(aim);
    const direction = aim.add(new THREE.Vector3().randomDirection().multiplyScalar(spread)).sub(origin).normalize();
    this.bolts.fire(origin, direction, 45 + this.stats.power * 0.4);
    if (this.ammo === 0) this.startReload();
  }

  private updateBolts(dt: number): void {
    this.bolts.update(
      dt,
      (a, b) => (this.mode === 'arcade' ? this.targets.some((t) => t.test(a, b)) : this.enemies.some((e) => this.strike(e, a, b))),
      this.blocked,
      () => (this.combo = 0),
    );
    this.enemyBolts.update(
      dt,
      (a, b) => {
        const chest = this.camera.position.clone().setY(this.camera.position.y - 0.45);
        const closest = new THREE.Line3(a, b).closestPointToPoint(chest, true, new THREE.Vector3());
        if (this.health <= 0 || Math.hypot(closest.x - chest.x, closest.z - chest.z) > 0.45 || Math.abs(closest.y - chest.y) > 0.8) return false;
        this.damage(12);
        return true;
      },
      this.blocked,
    );
  }

  private speak(e: Enemy, kind: Voice): void {
    if (this.mode !== 'zombie') return;
    const to = e.body.group.position.clone().sub(this.camera.position);
    const distance = to.length();
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.onVoice(kind, 1 / (1 + distance * 0.12), THREE.MathUtils.clamp(to.dot(right) / (distance || 1), -1, 1), e.pitch);
  }

  private gunshotFrom(at: THREE.Vector3): void {
    const to = at.clone().sub(this.camera.position);
    const distance = to.length();
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.onGunshot(THREE.MathUtils.clamp(to.dot(right) / (distance || 1), -1, 1), 1 / (1 + distance * 0.1));
  }

  private strike(e: Enemy, a: THREE.Vector3, b: THREE.Vector3, damage?: number): boolean {
    if (e.body.dead) return false;
    const s = e.body.scale;
    const path = new THREE.Line3(a, b);
    const near = (y: number, radius: number) => {
      const centre = e.body.group.position.clone().setY(y * s);
      return path.closestPointToPoint(centre, true, new THREE.Vector3()).distanceTo(centre) <= radius * s;
    };
    // Figures with bones report their own zones (head, torso, arms, legs); the others use fixed heights.
    const zones = e.body.limbs?.();
    let zone: LimbZone | undefined;
    if (zones) {
      let best = Infinity;
      for (const z of zones) {
        const d = path.closestPointToPoint(z.pos, true, new THREE.Vector3()).distanceTo(z.pos);
        if (d <= z.radius && d < best) {
          best = d;
          zone = z;
        }
      }
      if (!zone) return false;
    }
    const headshot = zone ? zone.part === 'head' : near(1.76, 0.27);
    if (!zone && !headshot && !near(1.2, 0.42) && !near(0.55, 0.36)) return false;
    this.hits++;
    const raw = damage ?? 14 + this.stats.power * 0.7;
    e.health -= raw * (headshot ? 2.2 : 1);
    e.body.hurt();
    let killed = e.health <= 0;
    const wound = zone ? zone.pos.clone() : e.body.group.position.clone().setY((headshot ? 1.6 : 1.2) * s);
    const push = b.clone().sub(a).normalize();
    // Tearing parts off: a strong shot takes the head, repeated hits take limbs, and two lost legs drop it to crawl.
    if (zone && zone.part !== 'torso') {
      const part = zone.part;
      const boss = s >= 1.4;
      const wounds = (e.wounds[part] = (e.wounds[part] ?? 0) + raw);
      const enough = part === 'head' ? (boss ? wounds >= 90 : raw * 2.2 >= 40) : wounds >= 40;
      const at = enough ? e.body.sever?.(part) : null;
      if (at) {
        const color = boss ? 0x8d7f74 : 0xb59a86;
        const fly = push.clone().multiplyScalar(5).add(new THREE.Vector3((Math.random() - 0.5) * 3, 2.5 + Math.random() * 2, (Math.random() - 0.5) * 3));
        this.blood.gib(at, fly, part === 'head' ? 'head' : 'limb', part === 'head' ? (boss ? 1.6 : 1) : part.startsWith('leg') ? 1.5 : 1.1, color);
        this.blood.burst(at, 22, 1.4, false);
        if (part === 'head') {
          e.health = 0;
          killed = true;
        } else if (part === 'legL' || part === 'legR') {
          e.legsLost++;
          if (e.legsLost === 1) e.speed *= 0.55;
          else if (!e.crawling) {
            e.crawling = true;
            e.speed = Math.max(0.5, e.speed * 0.55);
            e.damage *= 0.7;
            e.body.crawl?.();
          }
        }
      }
    }
    // Blood sprays from the hit point; a kill sprays more and leaves a pool.
    this.blood.burst(wound, killed ? 26 : 8, killed ? 1.5 : 0.8, killed);
    if (killed) {
      e.body.die();
      this.speak(e, 'death');
      this.kills++;
      this.score += (headshot ? 150 : 100) * (this.mode === 'duel' ? 3 : 1);
      if (this.mode === 'duel') this.onBanner('Bot destroyed');
      else if (headshot) this.onBanner('Headshot');
    }
    this.onHit(killed);
    return true;
  }

  private damage(amount: number): void {
    if (this.health <= 0) return;
    this.health -= amount;
    this.shake = 1;
    this.onHurt();
    if (this.health <= 0) {
      this.health = 0;
      this.input.fire = false;
      this.deaths++;
      this.onBanner('You died');
    }
  }

  private spawn(look: Look): void {
    // Real model when it loaded; the primitive figure otherwise. The bot keeps its own look.
    const body: Body =
      look === 'bot'
        ? humanModelReady() ? new GlbHuman(look) : new Humanoid(look)
        : createZombie(look) ?? new Humanoid(look);
    const spot = new THREE.Vector3();
    // Far from the player and not inside cover.
    for (let i = 0; i < 30; i++) {
      const angle = Math.random() * Math.PI * 2;
      spot.set(Math.sin(angle) * (HALF - 2), 0, Math.cos(angle) * (HALF - 2));
      if (spot.distanceTo(this.camera.position) > 14) break;
    }
    body.group.position.copy(spot);
    this.scene.add(body.group);
    const w = this.wave;
    const base = look === 'runner' ? { health: 45, speed: 3.4, damage: 8 } : look === 'brute' ? { health: 420, speed: 2.4, damage: 34 } : look === 'bot' ? { health: 100, speed: 2.8, damage: 0 } : { health: 70, speed: 1.8, damage: 13 };
    this.enemies.push({ body, health: base.health + w * 6, speed: base.speed + w * 0.08, damage: base.damage, cooldown: 1.5,
      ammo: BOT_MAGAZINE, reload: 0, windup: 0, wounds: {}, legsLost: 0, crawling: false,
      side: 1,
      pitch: (look === 'brute' ? 0.65 : look === 'runner' ? 1.35 : 1) * (0.85 + Math.random() * 0.3),
      moanIn: Math.random() * 4,
    });
  }

  private updateEnemies(dt: number): void {
    this.voiceGap -= dt;
    const player = this.camera.position.clone().setY(0);
    for (const e of this.enemies) {
      const p = e.body.group.position;
      if (e.body.dead) {
        e.body.update(dt, false, false);
        continue;
      }
      const to = player.clone().sub(p);
      const distance = to.length();
      to.normalize();
      e.body.group.rotation.y = Math.atan2(to.x, to.z);
      e.cooldown -= dt;
      let moving = false;
      let attacking = false;
      const step = new THREE.Vector3();
      if (this.mode === 'duel') {
        const eye = p.clone().setY(1.4);
        const sight = this.camera.position.clone().sub(eye);
        const length = sight.length();
        const sees = this.wallDistance(new THREE.Ray(eye, sight.clone().normalize()), length + 1) > length;
        if (Math.random() < dt * 0.6) e.side *= -1;
        step.set(to.z, 0, -to.x).multiplyScalar(e.side * (sees ? 0.8 : 1));
        if (!sees || distance > 12) step.add(to);
        else if (distance < 6) step.sub(to);
        // Bots shoot from a magazine and reload when it runs dry.
        if (e.reload > 0) {
          e.reload -= dt;
          if (e.reload <= 0) {
            e.reload = 0;
            e.ammo = BOT_MAGAZINE;
          }
        } else if (sees && e.cooldown <= 0 && this.health > 0 && this.pause <= 0) {
          if (e.ammo <= 0) {
            e.reload = BOT_RELOAD;
          } else {
            e.ammo--;
            e.cooldown = 0.25 + Math.random() * 0.25;
            const aim = sight.normalize().add(new THREE.Vector3().randomDirection().multiplyScalar(0.045)).normalize();
            this.enemyBolts.fire(eye.addScaledVector(aim, 0.8), aim, 24);
            this.gunshotFrom(p);
          }
        }
        moving = true;
      } else if (distance > 1.1 * e.body.scale) {
        step.copy(to);
        moving = this.health > 0;
      } else {
        attacking = true;
        // A swing winds up for a moment, then lands only if the player is still in reach.
        if (e.windup <= 0 && e.cooldown <= 0 && this.health > 0) {
          e.cooldown = 1.2;
          e.windup = 0.55;
          e.body.swipe?.();
          this.speak(e, e.speed > 3 ? 'shriek' : 'attack');
        }
      }
      if (e.windup > 0) {
        e.windup -= dt;
        if (e.windup <= 0 && this.health > 0 && distance <= 1.3 * e.body.scale) this.damage(e.damage);
      }
      if (moving) {
        const before = p.clone();
        p.addScaledVector(step.normalize(), e.speed * dt);
        this.collide(p, 0.45 * e.body.scale);
        // Slide around cover instead of pushing into it.
        if (p.distanceTo(before) < e.speed * dt * 0.4) {
          p.addScaledVector(new THREE.Vector3(to.z, 0, -to.x), e.side * e.speed * dt);
          this.collide(p, 0.45 * e.body.scale);
          if (p.distanceTo(before) < e.speed * dt * 0.4) e.side *= -1;
        }
        for (const other of this.enemies) {
          const gap = p.clone().sub(other.body.group.position);
          const d = gap.length();
          if (other !== e && !other.body.dead && d > 0 && d < 0.7) p.addScaledVector(gap, (0.7 - d) / d / 2);
        }
      }
      // Moans, spaced out so that a horde does not turn into noise.
      e.moanIn -= dt;
      if (this.mode === 'zombie' && e.moanIn <= 0 && this.voiceGap <= 0) {
        this.speak(e, e.body.scale >= 1.3 ? 'roar' : 'moan');
        e.moanIn = 3 + Math.random() * 5;
        this.voiceGap = 0.45;
      }
      e.body.update(dt, moving, attacking);
    }
  }

  private updateRules(dt: number): void {
    if (this.pause > 0) this.pause -= dt;
    if (this.health <= 0) {
      if (this.deathTime < 2.2) return;
      if (this.mode === 'duel' && this.deaths < DUEL_GOAL) {
        this.health = 100;
        this.deathTime = 0;
        this.ammo = this.magSize;
        this.reload = 0;
        this.pause = 1.5;
        this.camera.position.set(0, EYE, 15);
        this.yaw = this.pitch = 0;
        this.enemyBolts.clear();
        return;
      }
      return this.finish(false, true);
    }

    if (this.mode === 'arcade') {
      this.time = Math.max(0, this.time - dt);
      if (this.time === 0 && this.bolts.activeBolts === 0) this.finish(true, false);
    } else if (this.mode === 'zombie') {
      for (const e of this.enemies.filter((x) => x.body.gone)) this.scene.remove(e.body.group);
      this.enemies = this.enemies.filter((x) => !x.body.gone);
      if (!this.enemies.some((x) => !x.body.dead) && this.pause <= 0) {
        this.wave++;
        if (this.wave > 1) this.health = Math.min(100, this.health + 30);
        this.onBanner('Wave', this.wave);
        const count = Math.min(24, 3 + this.wave * 2);
        for (let i = 0; i < count; i++) {
          this.spawn(this.wave > 2 && i % 7 === 6 ? 'brute' : this.wave > 1 && i % 3 === 2 ? 'runner' : 'zombie');
        }
        this.pause = 3;
      }
    } else {
      const bot = this.enemies[0];
      if (bot.body.gone) {
        if (this.kills >= DUEL_GOAL) return this.finish(true, false);
        this.scene.remove(bot.body.group);
        this.enemies = [];
        this.spawn('bot');
        this.pause = 1;
      }
    }
  }

  private finish(won: boolean, died: boolean): void {
    this.running = false;
    this.input.fire = false;
    const key = `gid.best.${this.mode}`;
    let best = 0;
    try {
      best = Number(localStorage.getItem(key)) || 0;
      if (this.score > best) localStorage.setItem(key, String(this.score));
    } catch {
      /* storage blocked */
    }
    this.onEnd({
      mode: this.mode,
      won,
      died,
      score: this.score,
      kills: this.kills,
      wave: this.wave,
      accuracy: this.shots ? Math.round((Math.min(this.hits, this.shots) / this.shots) * 100) : 0,
      record: this.score > best,
    });
  }
}

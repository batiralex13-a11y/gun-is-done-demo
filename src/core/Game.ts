import * as THREE from 'three';
import { CATALOG } from '../components/ComponentCatalog';
import { ComponentFactory } from '../components/ComponentFactory';
import { MaterialManager } from '../materials/MaterialManager';
import { Arena, type Mode } from '../arena/Arena';
import type { MapId } from '../arena/maps';
import { SaveManager } from '../storage/SaveManager';
import { t } from '../ui/i18n';
import { UIManager, type Actions } from '../ui/UIManager';
import { Workshop } from '../workshop/Workshop';
import { CameraController } from './CameraController';
import { SceneManager, type Quality } from './SceneManager';
import { Sound } from './Sound';

type Screen = 'menu' | 'workshop' | 'modes' | 'combat';

/** A starter construction so the first launch is not an empty bench. */
const STARTER = JSON.stringify({
  parts: [
    ['mechanical', 'aluminum', [-3, 4, -1]],
    ['barrel', 'steel', [1, 5, -1]],
    ['handle', 'wood', [-2, 0, -1]],
    ['energy', 'copper', [-6, 4, -1]],
    ['magazine', 'steel', [-6, 0, -1]],
  ].map(([type, material, pos]) => ({ type, material, pos, color: '#ffffff', rot: [0, 0, 0] })),
});

export class Game {
  private factory = new ComponentFactory(new MaterialManager());
  private workshop = new Workshop(this.factory);
  private arena = new Arena(this.factory);
  private paused = false;
  private last: [Mode, MapId] = ['arcade', 'ruins'];
  private saves = new SaveManager();
  private sound = new Sound();
  private view: SceneManager;
  private cameras: CameraController;
  private ui: UIManager;
  private mode: Screen = 'menu';
  private pointer = new THREE.Raycaster();
  private down = new THREE.Vector2();
  private held = new Set<string>();

  constructor(container: HTMLElement) {
    this.cameras = new CameraController(container);
    this.view = new SceneManager(container, [this.workshop.scene, this.arena.scene], this.cameras.camera);
    this.ui = new UIManager(this.actions());

    this.workshop.onUpdate = () => {
      this.ui.update(this.workshop.builder.stats(), this.workshop.selected(), this.workshop.placement.type);
      if (this.workshop.placement.moving === undefined) this.saves.autosave(this.workshop.builder.serialize());
    };
    try {
      this.workshop.builder.load(this.saves.restore() ?? STARTER, false);
    } catch {
      this.workshop.builder.load(STARTER, false);
    }
    this.arena.onShot = () => this.sound.shot();
    this.arena.onHit = (killed) => {
      this.sound.hit(killed ? 4 : 1);
      this.ui.hitMarker(killed);
    };
    // Bosses roar with the recorded growl when it loaded; everything else uses the synthesized voices.
    this.sound.loadClip('growl', `${import.meta.env.BASE_URL}assets/sounds/growl.mp3`);
    // Optional: drop a boss scream at public/assets/sounds/boss.mp3 and bosses use it for their roar.
    this.sound.loadClip('boss', `${import.meta.env.BASE_URL}assets/sounds/boss.mp3`);
    this.sound.loadClip('battle', `${import.meta.env.BASE_URL}assets/sounds/battle.mp3`);
    // Groans, bites and roars use the recorded growl (pitched) when it loaded; deaths and runner shrieks stay synthesized.
    this.arena.onVoice = (kind, volume, pan, pitch) => {
      if (kind === 'roar' && this.sound.hasClip('boss')) {
        this.sound.clip('boss', volume * 0.6, pan, pitch);
      } else if (this.sound.hasClip('growl') && kind !== 'death' && kind !== 'shriek') {
        const rate = kind === 'roar' ? 0.6 : kind === 'attack' ? 1.25 : 0.85;
        // The recording is loud, so each voice gets its own quieter level.
        const level = kind === 'roar' ? 0.45 : kind === 'attack' ? 0.3 : 0.2;
        this.sound.clip('growl', volume * level, pan, rate * pitch * (0.9 + Math.random() * 0.2));
      } else {
        this.sound.voice(kind, volume, pan, pitch);
      }
    };
    this.arena.onGunshot = (pan, volume) => this.sound.gun(pan, volume);
    this.arena.onSaw = () => this.sound.saw();
    this.arena.onHurt = () => {
      this.sound.hurt();
      this.ui.hurt();
    };
    this.arena.onBanner = (key, value) => this.ui.banner(key, value);
    this.arena.onEnd = (result) => {
      this.sound.stopClips();
      this.sound.stopLoop();
      document.exitPointerLock?.();
      this.ui.results(result);
    };

    this.view.setQuality(this.storedQuality());
    this.bindInput();
    addEventListener('resize', () => this.resize());
    this.resize();

    const clock = new THREE.Clock();
    this.view.renderer.setAnimationLoop(() => this.frame(Math.min(clock.getDelta(), 0.05), clock.elapsedTime));
  }

  private frame(dt: number, time: number): void {
    if (this.mode === 'combat') {
      const a = this.arena;
      if (!this.paused) a.update(dt);
      this.ui.hud(a.hud());
      this.view.render(a.scene, a.camera);
    } else {
      this.cameras.controls.update();
      this.workshop.update(time);
      this.view.render(this.workshop.scene, this.cameras.camera);
    }
  }

  private setMode(mode: Screen): void {
    this.mode = mode;
    this.paused = false;
    this.workshop.cancel();
    this.held.clear();
    if (mode !== 'combat') {
      this.arena.stop();
      this.sound.stopLoop();
      this.sound.stopClips();
      document.exitPointerLock?.();
    }
    this.cameras.controls.enabled = mode === 'workshop';
    this.ui.screen(mode);
  }

  private startCombat(mode: Mode, map: MapId): void {
    this.last = [mode, map];
    this.setMode('combat');
    // A new round starts clean: no zombie sounds left over, and the battle ambience only in a duel.
    this.sound.stopClips();
    this.sound.stopLoop();
    if (mode === 'duel') this.sound.startLoop('battle', 0.35);
    this.arena.start(mode, map, this.workshop.builder);
    this.lock();
  }

  private lock(): void {
    try {
      const request = this.view.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
      request?.catch(() => {});
    } catch {
      /* the mouse still aims without the lock */
    }
  }

  private setPaused(paused: boolean): void {
    if (this.mode !== 'combat' || !this.arena.running || paused === this.paused) return;
    this.paused = paused;
    this.held.clear();
    this.readKeys();
    this.arena.input.fire = false;
    if (paused) {
      document.exitPointerLock?.();
      this.ui.pause();
    } else {
      this.ui.close();
      this.lock();
    }
  }

  private readKeys(): void {
    const any = (...codes: string[]) => (codes.some((c) => this.held.has(c)) ? 1 : 0);
    const input = this.arena.input;
    input.x = any('KeyD', 'ArrowRight') - any('KeyA', 'ArrowLeft');
    input.z = any('KeyS', 'ArrowDown') - any('KeyW', 'ArrowUp');
    input.sprint = !!any('ShiftLeft', 'ShiftRight');
  }

  private resize(): void {
    for (const camera of [this.cameras.camera, this.arena.camera]) {
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
    }
    this.view.resize();
  }

  private storedQuality(): Quality {
    try {
      const q = localStorage.getItem('gid.quality');
      if (q === 'low' || q === 'medium' || q === 'high') return q;
    } catch {
      /* storage blocked */
    }
    return 'high';
  }

  private actions(): Actions {
    const w = () => this.workshop;
    return {
      play: (fresh) => {
        if (fresh) w().builder.clear();
        this.setMode('workshop');
      },
      menu: () => this.setMode('menu'),
      build: () => this.setMode('workshop'),
      test: () => {
        if (!w().builder.stats().hasBarrel) return this.ui.toast(t('Add a Metal Barrel to run a test'));
        this.setMode('modes');
      },
      start: (mode, map) => this.startCombat(mode, map),
      restart: () => this.startCombat(...this.last),
      resume: () => this.setPaused(false),
      leave: () => this.setMode('modes'),
      save: (name) => this.ui.toast(this.saves.save(name, w().builder.serialize()) ? `${t('Saved')}: ${name}` : t('Browser storage is unavailable')),
      load: (project) => this.loadJson(project.data),
      deleteProject: (name) => this.saves.remove(name),
      projects: () => this.saves.list(),
      exportJson: () => {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([w().builder.serialize()], { type: 'application/json' }));
        link.download = 'gun-is-done-build.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      },
      importJson: (text) => this.loadJson(text),
      sound: (on) => {
        if (on !== undefined) this.sound.set(on);
        return this.sound.enabled;
      },
      refresh: () => w().onUpdate(),
      choose: (type) => w().choose(type),
      paint: (material, color) => w().paint(material, color),
      rotate: (axis) => w().rotate(axis),
      move: () => w().startMove(),
      remove: () => w().remove(),
      undo: () => w().builder.undo(),
      redo: () => w().builder.redo(),
      clear: () => w().builder.clear(),
      view: (view) => this.cameras.view(view),
      zoom: (factor) => this.cameras.zoom(factor),
      snap: (step) => (w().placement.step = step),
      grid: (visible) => (w().grid.visible = visible),
      quality: (quality) => {
        this.view.setQuality(quality);
        try {
          localStorage.setItem('gid.quality', quality);
        } catch {
          /* storage blocked */
        }
      },
    };
  }

  private loadJson(json: string): void {
    try {
      this.workshop.cancel();
      this.workshop.builder.load(json);
      this.setMode('workshop');
      this.ui.toast(t('Project loaded'));
    } catch {
      this.ui.toast(t('This file is not a valid construction'));
    }
  }

  private bindInput(): void {
    const canvas = this.view.renderer.domElement;
    const ray = (e: PointerEvent) => {
      this.pointer.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), this.cameras.camera);
      return this.pointer.ray;
    };
    canvas.addEventListener('pointerdown', (e) => {
      this.down.set(e.clientX, e.clientY);
      if (this.mode === 'combat' && e.button === 0 && !this.paused && this.arena.running) {
        if (!document.pointerLockElement) this.lock();
        this.arena.input.fire = true;
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.mode === 'workshop') this.workshop.hover(ray(e));
    });
    addEventListener('mousemove', (e) => {
      if (this.mode === 'combat' && !this.paused) this.arena.look(e.movementX, e.movementY);
    });
    addEventListener('pointerup', (e) => {
      this.arena.input.fire = false;
      const click = canvas.parentElement!.contains(e.target as Node) && e.button === 0 && this.down.distanceTo(new THREE.Vector2(e.clientX, e.clientY)) < 5;
      if (click && this.mode === 'workshop') this.workshop.click(ray(e));
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => this.onKey(e));
    addEventListener('keyup', (e) => {
      this.held.delete(e.code);
      this.readKeys();
    });
    // The browser releases the mouse on Esc: treat that as pause.
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement) this.setPaused(true);
    });
    addEventListener('blur', () => {
      this.held.clear();
      this.readKeys();
      this.setPaused(true);
    });
  }

  private onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
    if (this.mode === 'combat') {
      if (e.ctrlKey || e.metaKey || /^F\d+$/.test(e.code)) return;
      e.preventDefault();
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (!e.repeat) this.setPaused(!this.paused);
      } else if (!this.paused) {
        this.held.add(e.code);
        this.readKeys();
        if (e.code === 'KeyR') this.arena.startReload();
        if (e.code === 'KeyF') this.arena.melee();
        if (e.code === 'Space') this.arena.jump();
      }
      return;
    }
    if (e.code === 'Escape') {
      if (this.ui.modalOpen) this.ui.close();
      else this.workshop.cancel();
      return;
    }
    if (this.mode !== 'workshop' || this.ui.modalOpen) return;
    const w = this.workshop;
    if (e.ctrlKey || e.metaKey) {
      if (e.code === 'KeyZ') w.builder.undo();
      else if (e.code === 'KeyY') w.builder.redo();
      else return;
      e.preventDefault();
      return;
    }
    const keys: Record<string, () => void> = {
      KeyR: () => w.rotate(1),
      KeyT: () => w.rotate(2),
      KeyG: () => w.startMove(),
      Delete: () => w.remove(),
      Backspace: () => w.remove(),
      ArrowLeft: () => w.nudge(-1, 0, 0),
      ArrowRight: () => w.nudge(1, 0, 0),
      ArrowUp: () => w.nudge(0, 0, -1),
      ArrowDown: () => w.nudge(0, 0, 1),
      PageUp: () => w.nudge(0, 1, 0),
      PageDown: () => w.nudge(0, -1, 0),
    };
    const part = e.code.startsWith('Digit') ? CATALOG[Number(e.code.slice(5)) - 1] : undefined;
    if (part) w.choose(part.id);
    else if (keys[e.code]) {
      keys[e.code]();
      e.preventDefault();
    }
  }
}

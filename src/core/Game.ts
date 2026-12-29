import * as THREE from 'three';
import { CATALOG } from '../components/ComponentCatalog';
import { ComponentFactory } from '../components/ComponentFactory';
import { MaterialManager } from '../materials/MaterialManager';
import { ShootingRange } from '../shooting-range/ShootingRange';
import { SaveManager } from '../storage/SaveManager';
import { t } from '../ui/i18n';
import { UIManager, type Actions } from '../ui/UIManager';
import { Workshop } from '../workshop/Workshop';
import { CameraController } from './CameraController';
import { SceneManager, type Quality } from './SceneManager';
import { Sound } from './Sound';

/** A starter construction so the first launch is not an empty bench. */
const STARTER = JSON.stringify({
  parts: [
    ['mechanical', 'aluminum', [-3, 4, -1]],
    ['barrel', 'steel', [1, 5, -1]],
    ['handle', 'wood', [-2, 0, -1]],
    ['energy', 'copper', [-6, 4, -1]],
  ].map(([type, material, pos]) => ({ type, material, pos, color: '#ffffff', rot: [0, 0, 0] })),
});

export class Game {
  private factory = new ComponentFactory(new MaterialManager());
  private workshop = new Workshop(this.factory);
  private range = new ShootingRange(this.factory);
  private saves = new SaveManager();
  private sound = new Sound();
  private view: SceneManager;
  private cameras: CameraController;
  private ui: UIManager;
  private mode: 'menu' | 'workshop' | 'range' = 'menu';
  private pointer = new THREE.Raycaster();
  private down = new THREE.Vector2();
  private cursor = new THREE.Vector2(0, 0.1);
  private held = new Set<string>();

  constructor(container: HTMLElement) {
    this.cameras = new CameraController(container);
    this.view = new SceneManager(container, [this.workshop.scene, this.range.scene], this.cameras.camera);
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
    this.range.onFinish = (result) => this.ui.results(result);
    this.range.onShot = () => this.sound.shot();
    this.range.onHit = (points, combo, at) => {
      this.sound.hit(Math.min(5, combo));
      const p = at.project(this.range.camera);
      this.ui.popup(((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight, `+${points}`);
    };

    this.view.setQuality(this.storedQuality());
    this.bindInput();
    addEventListener('resize', () => this.resize());
    this.resize();

    const clock = new THREE.Clock();
    this.view.renderer.setAnimationLoop(() => this.frame(Math.min(clock.getDelta(), 0.05), clock.elapsedTime));
  }

  private frame(dt: number, time: number): void {
    if (this.mode === 'range') {
      const r = this.range;
      r.update(dt, time);
      r.aimAt(this.aimRay());
      this.ui.hud(r.timeLeft, r.score, r.hits, r.shots, r.running, r.combo, r.best);
      this.view.render(r.scene, r.camera);
    } else {
      this.cameras.controls.update();
      this.workshop.update(time);
      this.view.render(this.workshop.scene, this.cameras.camera);
    }
  }

  /** Re-aim every frame: targets move and the camera steps sideways. */
  private aimRay(): THREE.Ray {
    this.pointer.setFromCamera(this.cursor, this.range.camera);
    return this.pointer.ray;
  }

  private setMode(mode: 'menu' | 'workshop' | 'range'): void {
    this.mode = mode;
    this.workshop.cancel();
    this.held.clear();
    this.range.strafe = 0;
    this.range.firing = false;
    this.cameras.controls.enabled = mode === 'workshop';
    this.ui.screen(mode);
  }

  private resize(): void {
    for (const camera of [this.cameras.camera, this.range.camera]) {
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
        w().cancel();
        this.range.prepare(w().builder);
        this.setMode('range');
      },
      startTest: () => {
        this.ui.close();
        this.range.start();
      },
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
      const camera = this.mode === 'range' ? this.range.camera : this.cameras.camera;
      this.cursor.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
      this.pointer.setFromCamera(this.cursor, camera);
      return this.pointer.ray;
    };
    canvas.addEventListener('pointerdown', (e) => {
      this.down.set(e.clientX, e.clientY);
      if (this.mode === 'range' && e.button === 0) {
        this.range.aimAt(ray(e));
        this.range.firing = true;
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.mode === 'range') this.range.aimAt(ray(e));
      else if (this.mode === 'workshop') this.workshop.hover(ray(e));
    });
    addEventListener('pointerup', (e) => {
      this.range.firing = false;
      const click = canvas.parentElement!.contains(e.target as Node) && e.button === 0 && this.down.distanceTo(new THREE.Vector2(e.clientX, e.clientY)) < 5;
      if (click && this.mode === 'workshop') this.workshop.click(ray(e));
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => this.onKey(e));
    addEventListener('keyup', (e) => this.strafe(e.code, false));
    addEventListener('blur', () => {
      this.held.clear();
      this.range.strafe = 0;
      this.range.firing = false;
    });
  }

  private strafe(code: string, pressed: boolean): void {
    if (pressed) this.held.add(code);
    else this.held.delete(code);
    const any = (...codes: string[]) => (codes.some((c) => this.held.has(c)) ? 1 : 0);
    this.range.strafe = any('KeyD', 'ArrowRight') - any('KeyA', 'ArrowLeft');
  }

  private onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
    if (e.code === 'Escape') {
      if (this.ui.modalOpen) this.ui.close();
      else this.workshop.cancel();
      return;
    }
    if (this.mode === 'range') this.strafe(e.code, true);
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

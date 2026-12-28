import { CATALOG, partDef, type PartType } from '../components/ComponentCatalog';
import { MATERIALS, type MaterialId } from '../materials/MaterialManager';
import type { Quality } from '../core/SceneManager';
import type { View } from '../core/CameraController';
import type { Project } from '../storage/SaveManager';
import type { PlacedPart, Stats } from '../workshop/Builder';
import type { Result } from '../shooting-range/ShootingRange';

export interface Actions {
  play(fresh: boolean): void;
  menu(): void;
  build(): void;
  test(): void;
  save(name: string): void;
  load(project: Project): void;
  deleteProject(name: string): void;
  projects(): Project[];
  exportJson(): void;
  importJson(text: string): void;
  choose(type: PartType): void;
  paint(material: MaterialId | null, color: string): void;
  rotate(axis: 1 | 2): void;
  move(): void;
  remove(): void;
  undo(): void;
  redo(): void;
  clear(): void;
  view(view: View): void;
  zoom(factor: number): void;
  snap(step: number): void;
  grid(visible: boolean): void;
  quality(quality: Quality): void;
  startTest(): void;
}

const COLORS = ['#ffffff', '#ff6b1a', '#00d4ff', '#d63c3c', '#4caf6a', '#e8c547', '#50545c'];

/** All DOM. Names typed by the player are only ever set through textContent. */
export class UIManager {
  private root = document.getElementById('ui-root')!;
  private material: MaterialId | null = null;
  private color = COLORS[0];
  private toastTimer = 0;

  constructor(private actions: Actions) {
    this.root.innerHTML = `
    <section id="menu" class="overlay">
      <div class="card menu-card">
        <h1><b>GUN</b> IS <i>DONE</i></h1>
        <p>Modular block workshop &amp; arcade testing range</p>
        <button class="primary" data-a="continue">CONTINUE</button>
        <button data-a="new">NEW BUILD</button>
        <button data-a="load">LOAD PROJECT</button>
        <button data-a="settings">SETTINGS</button>
      </div>
    </section>

    <header class="bar workshop-only">
      <div class="logo"><b>GUN</b> IS <i>DONE</i></div>
      <button data-a="build" class="active">BUILD</button>
      <button data-a="test">TEST</button>
      <button data-a="save">SAVE</button>
      <button data-a="load">LOAD</button>
      <span class="spacer"></span>
      <button data-a="undo" title="Ctrl+Z">UNDO</button>
      <button data-a="redo" title="Ctrl+Y">REDO</button>
      <button data-a="clear">CLEAR</button>
      <button data-a="settings">SETTINGS</button>
      <button data-a="menu">MENU</button>
    </header>

    <aside class="panel left workshop-only">
      <h2>PARTS</h2>
      <div id="catalog">${CATALOG.map((p, i) => `<button data-part="${p.id}"><kbd>${i + 1}</kbd>${p.name}</button>`).join('')}</div>
    </aside>

    <aside class="panel right workshop-only">
      <h2>CONSTRUCTION</h2>
      <dl id="stats"></dl>
      <h2>SELECTION</h2>
      <div id="selection"></div>
      <div class="row">
        <button data-a="move" title="G">MOVE</button>
        <button data-a="turn" title="R">TURN</button>
        <button data-a="tilt" title="T">TILT</button>
        <button data-a="remove" title="Delete">DELETE</button>
      </div>
      <h2>MATERIAL</h2>
      <div id="materials" class="row">
        <button data-material="" class="active">Default</button>
        ${Object.entries(MATERIALS).map(([id, m]) => `<button data-material="${id}">${m.name}</button>`).join('')}
      </div>
      <div id="colors" class="row">${COLORS.map((c, i) => `<button class="swatch${i ? '' : ' active'}" data-color="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('')}</div>
    </aside>

    <footer class="bar camera workshop-only">
      <span>CAMERA</span>
      <button data-view="iso">ISO</button><button data-view="front">FRONT</button>
      <button data-view="side">SIDE</button><button data-view="top">TOP</button>
      <button data-zoom="0.8">+</button><button data-zoom="1.25">−</button>
      <label><input type="checkbox" id="grid" checked> Grid</label>
      <label><input type="checkbox" id="coarse"> Coarse snap</label>
      <span class="hint">Orange arrow = front of the barrel · Click: place / select · Drag: rotate · Right drag: pan · R/T: turn · G: move · Arrows, PgUp/PgDn: nudge · Esc: cancel</span>
    </footer>

    <div class="range-only">
      <div class="bar hud"><span>TIME <b id="time">30</b></span><span>SCORE <b id="score">0</b></span><span>HITS <b id="hits">0/0</b></span></div>
      <button id="start" class="primary" data-a="start">START TEST</button>
      <button id="back" data-a="build">← WORKSHOP</button>
    </div>

    <section id="modal" class="overlay" hidden><div class="card"><h2 id="modal-title"></h2><div id="modal-body"></div><button data-a="close">CLOSE</button></div></section>
    <div id="toast" role="status"></div>
    <input type="file" id="file" accept=".json,application/json" hidden>`;

    this.root.addEventListener('click', (e) => this.onClick(e));
    this.el<HTMLInputElement>('grid').addEventListener('change', (e) => actions.grid((e.target as HTMLInputElement).checked));
    this.el<HTMLInputElement>('coarse').addEventListener('change', (e) => actions.snap((e.target as HTMLInputElement).checked ? 2 : 1));
    this.el<HTMLInputElement>('file').addEventListener('change', async (e) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (file) actions.importJson(await file.text());
      input.value = '';
    });
    this.screen('menu');
  }

  screen(name: 'menu' | 'workshop' | 'range'): void {
    this.root.dataset.screen = name;
    this.el('menu').hidden = name !== 'menu';
    this.close();
  }

  toast(text: string): void {
    const toast = this.el('toast');
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => toast.classList.remove('show'), 2500);
  }

  update(stats: Stats, selected: PlacedPart | undefined, placing: PartType | null): void {
    const bar = (v: number, max: number) => `<meter min="0" max="${max}" value="${v}"></meter>${v}`;
    this.el('stats').innerHTML = `
      <dt>Parts</dt><dd>${stats.parts}</dd>
      <dt>Weight</dt><dd>${stats.weight}</dd>
      <dt>Power</dt><dd>${bar(stats.power, 100)}</dd>
      <dt>Fire rate</dt><dd>${bar(stats.fireRate, 12)}</dd>
      <dt>Accuracy</dt><dd>${bar(stats.accuracy, 100)}</dd>
      <dt>Stability</dt><dd>${bar(stats.stability, 100)}</dd>
      <dt>Assembly</dt><dd>${stats.pieces <= 1 ? 'Connected' : `${stats.pieces} separate pieces`}</dd>`;
    this.el('selection').textContent = selected
      ? `${partDef(selected.type).name} · ${MATERIALS[selected.material].name}`
      : placing ? `Placing: ${partDef(placing).name}` : 'Nothing selected';
    this.root.querySelectorAll<HTMLElement>('[data-part]').forEach((b) => b.classList.toggle('active', b.dataset.part === placing));
  }

  hud(time: number, score: number, hits: number, shots: number, running: boolean): void {
    this.el('time').textContent = String(Math.ceil(time));
    this.el('score').textContent = String(score);
    this.el('hits').textContent = `${hits}/${shots}`;
    this.el('start').hidden = running;
  }

  results(r: Result): void {
    this.open('TEST RESULTS', `<p class="big">${r.score}</p><p>Shots: ${r.shots} · Hits: ${r.hits} · Accuracy: ${r.accuracy}%</p>`);
  }

  private onClick(e: Event): void {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    b.blur();
    const a = this.actions;
    const d = b.dataset;
    if (d.part) a.choose(d.part as PartType);
    else if (d.view) a.view(d.view as View);
    else if (d.zoom) a.zoom(Number(d.zoom));
    else if (d.material !== undefined || d.color) {
      if (d.color) this.color = d.color;
      else this.material = (d.material || null) as MaterialId | null;
      const group = d.color ? '#colors button' : '#materials button';
      this.root.querySelectorAll(group).forEach((x) => x.classList.toggle('active', x === b));
      a.paint(this.material, this.color);
    } else if (d.quality) {
      a.quality(d.quality as Quality);
      this.close();
      this.toast(`Graphics: ${d.quality}`);
    } else {
      const handlers: Record<string, () => void> = {
        continue: () => a.play(false),
        new: () => a.play(true),
        menu: () => a.menu(),
        build: () => a.build(),
        test: () => a.test(),
        save: () => this.saveDialog(),
        load: () => this.loadDialog(),
        settings: () => this.open('SETTINGS', `<p>Graphics quality</p><div class="row"><button data-quality="low">Low</button><button data-quality="medium">Medium</button><button data-quality="high">High</button></div>`),
        close: () => this.close(),
        undo: () => a.undo(),
        redo: () => a.redo(),
        clear: () => a.clear(),
        move: () => a.move(),
        turn: () => a.rotate(1),
        tilt: () => a.rotate(2),
        remove: () => a.remove(),
        start: () => a.startTest(),
        export: () => a.exportJson(),
        import: () => this.el<HTMLInputElement>('file').click(),
      };
      if (d.a) handlers[d.a]?.();
    }
  }

  private saveDialog(): void {
    this.open('SAVE PROJECT', `<form><input id="name" maxlength="40" placeholder="Project name" required><button class="primary">SAVE</button></form><button data-a="export">EXPORT JSON</button>`);
    const form = this.el('modal-body').querySelector('form')!;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = this.el<HTMLInputElement>('name').value.trim();
      if (!name) return;
      this.close();
      this.actions.save(name);
    });
    this.el('name').focus();
  }

  private loadDialog(): void {
    this.open('LOAD PROJECT', `<ul></ul><button data-a="import">IMPORT JSON</button>`);
    const list = this.el('modal-body').querySelector('ul')!;
    const projects = this.actions.projects();
    if (!projects.length) list.textContent = 'No saved projects yet.';
    for (const project of projects) {
      const item = document.createElement('li');
      const load = document.createElement('button');
      load.textContent = project.name;
      load.onclick = () => this.actions.load(project);
      const del = document.createElement('button');
      del.textContent = 'DELETE';
      del.onclick = (e) => {
        e.stopPropagation();
        this.actions.deleteProject(project.name);
        this.loadDialog();
      };
      item.append(load, del);
      list.append(item);
    }
  }

  private open(title: string, body: string): void {
    this.el('modal-title').textContent = title;
    this.el('modal-body').innerHTML = body;
    this.el('modal').hidden = false;
  }

  close(): void {
    this.el('modal').hidden = true;
  }

  get modalOpen(): boolean {
    return !this.el('modal').hidden;
  }

  private el<T extends HTMLElement = HTMLElement>(id: string): T {
    return this.root.querySelector<T>(`#${id}`)!;
  }
}

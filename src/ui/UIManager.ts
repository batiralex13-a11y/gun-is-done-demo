import { CATALOG, partDef, type PartType } from '../components/ComponentCatalog';
import { MATERIALS, type MaterialId } from '../materials/MaterialManager';
import type { Quality } from '../core/SceneManager';
import type { View } from '../core/CameraController';
import type { Project } from '../storage/SaveManager';
import { getLang, setLang, t, type Lang } from './i18n';
import type { PlacedPart, Stats } from '../workshop/Builder';
import type { Hud, Mode, Result } from '../arena/Arena';
import { MAPS, type MapId } from '../arena/maps';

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
  start(mode: Mode, map: MapId): void;
  restart(): void;
  resume(): void;
  leave(): void;
  sound(on?: boolean): boolean;
  refresh(): void;
}

const MODES: { id: Mode; name: string; about: string }[] = [
  { id: 'arcade', name: 'ARCADE', about: 'Targets, combo and a 45 second timer' },
  { id: 'zombie', name: 'ZOMBIES', about: 'Survive endless waves' },
  { id: 'duel', name: 'DUEL VS BOT', about: 'First to 5 wins' },
];

const COLORS = ['#ffffff', '#ff6b1a', '#00d4ff', '#d63c3c', '#4caf6a', '#e8c547', '#50545c'];

/** All DOM. Names typed by the player are only ever set through textContent. */
export class UIManager {
  private root = document.getElementById('ui-root')!;
  private material: MaterialId | null = null;
  private color = COLORS[0];
  private toastTimer = 0;
  private bannerTimer = 0;
  private map: MapId = 'ruins';

  constructor(private actions: Actions) {
    document.documentElement.lang = getLang();
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.render();
    this.screen('menu');
  }

  /** Builds the whole interface in the current language. */
  private render(): void {
    const checked = (id: string, fallback: boolean) => this.root.querySelector<HTMLInputElement>(`#${id}`)?.checked ?? fallback;
    const grid = checked('grid', true);
    const coarse = checked('coarse', false);
    this.root.innerHTML = `
    <section id="menu" class="overlay">
      <div class="card menu-card">
        <h1><b>GUN</b> IS <i>DONE</i></h1>
        <p>${t('Modular block workshop & arcade testing range')}</p>
        <div class="row center"><button data-lang="ru">Русский</button><button data-lang="en">English</button></div>
        <button class="primary" data-a="test">${t('PLAY')}</button>
        <button data-a="continue">${t('WORKSHOP')}</button>
        <button data-a="new">${t('NEW BUILD')}</button>
        <button data-a="load">${t('LOAD PROJECT')}</button>
        <button data-a="settings">${t('SETTINGS')}</button>
      </div>
    </section>

    <header class="bar workshop-only">
      <div class="logo"><b>GUN</b> IS <i>DONE</i></div>
      <button data-a="build" class="active">${t('BUILD')}</button>
      <button data-a="test">${t('TEST')}</button>
      <button data-a="save">${t('SAVE')}</button>
      <button data-a="load">${t('LOAD')}</button>
      <span class="spacer"></span>
      <button data-a="undo" title="Ctrl+Z">${t('UNDO')}</button>
      <button data-a="redo" title="Ctrl+Y">${t('REDO')}</button>
      <button data-a="clear">${t('CLEAR')}</button>
      <button data-a="settings">${t('SETTINGS')}</button>
      <button data-a="menu">${t('MENU')}</button>
    </header>

    <aside class="panel left workshop-only">
      <h2>${t('PARTS')}</h2>
      <div id="catalog">${CATALOG.map((p, i) => `<button data-part="${p.id}"><kbd>${i + 1}</kbd>${t(p.name)}</button>`).join('')}</div>
    </aside>

    <aside class="panel right workshop-only">
      <h2>${t('CONSTRUCTION')}</h2>
      <dl id="stats"></dl>
      <h2>${t('SELECTION')}</h2>
      <div id="selection"></div>
      <div class="row">
        <button data-a="move" title="G">${t('MOVE')}</button>
        <button data-a="turn" title="R">${t('TURN')}</button>
        <button data-a="tilt" title="T">${t('TILT')}</button>
        <button data-a="remove" title="Delete">${t('DELETE')}</button>
      </div>
      <h2>${t('MATERIAL')}</h2>
      <div id="materials" class="row">
        <button data-material="" class="active">${t('Default')}</button>
        ${Object.entries(MATERIALS).map(([id, m]) => `<button data-material="${id}">${t(m.name)}</button>`).join('')}
      </div>
      <div id="colors" class="row">${COLORS.map((c, i) => `<button class="swatch${i ? '' : ' active'}" data-color="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('')}</div>
    </aside>

    <footer class="bar camera workshop-only">
      <span>${t('CAMERA')}</span>
      <button data-view="iso">${t('ISO')}</button><button data-view="front">${t('FRONT')}</button>
      <button data-view="side">${t('SIDE')}</button><button data-view="top">${t('TOP')}</button>
      <button data-zoom="0.8">+</button><button data-zoom="1.25">−</button>
      <label><input type="checkbox" id="grid" checked> ${t('Grid')}</label>
      <label><input type="checkbox" id="coarse"> ${t('Coarse snap')}</label>
      <span class="hint">${t('Orange arrow = front · Click: place / select · Drag: rotate · Right drag: pan · R/T: turn · G: move · Arrows, PgUp/PgDn: nudge · Esc: cancel')}</span>
    </footer>

    <section id="modes" class="overlay" hidden><div class="card wide">
      <h2>${t('MAP')}</h2>
      <div class="row">${MAPS.map((m) => `<button data-map="${m.id}" class="${m.id === this.map ? 'active' : ''}">${t(m.name)}</button>`).join('')}</div>
      <h2>${t('MODE')}</h2>
      ${MODES.map((m) => `<button class="mode" data-mode="${m.id}"><strong>${t(m.name)}</strong><span>${t(m.about)}</span></button>`).join('')}
      <button data-a="build">${t('← WORKSHOP')}</button>
    </div></section>

    <div class="combat-only">
      <div class="bar hud"><span id="info"></span><span>${t('SCORE')} <b id="score">0</b></span></div>
      <div id="vignette"></div>
      <div id="crosshair"><i></i></div>
      <div id="banner"></div>
      <div class="vitals"><span>${t('HEALTH')}</span><b id="health">100</b><meter id="healthbar" min="0" max="100" low="30" high="60" optimum="100" value="100"></meter></div>
      <div class="ammo"><b id="ammo">0</b><span id="ammomax">/ 0</span></div>
      <div class="range-hint">${t('WASD: move · Shift: run · Space: jump · Mouse: aim and fire · R: reload · Esc: pause')}</div>
    </div>

    <section id="modal" class="overlay" hidden><div class="card"><h2 id="modal-title"></h2><div id="modal-body"></div><button data-a="close">${t('CLOSE')}</button></div></section>
    <div id="toast" role="status"></div>
    <input type="file" id="file" accept=".json,application/json" hidden>`;


    const actions = this.actions;
    this.el<HTMLInputElement>('grid').checked = grid;
    this.el<HTMLInputElement>('coarse').checked = coarse;
    this.el<HTMLInputElement>('grid').addEventListener('change', (e) => actions.grid((e.target as HTMLInputElement).checked));
    this.el<HTMLInputElement>('coarse').addEventListener('change', (e) => actions.snap((e.target as HTMLInputElement).checked ? 2 : 1));
    this.el<HTMLInputElement>('file').addEventListener('change', async (e) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (file) actions.importJson(await file.text());
      input.value = '';
    });
    const mark = (selector: string, test: (d: DOMStringMap) => boolean) =>
      this.root.querySelectorAll<HTMLElement>(selector).forEach((b) => b.classList.toggle('active', test(b.dataset)));
    mark('[data-lang]', (d) => d.lang === getLang());
    mark('#materials button', (d) => (d.material || null) === this.material);
    mark('#colors button', (d) => d.color === this.color);
  }

  private language(lang: Lang): void {
    const settingsOpen = this.modalOpen;
    const menuHidden = this.el('menu').hidden;
    setLang(lang);
    this.render();
    this.el('menu').hidden = menuHidden;
    this.el('modes').hidden = this.root.dataset.screen !== 'modes';
    this.actions.refresh();
    if (settingsOpen) this.settingsDialog();
  }

  private settingsDialog(): void {
    const sound = this.actions.sound();
    this.open(t('SETTINGS'), `<p>${t('Graphics quality')}</p><div class="row"><button data-quality="low">${t('Low')}</button><button data-quality="medium">${t('Medium')}</button><button data-quality="high">${t('High')}</button></div>
      <p>${t('Language')}</p><div class="row"><button data-lang="ru" class="${getLang() === 'ru' ? 'active' : ''}">Русский</button><button data-lang="en" class="${getLang() === 'en' ? 'active' : ''}">English</button></div>
      <p>${t('Sound')}</p><div class="row"><button data-sound="on" class="${sound ? 'active' : ''}">${t('On')}</button><button data-sound="off" class="${sound ? '' : 'active'}">${t('Off')}</button></div>`);
  }

  popup(x: number, y: number, text: string): void {
    const el = document.createElement('div');
    el.className = 'popup';
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.root.append(el);
    setTimeout(() => el.remove(), 800);
  }

  screen(name: 'menu' | 'workshop' | 'modes' | 'combat'): void {
    this.el('modes').hidden = name !== 'modes';
    this.el('banner').textContent = '';
    this.el('vignette').className = '';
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
      <dt>${t('Parts')}</dt><dd>${stats.parts}</dd>
      <dt>${t('Weight')}</dt><dd>${stats.weight}</dd>
      <dt>${t('Power')}</dt><dd>${bar(stats.power, 100)}</dd>
      <dt>${t('Fire rate')}</dt><dd>${bar(stats.fireRate, 12)}</dd>
      <dt>${t('Accuracy')}</dt><dd>${bar(stats.accuracy, 100)}</dd>
      <dt>${t('Stability')}</dt><dd>${bar(stats.stability, 100)}</dd>
      <dt>${t('Assembly')}</dt><dd>${stats.pieces <= 1 ? t('Connected') : `${stats.pieces} ${t('separate pieces')}`}</dd>`;
    this.el('selection').textContent = selected
      ? `${t(partDef(selected.type).name)} · ${t(MATERIALS[selected.material].name)}`
      : placing ? `${t('Placing')}: ${t(partDef(placing).name)}` : t('Nothing selected');
    this.root.querySelectorAll<HTMLElement>('[data-part]').forEach((b) => b.classList.toggle('active', b.dataset.part === placing));
  }

  hud(h: Hud): void {
    const names: Record<string, string> = { wave: 'WAVE', left: 'ENEMIES', you: 'YOU', bot: 'BOT', time: 'TIME', combo: 'COMBO' };
    this.el('info').textContent = h.info.map((item) => item.split(':')).map(([k, v]) => `${t(names[k])} ${v}`).join('   ·   ');
    this.el('score').textContent = String(h.score);
    this.el('health').textContent = String(h.health);
    this.el<HTMLMeterElement>('healthbar').value = h.health;
    this.el('ammo').textContent = h.reloading ? t('RELOAD') : h.max ? String(h.ammo) : '—';
    this.el('ammomax').textContent = h.max ? `/ ${h.max}` : '';
    this.el('vignette').classList.toggle('low', h.health > 0 && h.health <= 30);
    this.el('vignette').classList.toggle('dead', h.health === 0);
  }

  banner(key: string, value?: number): void {
    const banner = this.el('banner');
    banner.textContent = value === undefined ? t(key) : `${t(key)} ${value}`;
    this.restartAnimation(banner, 'show');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => banner.classList.remove('show'), 1800);
  }

  hitMarker(killed: boolean): void {
    const cross = this.el('crosshair');
    cross.classList.toggle('kill', killed);
    this.restartAnimation(cross, 'hit');
  }

  hurt(): void {
    this.restartAnimation(this.el('vignette'), 'hurt');
  }

  private restartAnimation(el: HTMLElement, name: string): void {
    el.classList.remove(name);
    void el.offsetWidth;
    el.classList.add(name);
  }

  pause(): void {
    this.open(t('PAUSE'), `<button class="primary" data-a="resume">${t('CONTINUE')}</button><button data-a="leave">${t('EXIT TO MODES')}</button>`, false);
  }

  results(r: Result): void {
    const title = r.mode === 'arcade' ? 'TEST RESULTS' : r.mode === 'zombie' ? 'You died' : r.won ? 'VICTORY' : 'DEFEAT';
    const detail = r.mode === 'arcade' ? '' : r.mode === 'zombie' ? `${t('WAVE')}: ${r.wave} · ${t('Kills')}: ${r.kills} · ` : `${t('Kills')}: ${r.kills} · `;
    this.open(t(title), `${r.record ? `<h2>${t('NEW RECORD!')}</h2>` : ''}<p class="big">${r.score}</p><p>${detail}${t('Accuracy')}: ${r.accuracy}%</p><button class="primary" data-a="restart">${t('PLAY AGAIN')}</button><button data-a="leave">${t('EXIT TO MODES')}</button>`, false);
  }

  private onClick(e: Event): void {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    b.blur();
    const a = this.actions;
    const d = b.dataset;
    if (d.map) {
      this.map = d.map as MapId;
      this.root.querySelectorAll('[data-map]').forEach((x) => x.classList.toggle('active', x === b));
    } else if (d.mode) a.start(d.mode as Mode, this.map);
    else if (d.part) a.choose(d.part as PartType);
    else if (d.view) a.view(d.view as View);
    else if (d.zoom) a.zoom(Number(d.zoom));
    else if (d.material !== undefined || d.color) {
      if (d.color) this.color = d.color;
      else this.material = (d.material || null) as MaterialId | null;
      const group = d.color ? '#colors button' : '#materials button';
      this.root.querySelectorAll(group).forEach((x) => x.classList.toggle('active', x === b));
      a.paint(this.material, this.color);
    } else if (d.lang) {
      this.language(d.lang as Lang);
    } else if (d.sound) {
      a.sound(d.sound === 'on');
      this.settingsDialog();
    } else if (d.quality) {
      a.quality(d.quality as Quality);
      this.close();
      
    } else {
      const handlers: Record<string, () => void> = {
        continue: () => a.play(false),
        new: () => a.play(true),
        menu: () => a.menu(),
        build: () => a.build(),
        test: () => a.test(),
        save: () => this.saveDialog(),
        load: () => this.loadDialog(),
        settings: () => this.settingsDialog(),
        close: () => this.close(),
        undo: () => a.undo(),
        redo: () => a.redo(),
        clear: () => a.clear(),
        move: () => a.move(),
        turn: () => a.rotate(1),
        tilt: () => a.rotate(2),
        remove: () => a.remove(),
        restart: () => a.restart(),
        resume: () => a.resume(),
        leave: () => a.leave(),
        export: () => a.exportJson(),
        import: () => this.el<HTMLInputElement>('file').click(),
      };
      if (d.a) handlers[d.a]?.();
    }
  }

  private saveDialog(): void {
    this.open(t('SAVE PROJECT'), `<form><input id="name" maxlength="40" placeholder="${t('Project name')}" required><button class="primary">${t('SAVE')}</button></form><button data-a="export">${t('EXPORT JSON')}</button>`);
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
    this.open(t('LOAD PROJECT'), `<ul></ul><button data-a="import">${t('IMPORT JSON')}</button>`);
    const list = this.el('modal-body').querySelector('ul')!;
    const projects = this.actions.projects();
    if (!projects.length) list.textContent = t('No saved projects yet.');
    for (const project of projects) {
      const item = document.createElement('li');
      const load = document.createElement('button');
      load.textContent = project.name;
      load.onclick = () => this.actions.load(project);
      const del = document.createElement('button');
      del.textContent = t('DELETE');
      del.onclick = (e) => {
        e.stopPropagation();
        this.actions.deleteProject(project.name);
        this.loadDialog();
      };
      item.append(load, del);
      list.append(item);
    }
  }

  private open(title: string, body: string, closable = true): void {
    this.root.querySelector<HTMLElement>('#modal [data-a=close]')!.hidden = !closable;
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

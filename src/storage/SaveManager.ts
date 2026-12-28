export interface Project {
  name: string;
  savedAt: number;
  data: string;
}

const PROJECTS = 'gid.projects';
const AUTOSAVE = 'gid.autosave';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** localStorage persistence. Every access is guarded: storage may be blocked or full. */
export class SaveManager {
  constructor(private store: () => Store = () => localStorage) {}

  list(): Project[] {
    try {
      const raw = JSON.parse(this.store().getItem(PROJECTS) ?? '[]') as unknown;
      if (!Array.isArray(raw)) return [];
      return (raw as Project[])
        .filter((p) => typeof p?.name === 'string' && typeof p.data === 'string')
        .sort((a, b) => b.savedAt - a.savedAt);
    } catch {
      return [];
    }
  }

  save(name: string, data: string): boolean {
    const rest = this.list().filter((p) => p.name !== name);
    return this.write(PROJECTS, JSON.stringify([{ name, savedAt: Date.now(), data }, ...rest]));
  }

  remove(name: string): void {
    this.write(PROJECTS, JSON.stringify(this.list().filter((p) => p.name !== name)));
  }

  autosave(data: string): void {
    this.write(AUTOSAVE, data);
  }

  restore(): string | null {
    try {
      return this.store().getItem(AUTOSAVE);
    } catch {
      return null;
    }
  }

  private write(key: string, value: string): boolean {
    try {
      this.store().setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }
}

import { create } from 'zustand';
import type { RoadMap, Status } from './schema';
import type { DropPos } from './tree';
import type { Lang } from './i18n';

const load = <V>(k: string, d: V): V => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as V) : d;
  } catch {
    return d;
  }
};

export interface Grad { a: string; b: string; angle: number }

interface State {
  maps: RoadMap[];
  active: string | null;
  sel: string | null;
  past: RoadMap[][];
  future: RoadMap[][];
  rev: number;
  theme: 'light' | 'dark';
  lang: Lang;
  view: 'canvas' | 'tree' | 'board';
  errors: string[];
  folder: string | null;
  drag: { id: string; target: string | null; pos: DropPos | null; col: Status | null } | null;
  accent: string | null;
  bgs: Partial<Record<'light' | 'dark', string>>;
  grads: Partial<Record<'light' | 'dark', Grad | null>>;
  commit: (f: (m: RoadMap[]) => RoadMap[]) => void;
  editMap: (f: (m: RoadMap) => RoadMap) => void;
  undo: () => void;
  redo: () => void;
  patch: (p: Partial<State>) => void;
}

const maps0 = load<RoadMap[]>('rm.maps', []);

export const useStore = create<State>((set, get) => ({
  maps: maps0,
  active: maps0[0]?.id ?? null,
  sel: null,
  past: [],
  future: [],
  rev: 0,
  theme: load('rm.theme', 'dark'),
  lang: load('rm.lang', 'ru'),
  view: 'canvas',
  errors: [],
  folder: null,
  drag: null,
  accent: load<string | null>('rm.accent', null),
  bgs: load<Partial<Record<'light' | 'dark', string>>>('rm.bgs', {}),
  grads: load<Partial<Record<'light' | 'dark', Grad | null>>>('rm.grads', {}),
  commit: f => set(s => ({ maps: f(s.maps), past: [...s.past.slice(-99), s.maps], future: [] })),
  editMap: f => get().commit(ms => ms.map(m => (m.id === get().active ? f(m) : m))),
  undo: () =>
    set(s =>
      s.past.length
        ? { maps: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.maps, ...s.future], rev: s.rev + 1 }
        : s,
    ),
  redo: () =>
    set(s =>
      s.future.length
        ? { maps: s.future[0], future: s.future.slice(1), past: [...s.past, s.maps], rev: s.rev + 1 }
        : s,
    ),
  patch: p => set(p),
}));

useStore.subscribe((s, p) => {
  if (s.maps !== p.maps) localStorage.setItem('rm.maps', JSON.stringify(s.maps));
  if (s.theme !== p.theme) localStorage.setItem('rm.theme', JSON.stringify(s.theme));
  if (s.lang !== p.lang) localStorage.setItem('rm.lang', JSON.stringify(s.lang));
  if (s.accent !== p.accent) localStorage.setItem('rm.accent', JSON.stringify(s.accent));
  if (s.bgs !== p.bgs) localStorage.setItem('rm.bgs', JSON.stringify(s.bgs));
  if (s.grads !== p.grads) localStorage.setItem('rm.grads', JSON.stringify(s.grads));
});

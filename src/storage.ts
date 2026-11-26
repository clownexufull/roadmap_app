import { useStore } from './store';
import { parseMap, type RoadMap } from './schema';

// Автосохранение в папку: File System Access API (Chrome, Edge). Папку нужно выбирать после каждого запуска.
export const fsSupported = typeof window !== 'undefined' && 'showDirectoryPicker' in window;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let dir: any = null;
const known = new Set<string>();
let timer = 0;

export async function pickDir() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dir = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
  const maps: RoadMap[] = [];
  const errors: string[] = [];
  for await (const [name, h] of dir.entries()) {
    if (h.kind !== 'file' || !String(name).endsWith('.json')) continue;
    const stem = String(name).slice(0, -5);
    try {
      const r = parseMap(JSON.parse(await (await h.getFile()).text()), stem);
      if (r.map) {
        maps.push(r.map);
        known.add(stem);
      } else errors.push(...r.errors.map(e => `${name}: ${e}`));
    } catch {
      errors.push(`${name}: не удалось прочитать JSON`);
    }
  }
  return { name: dir.name as string, maps, errors };
}

async function saveAll(maps: RoadMap[]) {
  if (!dir) return;
  const ids = new Set(maps.map(m => m.id));
  for (const m of maps) {
    const w = await (await dir.getFileHandle(m.id + '.json', { create: true })).createWritable();
    await w.write(JSON.stringify(m, null, 2));
    await w.close();
    known.add(m.id);
  }
  for (const id of [...known]) {
    if (!ids.has(id)) {
      await dir.removeEntry(id + '.json').catch(() => {});
      known.delete(id);
    }
  }
}

useStore.subscribe((s, p) => {
  if (!dir || s.maps === p.maps) return;
  clearTimeout(timer);
  timer = window.setTimeout(() => saveAll(useStore.getState().maps).catch(() => {}), 500);
});

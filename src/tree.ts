import type { Item } from './schema';

export const uid = () => Math.random().toString(36).slice(2, 9);

export const mapTree = (items: Item[], fn: (i: Item) => Item | null): Item[] =>
  items.flatMap(i => {
    const n = fn(i);
    return n ? [{ ...n, children: n.children ? mapTree(n.children, fn) : undefined }] : [];
  });

export const flat = (items: Item[], depth = 0): { item: Item; depth: number }[] =>
  items.flatMap(i => [{ item: i, depth }, ...flat(i.children ?? [], depth + 1)]);

export const find = (items: Item[], id: string) => flat(items).find(x => x.item.id === id)?.item;

export const addChild = (items: Item[], parent: string | null, child: Item): Item[] =>
  parent === null
    ? [...items, child]
    : mapTree(items, i => (i.id === parent ? { ...i, children: [...(i.children ?? []), child] } : i));

export const remove = (items: Item[], id: string): Item[] => {
  const target = find(items, id);
  const gone = new Set(target ? flat([target]).map(x => x.item.id) : []);
  return mapTree(items, i =>
    gone.has(i.id) ? null : { ...i, dependsOn: i.dependsOn?.filter(d => !gone.has(d)) },
  );
};

export const move = (items: Item[], id: string, d: -1 | 1): Item[] => {
  const idx = items.findIndex(i => i.id === id);
  if (idx >= 0) {
    const j = idx + d;
    if (j < 0 || j >= items.length) return items;
    const c = [...items];
    [c[idx], c[j]] = [c[j], c[idx]];
    return c;
  }
  return items.map(i => (i.children ? { ...i, children: move(i.children, id, d) } : i));
};

export const progress = (i: Item): number => {
  const k = i.children;
  if (k?.length) return Math.round(k.reduce((a, c) => a + progress(c), 0) / k.length);
  return i.progress ?? (i.status === 'done' ? 100 : 0);
};

export type DropPos = 'before' | 'after' | 'inside';

export const moveTo = (items: Item[], id: string, target: string, pos: DropPos): Item[] => {
  if (id === target) return items;
  const node = find(items, id);
  if (!node || find(node.children ?? [], target)) return items; // нельзя перенести пункт внутрь самого себя
  const without = mapTree(items, i => (i.id === id ? null : i));
  const insert = (list: Item[]): Item[] =>
    list.flatMap(i => {
      if (i.id === target) {
        if (pos === 'before') return [node, i];
        if (pos === 'after') return [i, node];
        return [{ ...i, children: [...(i.children ?? []), node] }];
      }
      return [{ ...i, children: i.children ? insert(i.children) : undefined }];
    });
  return insert(without);
};

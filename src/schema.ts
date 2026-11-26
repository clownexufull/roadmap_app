import { z } from 'zod';
import { uid } from './tree';

export const STATUSES = ['todo', 'in_progress', 'done', 'blocked'] as const;
export const PRIORITIES = ['low', 'medium', 'high'] as const;
export type Status = (typeof STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];

export interface Item {
  id: string;
  title: string;
  description?: string;
  status?: Status;
  start?: string;
  end?: string;
  priority?: Priority;
  tags?: string[];
  links?: string[];
  progress?: number;
  color?: string;
  icon?: string;
  label?: string;
  x?: number;
  y?: number;
  dependsOn?: string[];
  children?: Item[];
}
export interface Edge {
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
}
export interface RoadMap {
  version: 1;
  id: string;
  title: string;
  description?: string;
  boardOrder?: string[];
  edges?: Edge[];
  items: Item[];
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'формат даты: YYYY-MM-DD');

export const ItemSchema: z.ZodType<Item> = z.lazy(() =>
  z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    description: z.string().optional(),
    status: z.enum(STATUSES).optional(),
    start: date.optional(),
    end: date.optional(),
    priority: z.enum(PRIORITIES).optional(),
    tags: z.array(z.string()).optional(),
    links: z.array(z.string()).optional(),
    progress: z.number().min(0).max(100).optional(),
    color: z.string().optional(),
    icon: z.string().optional(),
    label: z.string().optional(),
    x: z.number().optional(),
    y: z.number().optional(),
    dependsOn: z.array(z.string()).optional(),
    children: z.array(ItemSchema).optional(),
  }),
);

const MapSchema = z.object({
  version: z.literal(1),
  id: z.string().optional(),
  title: z.string().min(1),
  description: z.string().optional(),
  boardOrder: z.array(z.string()).optional(),
  edges: z.array(z.object({ from: z.string(), to: z.string(), label: z.string().optional(), dashed: z.boolean().optional() })).optional(),
  items: z.array(ItemSchema),
});

export function parseMap(raw: unknown, forceId?: string): { map?: RoadMap; errors: string[] } {
  const r = MapSchema.safeParse(raw);
  if (!r.success) {
    return { errors: r.error.issues.map(i => `${i.path.join('.') || '(корень)'}: ${i.message}`) };
  }
  const errors: string[] = [];
  const ids = new Set<string>();
  const collect = (a: Item[]) =>
    a.forEach(i => {
      if (ids.has(i.id)) errors.push(`Повторяющийся id: ${i.id}`);
      ids.add(i.id);
      collect(i.children ?? []);
    });
  collect(r.data.items);
  const check = (a: Item[]) =>
    a.forEach(i => {
      (i.dependsOn ?? []).forEach(d => {
        if (!ids.has(d)) errors.push(`${i.id}: dependsOn ссылается на несуществующий id "${d}"`);
      });
      check(i.children ?? []);
    });
  check(r.data.items);
  (r.data.edges ?? []).forEach(e => [e.from, e.to].forEach(id => {
    if (!ids.has(id)) errors.push(`edges: ссылка на несуществующий id "${id}"`);
  }));
  if (errors.length) return { errors };
  const id = forceId ?? (r.data.id && /^[\w-]+$/.test(r.data.id) ? r.data.id : uid());
  return { map: { ...r.data, id }, errors: [] };
}

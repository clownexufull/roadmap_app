import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useStore } from './store';
import { T } from './i18n';
import { flat, mapTree, progress } from './tree';
import type { Item, RoadMap, Status } from './schema';

const CARD_W = 330;
const GAP_X = 150;
const GAP_Y = 40;
const st = useStore.getState;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const leaves = (i: Item): Item[] => (i.children?.length ? i.children.flatMap(leaves) : [i]);
export const isDone = (i: Item): boolean => (i.children?.length ? i.children.every(isDone) : i.status === 'done');
export const effStatus = (i: Item): Status => (leaves(i).every(x => x.status === 'done') ? 'done' : i.status ?? 'todo');

const upd = (id: string, p: Partial<Item>) =>
  st().editMap(m => ({ ...m, items: mapTree(m.items, x => (x.id === id ? { ...x, ...p } : x)) }));
const markAll = (i: Item, s: Status): Item => ({ ...i, status: s, progress: undefined, children: i.children?.map(c => markAll(c, s)) });
export const setDone = (id: string, done: boolean) =>
  st().editMap(m => ({ ...m, items: mapTree(m.items, x => (x.id === id ? markAll(x, done ? 'done' : 'todo') : x)) }));

// какой карточке (пункту верхнего уровня) принадлежит каждый пункт
export const owners = (items: Item[]) => {
  const o = new Map<string, string>();
  items.forEach(top => flat([top]).forEach(x => o.set(x.item.id, top.id)));
  return o;
};

interface E { from: string; to: string; label?: string; dashed?: boolean }

// стрелки: сплошные из dependsOn (в том числе вложенных пунктов) + свои из map.edges
export const buildEdges = (map: RoadMap, own: Map<string, string>): E[] => {
  const out: E[] = [];
  const seen = new Set<string>();
  const add = (from?: string, to?: string, label?: string, dashed?: boolean) => {
    if (!from || !to || from === to) return;
    const k = from + '>' + to + (dashed ? '~' : '');
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ from, to, label, dashed });
  };
  map.items.forEach(top => flat([top]).forEach(({ item }) => (item.dependsOn ?? []).forEach(d => add(own.get(d), top.id))));
  (map.edges ?? []).forEach(e => add(own.get(e.from), own.get(e.to), e.label, e.dashed));
  return out;
};

// --- правка связей между карточками ---
// «Производные» стрелки живут в dependsOn вложенных пунктов: при правке они переезжают в map.edges
const stripDerived = (m: RoadMap, from: string, to: string): RoadMap => {
  const own = owners(m.items);
  return {
    ...m,
    items: mapTree(m.items, x =>
      own.get(x.id) === to && (x.dependsOn ?? []).some(d => own.get(d) === from)
        ? { ...x, dependsOn: (x.dependsOn ?? []).filter(d => own.get(d) !== from) }
        : x),
  };
};

export const connect = (from: string, to: string): boolean => {
  const m = st().maps.find(x => x.id === st().active);
  if (!m || from === to) return false;
  if (buildEdges(m, owners(m.items)).some(e => e.from === from && e.to === to && !e.dashed)) return false;
  st().editMap(mm => ({ ...mm, edges: [...(mm.edges ?? []), { from, to }] }));
  return true;
};

export const deleteEdge = (from: string, to: string) =>
  st().editMap(m => {
    const s = stripDerived(m, from, to);
    return { ...s, edges: (s.edges ?? []).filter(e => !(e.from === from && e.to === to)) };
  });

export const editEdge = (e: E, patch: { label?: string; dashed?: boolean }) =>
  st().editMap(m => {
    const s = stripDerived(m, e.from, e.to);
    const rest = (s.edges ?? []).filter(x => !(x.from === e.from && x.to === e.to && !!x.dashed === !!e.dashed));
    const n = { ...e, ...patch };
    return { ...s, edges: [...rest, { from: n.from, to: n.to, label: n.label || undefined, dashed: n.dashed || undefined }] };
  });

// автораскладка: колонка = глубина по зависимостям, внутри колонки карточки идут сверху вниз
export const layout = (cards: Item[], deps: Map<string, string[]>, sizes: Record<string, { w: number; h: number }>) => {
  const depth = new Map<string, number>();
  const visit = (id: string, stack: Set<string>): number => {
    if (depth.has(id)) return depth.get(id)!;
    if (stack.has(id)) return 0; // защита от циклов
    stack.add(id);
    const d = Math.max(-1, ...(deps.get(id) ?? []).map(x => visit(x, stack))) + 1;
    stack.delete(id);
    depth.set(id, d);
    return d;
  };
  cards.forEach(c => visit(c.id, new Set()));
  const colY = new Map<number, number>();
  const pos = new Map<string, { x: number; y: number }>();
  cards.forEach(c => {
    const d = depth.get(c.id)!;
    const y = colY.get(d) ?? 0;
    pos.set(c.id, { x: d * (CARD_W + GAP_X), y });
    colY.set(d, y + (sizes[c.id]?.h ?? 280) + GAP_Y);
  });
  return pos;
};

const fmt = (d: string, lang: string) =>
  new Date(d + 'T00:00:00').toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'short' });

function Sub(p: { item: Item; depth: number; selId: string | null; collapsed: Set<string>; toggle: (id: string) => void }) {
  const { item, depth, selId, collapsed, toggle } = p;
  const kids = item.children ?? [];
  const done = isDone(item);
  const open = !collapsed.has(item.id);
  return (
    <>
      <div className={'srow' + (selId === item.id ? ' sel' : '')} style={{ paddingLeft: depth * 14 }}
        onClick={e => { e.stopPropagation(); st().patch({ sel: item.id }); }}>
        <span className="chev" onClick={e => { e.stopPropagation(); toggle(item.id); }}>{kids.length ? (open ? '▾' : '▸') : ''}</span>
        <input type="checkbox" className="ck" checked={done} onClick={e => e.stopPropagation()} onChange={e => setDone(item.id, e.target.checked)} />
        <span className={'stt' + (done ? ' done' : '')}>{item.title}</span>
        {kids.length > 0 && <small>{kids.filter(isDone).length}/{kids.length}</small>}
      </div>
      {open && kids.map(k => <Sub key={k.id} {...p} item={k} depth={depth + 1} />)}
    </>
  );
}

let focusImpl = (_id: string) => {};
export const focusCard = (id: string) => focusImpl(id);

export function Canvas({ map }: { map: RoadMap }) {
  const lang = useStore(s => s.lang);
  const t = T[lang];
  const selId = useStore(s => s.sel);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 40, y: 40, k: 0.8 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const [sizes, setSizes] = useState<Record<string, { w: number; h: number }>>({});
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const dragRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const rev = useStore(s => s.rev);
  const [selEdge, setSelEdge] = useState<string | null>(null);
  const [link, setLink] = useState<{ from: string; x: number; y: number; over: string | null } | null>(null);
  const toggle = (id: string) => setCollapsed(c => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const cards = map.items;
  const own = owners(cards);
  const edges = buildEdges(map, own);
  const deps = new Map<string, string[]>();
  edges.filter(e => !e.dashed).forEach(e => deps.set(e.to, [...(deps.get(e.to) ?? []), e.from]));
  const auto = layout(cards, deps, sizes);
  const posOf = (c: Item) => (drag?.id === c.id ? { x: drag.x, y: drag.y } : c.x != null && c.y != null ? { x: c.x, y: c.y } : auto.get(c.id)!);
  const sizeOf = (id: string) => sizes[id] ?? { w: CARD_W, h: 220 };
  const idsKey = cards.map(c => c.id).join('|');

  // реальные размеры карточек нужны, чтобы стрелки попадали в края
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(es => setSizes(prev => {
      let n = prev;
      es.forEach(e => {
        const el = e.target as HTMLElement;
        const id = el.dataset.cid!;
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        if (!prev[id] || prev[id].w !== w || prev[id].h !== h) { if (n === prev) n = { ...prev }; n[id] = { w, h }; }
      });
      return n;
    }));
    wrap.querySelectorAll<HTMLElement>('[data-cid]').forEach(el => ro.observe(el));
    return () => ro.disconnect();
  }, [idsKey]);

  const zoomAt = (f: number, px?: number, py?: number) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const cx = px ?? wrap.clientWidth / 2;
    const cy = py ?? wrap.clientHeight / 2;
    setView(v => { const k = clamp(v.k * f, 0.15, 2); const r = k / v.k; return { k, x: cx - (cx - v.x) * r, y: cy - (cy - v.y) * r }; });
  };

  const fit = () => {
    const wrap = wrapRef.current;
    if (!wrap || !cards.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    cards.forEach(c => { const p = posOf(c), s = sizeOf(c.id); x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + s.w); y1 = Math.max(y1, p.y + s.h); });
    const W = wrap.clientWidth, H = wrap.clientHeight, pad = 60;
    const k = clamp(Math.min((W - pad * 2) / (x1 - x0), (H - pad * 2) / (y1 - y0)), 0.15, 1);
    setView({ k, x: (W - (x1 - x0) * k) / 2 - x0 * k, y: (H - (y1 - y0) * k) / 2 - y0 * k });
  };

  // при открытии карты один раз показываем её целиком
  const fitted = useRef<string | null>(null);
  useEffect(() => {
    if (fitted.current !== map.id && cards.length && cards.every(c => sizes[c.id])) { fitted.current = map.id; fit(); }
  });

  focusImpl = (id: string) => {
    const c = cards.find(x => x.id === id);
    const wrap = wrapRef.current;
    if (!c || !wrap) return;
    const p = posOf(c), s = sizeOf(id), k = viewRef.current.k;
    setView({ k, x: wrap.clientWidth / 2 - (p.x + s.w / 2) * k, y: wrap.clientHeight / 2 - (p.y + s.h / 2) * k });
    st().patch({ sel: id });
  };

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // перемещение по холсту: тянем пустое место
  const onBg = (e: RPointerEvent) => {
    if ((e.button !== 0 && e.button !== 1) || (e.target as HTMLElement).closest('.ccard, .czoom')) return;
    const sx = e.clientX, sy = e.clientY, v0 = viewRef.current;
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 3) moved = true;
      if (moved) setView({ ...v0, x: v0.x + ev.clientX - sx, y: v0.y + ev.clientY - sy });
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      if (!moved) { st().patch({ sel: null }); setSelEdge(null); }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
  };

  // перемещение карточки: позиция сохраняется в пункте (x, y) одним шагом отмены
  const startCard = (e: RPointerEvent, id: string, x0: number, y0: number) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.srow, input, button')) return;
    const sx = e.clientX, sy = e.clientY, k = viewRef.current.k;
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      moved = true;
      dragRef.current = { id, x: x0 + dx / k, y: y0 + dy / k };
      setDrag(dragRef.current);
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      const d = dragRef.current;
      dragRef.current = null;
      if (moved && d) upd(d.id, { x: Math.round(d.x), y: Math.round(d.y) });
      else st().patch({ sel: id });
      setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
  };

  const byId = (id: string) => cards.find(c => c.id === id);
  const edgeKey = (e: E) => e.from + '>' + e.to + (e.dashed ? '~' : '');
  const geom = (e: E) => {
    const a = byId(e.from), b = byId(e.to);
    if (!a || !b) return null;
    const pa = posOf(a), sa = sizeOf(a.id), pb = posOf(b), sb = sizeOf(b.id);
    const x1 = pa.x + sa.w, y1 = pa.y + sa.h / 2, x2 = pb.x, y2 = pb.y + sb.h / 2;
    const dx = Math.max(60, Math.abs(x2 - x1) / 2);
    return { d: `M${x1} ${y1} C${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`, mx: (x1 + x2) / 2, my: (y1 + y2) / 2 };
  };
  const se = selEdge ? edges.find(e => edgeKey(e) === selEdge) : undefined;

  // кнопка-точка справа на карточке: тянем стрелку и отпускаем на другой карточке
  const startLink = (e: RPointerEvent, from: string) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const wrap = wrapRef.current!;
    const world = (ev: { clientX: number; clientY: number }) => {
      const r = wrap.getBoundingClientRect(), v = viewRef.current;
      return { x: (ev.clientX - r.left - v.x) / v.k, y: (ev.clientY - r.top - v.y) / v.k };
    };
    const overOf = (ev: PointerEvent) => {
      const id = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-cid]')?.dataset.cid;
      return id && id !== from ? id : null;
    };
    const move = (ev: PointerEvent) => setLink({ from, ...world(ev), over: overOf(ev) });
    const end = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      const over = overOf(ev);
      setLink(null);
      if (over && connect(from, over)) setSelEdge(from + '>' + over);
    };
    setLink({ from, ...world(e), over: null });
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
  };

  useEffect(() => {
    if (!se) return;
    const key = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (ev.key === 'Delete' || ev.key === 'Backspace') { deleteEdge(se.from, se.to); setSelEdge(null); }
      if (ev.key === 'Escape') setSelEdge(null);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [se?.from, se?.to, se?.dashed]);
  return (
    <div className="cv" ref={wrapRef} onPointerDown={onBg}
      style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${22 * view.k}px ${22 * view.k}px` }}>
      <div className="cv-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
        <svg className="cv-svg" width={1} height={1}>
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">
              <path d="M0 0L10 5L0 10z" fill="currentColor" />
            </marker>
            <marker id="arrow-sel" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">
              <path d="M0 0L10 5L0 10z" style={{ fill: 'var(--ac)' }} />
            </marker>
          </defs>
          {edges.map(e => {
            const g = geom(e);
            if (!g) return null;
            const k = edgeKey(e);
            const isSel = k === selEdge;
            return (
              <g key={k}>
                <path className={'edge' + (e.dashed ? ' dashed' : '') + (isSel ? ' sel' : '')} markerEnd={isSel ? 'url(#arrow-sel)' : 'url(#arrow)'} d={g.d} />
                <path className="ehit" d={g.d} onPointerDown={ev => { ev.stopPropagation(); setSelEdge(k); }} />
                {e.label && <text className="elabel" x={g.mx} y={g.my} textAnchor="middle">{e.label}</text>}
              </g>
            );
          })}
          {link && (() => {
            const a = byId(link.from);
            if (!a) return null;
            const pa = posOf(a), sa = sizeOf(a.id);
            const x1 = pa.x + sa.w, y1 = pa.y + sa.h / 2, dx = Math.max(60, Math.abs(link.x - x1) / 2);
            return <path className="edge temp dashed" markerEnd="url(#arrow-sel)" d={`M${x1} ${y1} C${x1 + dx} ${y1}, ${link.x - dx} ${link.y}, ${link.x} ${link.y}`} />;
          })()}
        </svg>
        {cards.map(c => {
          const p = posOf(c);
          const lv = leaves(c);
          const status = effStatus(c);
          const kids = c.children ?? [];
          return (
            <div key={c.id} data-cid={c.id} className={'ccard' + (selId === c.id ? ' sel' : '') + (drag?.id === c.id ? ' moving' : '') + (link?.over === c.id ? ' linktarget' : '')}
              style={{ left: p.x, top: p.y, width: CARD_W, borderTopColor: c.color }} onPointerDown={e => startCard(e, c.id, p.x, p.y)}>
              <button className="chandle" title={t.connect} onPointerDown={e => startLink(e, c.id)} />
              <div className="chead"><span className="clabel">{c.label ?? ''}</span><span className={'chip ' + status}>{t[status]}</span></div>
              <div className="ctitle">{c.icon} {c.title}</div>
              {c.description && <p className="cdesc">{c.description}</p>}
              <div className="cprog"><span className="bar"><i style={{ width: progress(c) + '%' }} /></span><small>{lv.filter(x => x.status === 'done').length} {t.of} {lv.length}</small></div>
              {kids.length > 0 && (
                <div className="clist">{kids.map(k => <Sub key={k.id} item={k} depth={0} selId={selId} collapsed={collapsed} toggle={toggle} />)}</div>
              )}
              <div className="cfoot">
                {c.end && <span>{t.until} {fmt(c.end, lang)}</span>}
                {c.priority && <span className={'pr ' + c.priority}>⚑ {t[c.priority]} {t.prioWord}</span>}
              </div>
            </div>
          );
        })}
      </div>
      {cards.length === 0 && <div className="empty">{t.addRoot}</div>}
      {se && (() => {
        const g = geom(se);
        if (!g) return null;
        const pick = (dashed: boolean) => { editEdge(se, { dashed }); setSelEdge(se.from + '>' + se.to + (dashed ? '~' : '')); };
        return (
          <div className="eedit" style={{ left: g.mx * view.k + view.x, top: g.my * view.k + view.y }} onPointerDown={e => e.stopPropagation()}>
            <button className={se.dashed ? '' : 'on'} onClick={() => pick(false)}>{t.edgeSolid}</button>
            <button className={se.dashed ? 'on' : ''} onClick={() => pick(true)}>{t.edgeDashed}</button>
            <input key={selEdge + ':' + rev} defaultValue={se.label ?? ''} placeholder={t.edgeLabel}
              onBlur={e => editEdge(se, { label: e.target.value.trim() })} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            <button title={t.del} onClick={() => { deleteEdge(se.from, se.to); setSelEdge(null); }}>×</button>
          </div>
        );
      })()}
      <div className="czoom">
        <button onClick={() => zoomAt(1 / 1.2)}>−</button>
        <span>{Math.round(view.k * 100)}%</span>
        <button onClick={() => zoomAt(1.2)}>+</button>
        <button title={t.fit} onClick={fit}>⤢</button>
      </div>
    </div>
  );
}

export function Stages({ map }: { map: RoadMap }) {
  const t = T[useStore(s => s.lang)];
  const selId = useStore(s => s.sel);
  const [f, setF] = useState<'all' | 'active' | 'done'>('all');
  const [q, setQ] = useState('');
  const rows = map.items.filter(i => {
    const s = effStatus(i);
    return (f === 'all' || (f === 'done' ? s === 'done' : s !== 'done')) && i.title.toLowerCase().includes(q.toLowerCase());
  });
  return (
    <div className="stages">
      <span className="lbl">{t.stages}</span>
      <input placeholder={t.search} value={q} onChange={e => setQ(e.target.value)} />
      <div className="seg">
        {(['all', 'active', 'done'] as const).map(k => <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{t[k]}</button>)}
      </div>
      {rows.map(i => {
        const lv = leaves(i);
        return (
          <div key={i.id} className={'st' + (selId === i.id ? ' on' : '')} onClick={() => focusCard(i.id)}>
            <span className={'dotst ' + effStatus(i)} />
            <span className="stn">{i.title}</span>
            <small>{lv.filter(x => x.status === 'done').length}/{lv.length}</small>
          </div>
        );
      })}
    </div>
  );
}

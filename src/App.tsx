import { useEffect, useState, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { useStore, type Grad } from './store';
import { T } from './i18n';
import { parseMap, STATUSES, PRIORITIES, type Item, type RoadMap, type Status, type Priority } from './schema';
import { addChild, remove, move, moveTo, flat, find, progress, mapTree, uid, type DropPos } from './tree';
import { pickDir, fsSupported } from './storage';
import { VERSION } from './version';
import { Canvas, Stages } from './Canvas';

const st = useStore.getState;
const PALETTE = ['#8b7cf6', '#4f8ef7', '#2fb5a8', '#4caf7d', '#e0a73c', '#e5734b', '#e5546b', '#d46bd1'];
const DARK_GRADS: Grad[] = [
  { a: '#14161f', b: '#2a1f4d', angle: 160 },
  { a: '#0f2027', b: '#2c5364', angle: 135 },
  { a: '#11201a', b: '#1f3d33', angle: 150 },
  { a: '#2b1620', b: '#4a2a1c', angle: 160 },
];
const LIGHT_GRADS: Grad[] = [
  { a: '#fff7ed', b: '#ffe4e6', angle: 150 },
  { a: '#f0f9ff', b: '#e0e7ff', angle: 135 },
  { a: '#f0fdf4', b: '#ecfeff', angle: 150 },
  { a: '#ffffff', b: '#f1f5f9', angle: 180 },
];
const edit = (f: (items: Item[]) => Item[]) => st().editMap(m => ({ ...m, items: f(m.items) }));

const act = {
  add(parent: string | null) {
    const n: Item = { id: uid(), title: T[st().lang].untitled, status: 'todo' };
    edit(i => addChild(i, parent, n));
    st().patch({ sel: n.id });
  },
  del(id: string) {
    edit(i => remove(i, id));
    if (st().sel === id) st().patch({ sel: null });
  },
  mv(id: string, d: -1 | 1) {
    edit(i => move(i, id, d));
  },
  upd(id: string, p: Partial<Item>) {
    edit(i => mapTree(i, x => (x.id === id ? { ...x, ...p } : x)));
  },
  mvTo(id: string, target: string, pos: DropPos) {
    const m = st().maps.find(x => x.id === st().active);
    if (!m) return;
    const next = moveTo(m.items, id, target, pos);
    console.log('[dnd] moveTo changed:', next !== m.items, { id, target, pos });
    if (next !== m.items) edit(() => next);
  },
};

// Порядок карточек на доске: boardOrder из карты, остальные пункты идут в порядке дерева
const sortedBoard = (m: RoadMap): Item[] => {
  const items = flat(m.items).map(x => x.item);
  const rank = new Map((m.boardOrder ?? []).map((id, i) => [id, i] as [string, number]));
  const n = rank.size;
  return items.map((it, i) => ({ it, k: rank.get(it.id) ?? n + i })).sort((a, b) => a.k - b.k).map(x => x.it);
};

function boardMove(id: string, col: Status, target: string | null, pos: DropPos | null) {
  const m = st().maps.find(x => x.id === st().active);
  const it = m && find(m.items, id);
  if (!m || !it) return;
  const order = sortedBoard(m).map(i => i.id);
  const rest = order.filter(x => x !== id);
  let at = rest.length; // без цели: в конец колонки
  if (target && pos) {
    const ti = rest.indexOf(target);
    if (ti >= 0) at = pos === 'before' ? ti : ti + 1;
  }
  rest.splice(at, 0, id);
  if (rest.join('|') === order.join('|') && (it.status ?? 'todo') === col) return;
  st().editMap(mm => ({ ...mm, boardOrder: rest, items: mapTree(mm.items, x => (x.id === id ? { ...x, status: col } : x)) }));
}

let revealFn: (id: string) => void = () => {};

// Перетаскивание на событиях указателя: тянуть можно за всю строку (или карточку), старт после сдвига на 5 px
let suppressClick = false;

function startDrag(e: RPointerEvent, id: string, kind: 'row' | 'card') {
  if (e.button !== 0) return;
  if ((e.target as HTMLElement).closest('button, input, a, .chev')) return;
  console.log('[dnd] pointerdown', id);
  const x0 = e.clientX;
  const y0 = e.clientY;
  const pid = e.pointerId;
  const el = e.currentTarget as HTMLElement;
  let active = false;
  try { el.setPointerCapture(pid); } catch { /* не критично */ }
  const move = (ev: PointerEvent) => {
    if (!active) {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
      active = true;
      document.body.classList.add('dnd');
      console.log('[dnd] start', id);
    }
    const at = document.elementFromPoint(ev.clientX, ev.clientY);
    let target: string | null = null;
    let pos: DropPos | null = null;
    let col: Status | null = null;
    if (kind === 'row') {
      const r0 = at?.closest<HTMLElement>('[data-row]');
      if (r0 && r0.dataset.row !== id) {
        const r = r0.getBoundingClientRect();
        const y = (ev.clientY - r.top) / r.height;
        target = r0.dataset.row!;
        pos = y < 0.33 ? 'before' : y > 0.67 ? 'after' : 'inside';
      }
    } else {
      const c = at?.closest<HTMLElement>('[data-col]');
      if (c) {
        col = c.dataset.col as Status;
        const cd = at?.closest<HTMLElement>('[data-card]');
        if (cd && cd.dataset.card !== id) {
          const r = cd.getBoundingClientRect();
          target = cd.dataset.card!;
          pos = (ev.clientY - r.top) / r.height < 0.5 ? 'before' : 'after';
        }
      }
    }
    const d = st().drag;
    if (d && d.id === id && d.target === target && d.pos === pos && d.col === col) return;
    st().patch({ drag: { id, target, pos, col } });
  };
  const end = (ev: Event) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    try { el.releasePointerCapture(pid); } catch { /* не критично */ }
    if (!active) return;
    document.body.classList.remove('dnd');
    const d = st().drag;
    console.log('[dnd] end', ev.type, d);
    st().patch({ drag: null });
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 0);
    if (!d || ev.type === 'pointercancel') return;
    if (kind === 'row') {
      if (d.target && d.pos) {
        act.mvTo(id, d.target, d.pos);
        if (d.pos === 'inside') revealFn(d.target);
      }
    } else if (d.col) {
      boardMove(id, d.col, d.target, d.pos);
    }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}

function importText(text: string, label = '') {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    st().patch({ errors: [`${label}: ${String(e)}`] });
    return;
  }
  const r = parseMap(raw);
  if (!r.map) {
    st().patch({ errors: r.errors });
    return;
  }
  const m = st().maps.some(x => x.id === r.map!.id) ? { ...r.map, id: uid() } : r.map;
  st().commit(ms => [...ms, m]);
  st().patch({ active: m.id, sel: null, errors: [] });
}

async function chooseFolder() {
  try {
    const r = await pickDir();
    const ids = new Set(r.maps.map(m => m.id));
    st().commit(ms => [...ms.filter(m => !ids.has(m.id)), ...r.maps]);
    st().patch({ folder: r.name, errors: r.errors, active: st().active ?? r.maps[0]?.id ?? null });
  } catch {
    /* окно выбора закрыли — ничего не делаем */
  }
}

function exportMap(m: RoadMap) {
  const blob = new Blob([JSON.stringify({ ...m, id: undefined }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = m.title.replace(/[\\/:*?"<>|]/g, '_') + '.json';
  a.click();
  URL.revokeObjectURL(a.href);
}

function Node(p: {
  item: Item; depth: number; map: RoadMap; collapsed: Set<string>;
  toggle: (id: string) => void; reveal: (id: string) => void;
}) {
  const { item, depth, map, collapsed, toggle, reveal } = p;
  const sel = useStore(s => s.sel);
  const drag = useStore(s => s.drag);
  const t = T[useStore(s => s.lang)];
  const hover = drag?.target === item.id ? drag.pos : null;
  const kids = item.children ?? [];
  const open = !collapsed.has(item.id);
  const deps = (item.dependsOn ?? []).map(d => find(map.items, d)?.title).filter(Boolean) as string[];
  const stop = (f: () => void) => (e: RMouseEvent) => {
    e.stopPropagation();
    f();
  };
  return (
    <>
      <div
        data-row={item.id}
        className={'row' + (sel === item.id ? ' sel' : '') + (hover ? ' drop-' + hover : '') + (drag?.id === item.id ? ' dragging' : '')}
        style={{ paddingLeft: 10 + depth * 22, borderLeftColor: item.color }}
        onClick={() => { if (!suppressClick) st().patch({ sel: item.id }); }}
        onPointerDown={e => startDrag(e, item.id, 'row')}
      >
        <span className="grip" title={t.drag}>⋮⋮</span>
        <span className="chev" onClick={stop(() => toggle(item.id))}>{kids.length ? (open ? '▾' : '▸') : ''}</span>
        {item.icon && <span>{item.icon}</span>}
        <span className="ttl">{item.title}</span>
        {deps.length > 0 && <span className="dim" title={t.depends + ': ' + deps.join(', ')}>↳ {deps.length}</span>}
        {item.tags?.map(g => <span className="tag" key={g}>#{g}</span>)}
        {(item.start || item.end) && <span className="dim">{item.start ?? '…'} – {item.end ?? '…'}</span>}
        {item.priority && <span className={'pr ' + item.priority}>{t[item.priority]}</span>}
        <span className={'chip ' + (item.status ?? 'todo')}>{t[item.status ?? 'todo']}</span>
        <span className="bar"><i style={{ width: progress(item) + '%' }} /></span>
        <span className="act">
          <button title={t.addChild} onClick={stop(() => { act.add(item.id); reveal(item.id); })}>+</button>
          <button onClick={stop(() => act.mv(item.id, -1))}>↑</button>
          <button onClick={stop(() => act.mv(item.id, 1))}>↓</button>
          <button title={t.del} onClick={stop(() => act.del(item.id))}>×</button>
        </span>
      </div>
      {open && kids.map(k => <Node key={k.id} {...p} item={k} depth={depth + 1} />)}
    </>
  );
}

function Board({ map }: { map: RoadMap }) {
  const t = T[useStore(s => s.lang)];
  const drag = useStore(s => s.drag);
  const all = sortedBoard(map);
  return (
    <div className="board">
      {STATUSES.map(k => {
        const col = all.filter(i => (i.status ?? 'todo') === k);
        return (
          <div className={'col' + (drag?.col === k ? ' over' : '')} data-col={k} key={k}>
            <h3>{t[k]} <small>{col.length}</small></h3>
            {col.map(i => {
              const h = drag?.target === i.id ? drag.pos : null;
              return (
                <div className={'card' + (drag?.id === i.id ? ' dragging' : '') + (h ? ' drop-' + h : '')} data-card={i.id} key={i.id}
                  style={{ borderLeftColor: i.color }}
                  onClick={() => { if (!suppressClick) st().patch({ sel: i.id }); }}
                  onPointerDown={e => startDrag(e, i.id, 'card')}>
                  {i.icon} {i.title}
                  <span className="bar"><i style={{ width: progress(i) + '%' }} /></span>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function Editor({ map }: { map: RoadMap }) {
  const rev = useStore(s => s.rev);
  const sel = useStore(s => s.sel);
  const t = T[useStore(s => s.lang)];
  const it = sel ? find(map.items, sel) : undefined;
  if (!it) return null;
  const upd = (p: Partial<Item>) => act.upd(it.id, p);
  const F = (label: string, el: ReactNode) => <label className="f"><span>{label}</span>{el}</label>;
  const hasKids = !!it.children?.length;
  const deps = it.dependsOn ?? [];
  return (
    <aside className="ed" key={it.id + ':' + rev}>
      <button className="x" onClick={() => st().patch({ sel: null })}>{t.close}</button>
      {F(t.title, <input defaultValue={it.title} onBlur={e => e.target.value.trim() && upd({ title: e.target.value.trim() })} />)}
      {F(t.description, <textarea rows={3} defaultValue={it.description ?? ''} onBlur={e => upd({ description: e.target.value || undefined })} />)}
      {F(t.status, <select value={it.status ?? 'todo'} onChange={e => upd({ status: e.target.value as Status })}>{STATUSES.map(x => <option key={x} value={x}>{t[x]}</option>)}</select>)}
      {F(t.priority, <select value={it.priority ?? ''} onChange={e => upd({ priority: (e.target.value || undefined) as Priority | undefined })}><option value="">—</option>{PRIORITIES.map(x => <option key={x} value={x}>{t[x]}</option>)}</select>)}
      <div className="two">
        {F(t.start, <input type="date" value={it.start ?? ''} onChange={e => upd({ start: e.target.value || undefined })} />)}
        {F(t.end, <input type="date" value={it.end ?? ''} onChange={e => upd({ end: e.target.value || undefined })} />)}
      </div>
      {F(`${t.progress}: ${progress(it)}%${hasKids ? ' (' + t.autoProgress + ')' : ''}`,
        <input type="range" min={0} max={100} step={5} disabled={hasKids} defaultValue={progress(it)}
          onPointerUp={e => upd({ progress: Number(e.currentTarget.value) })}
          onKeyUp={e => e.key.startsWith('Arrow') && upd({ progress: Number(e.currentTarget.value) })} />)}
      {F(t.tags, <input defaultValue={(it.tags ?? []).join(', ')} onBlur={e => upd({ tags: e.target.value.split(',').map(x => x.trim()).filter(Boolean) })} />)}
      {F(t.links, <textarea rows={2} defaultValue={(it.links ?? []).join('\n')} onBlur={e => upd({ links: e.target.value.split('\n').map(x => x.trim()).filter(Boolean) })} />)}
      {it.links?.length ? <div className="links">{it.links.map(l => <a key={l} href={l} target="_blank" rel="noreferrer">{l}</a>)}</div> : null}
      <div className="two">
        {F(t.color, <span className="inline"><input type="color" value={it.color ?? '#7c6cf0'} onChange={e => upd({ color: e.target.value })} /><button onClick={() => upd({ color: undefined })}>{t.clear}</button></span>)}
        {F(t.icon, <input defaultValue={it.icon ?? ''} onBlur={e => upd({ icon: e.target.value.trim() || undefined })} />)}
      </div>
      <div className="f"><span>{t.depends}</span>
        <div className="deps">
          {flat(map.items).filter(x => x.item.id !== it.id).map(({ item: o, depth }) => (
            <label key={o.id} style={{ paddingLeft: depth * 12 }}>
              <input type="checkbox" checked={deps.includes(o.id)}
                onChange={e => upd({ dependsOn: e.target.checked ? [...deps, o.id] : deps.filter(d => d !== o.id) })} />
              {o.title}
            </label>
          ))}
        </div>
      </div>
    </aside>
  );
}

export default function App() {
  const s = useStore();
  const t = T[s.lang];
  const map = s.maps.find(m => m.id === s.active);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [showStyle, setShowStyle] = useState(false);
  const [naming, setNaming] = useState(false);
  const [delArm, setDelArm] = useState(false);
  const grad = s.grads[s.theme] ?? null;
  const setGrad = (v: Grad | null) => s.patch({ grads: { ...s.grads, [s.theme]: v } });
  const presets = s.theme === 'dark' ? DARK_GRADS : LIGHT_GRADS;
  const toggle = (id: string) => setCollapsed(c => {
    const n = new Set(c);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const reveal = (id: string) => setCollapsed(c => {
    const n = new Set(c);
    n.delete(id);
    return n;
  });

  revealFn = reveal;
  useEffect(() => { document.documentElement.dataset.theme = s.theme; }, [s.theme]);

  // Свои цвета: переопределяют переменные темы; фон хранится отдельно для светлой и тёмной темы
  useEffect(() => {
    const root = document.documentElement;
    const r = root.style;
    const bg = s.bgs[s.theme];
    const g = s.grads[s.theme];
    if (s.accent) r.setProperty('--ac', s.accent); else r.removeProperty('--ac');
    if (g) {
      // градиент заливает окно, а «плоские» цвета панелей считаются как среднее двух цветов
      r.setProperty('--bgi', `linear-gradient(${g.angle}deg, ${g.a}, ${g.b})`);
      r.setProperty('--bg', `color-mix(in srgb, ${g.a}, ${g.b})`);
      root.dataset.grad = '1';
    } else {
      r.removeProperty('--bgi');
      delete root.dataset.grad;
      if (bg) r.setProperty('--bg', bg); else r.removeProperty('--bg');
    }
    if (g || bg) {
      r.setProperty('--bg2', 'color-mix(in srgb, var(--bg), var(--fg) 5%)');
      r.setProperty('--bd', 'color-mix(in srgb, var(--bg), var(--fg) 14%)');
    } else {
      ['--bg2', '--bd'].forEach(k => r.removeProperty(k));
    }
  }, [s.accent, s.bgs, s.grads, s.theme]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || !(e.ctrlKey || e.metaKey)) return;
      if (e.code === 'KeyZ' && !e.shiftKey) { e.preventDefault(); st().undo(); }
      else if (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey)) { e.preventDefault(); st().redo(); }
    };
    const over = (e: DragEvent) => e.preventDefault();
    const drop = async (e: DragEvent) => {
      e.preventDefault();
      const f = e.dataTransfer?.files[0];
      if (f) importText(await f.text(), f.name);
    };
    window.addEventListener('keydown', key);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);

  const createMap = (title: string) => {
    if (!title.trim()) return;
    const m: RoadMap = { version: 1, id: uid(), title: title.trim(), items: [] };
    s.commit(ms => [...ms, m]);
    s.patch({ active: m.id, sel: null });
  };
  // удаление в два клика вместо confirm(): в десктопной версии (Electron) системные диалоги ломают фокус
  const delMap = () => {
    if (!map) return;
    if (!delArm) { setDelArm(true); setTimeout(() => setDelArm(false), 3000); return; }
    setDelArm(false);
    const rest = s.maps.filter(m => m.id !== map.id);
    s.commit(() => rest);
    s.patch({ active: rest[0]?.id ?? null, sel: null });
  };

  return (
    <div className="app">
      <aside className="side">
        <h1>RoadMap</h1>
        <nav>
          {s.maps.map(m => (
            <div key={m.id} className={'mi' + (m.id === s.active ? ' on' : '')} onClick={() => s.patch({ active: m.id, sel: null })}>{m.title}</div>
          ))}
        </nav>
        {map && s.view === 'canvas' && <Stages map={map} />}
        {naming
          ? <input autoFocus placeholder={t.name}
              onKeyDown={e => { if (e.key === 'Enter') { createMap(e.currentTarget.value); setNaming(false); } if (e.key === 'Escape') setNaming(false); }}
              onBlur={() => setNaming(false)} />
          : <button onClick={() => setNaming(true)}>+ {t.newMap}</button>}
        <label className="btn">{t.import}
          <input type="file" accept=".json,application/json" hidden
            onChange={async e => { const f = e.target.files?.[0]; if (f) importText(await f.text(), f.name); e.target.value = ''; }} />
        </label>
        <button disabled={!map} onClick={() => map && exportMap(map)}>{t.export}</button>
        {fsSupported && <button onClick={chooseFolder}>{s.folder ? t.folderOn + s.folder : t.folder}</button>}
        <p className="hint">{t.drop}</p>
        <p className="hint">v{VERSION}{s.drag ? ` · ${s.drag.id} → ${s.drag.target ?? s.drag.col ?? '—'} ${s.drag.pos ?? ''}` : ''}</p>
        <div className="grow" />
        <button onClick={() => setShowStyle(v => !v)}>{t.appearance}</button>
        {showStyle && (
          <div className="style">
            <span className="lbl">{t.accent}</span>
            <div className="sw">
              {PALETTE.map(c => (
                <button key={c} className={'dot' + (s.accent === c ? ' on' : '')} style={{ background: c }} aria-label={c} onClick={() => s.patch({ accent: c })} />
              ))}
              <input type="color" value={s.accent ?? '#8b7cf6'} onChange={e => s.patch({ accent: e.target.value })} />
            </div>
            <span className="lbl">{t.background}</span>
            <div className="sw">
              <button className={!grad ? 'on' : ''} onClick={() => setGrad(null)}>{t.solid}</button>
              <button className={grad ? 'on' : ''} onClick={() => setGrad(grad ?? presets[0])}>{t.gradient}</button>
            </div>
            {!grad && (
              <div className="sw">
                <input type="color" value={s.bgs[s.theme] ?? (s.theme === 'dark' ? '#1e1e1e' : '#ffffff')}
                  onChange={e => s.patch({ bgs: { ...s.bgs, [s.theme]: e.target.value } })} />
              </div>
            )}
            {grad && (
              <>
                <div className="sw">
                  <input type="color" value={grad.a} onChange={e => setGrad({ ...grad, a: e.target.value })} />
                  <input type="color" value={grad.b} onChange={e => setGrad({ ...grad, b: e.target.value })} />
                  <button title={t.swap} onClick={() => setGrad({ ...grad, a: grad.b, b: grad.a })}>⇄</button>
                </div>
                <span className="lbl">{t.angle}: {grad.angle}°</span>
                <input type="range" min={0} max={360} step={5} value={grad.angle} onChange={e => setGrad({ ...grad, angle: Number(e.target.value) })} />
                <div className="sw">
                  {presets.map(p => (
                    <button key={p.a + p.b} className="dot" aria-label={p.a + ' → ' + p.b}
                      style={{ background: `linear-gradient(${p.angle}deg, ${p.a}, ${p.b})` }} onClick={() => setGrad(p)} />
                  ))}
                </div>
              </>
            )}
            <button onClick={() => s.patch({ accent: null, bgs: {}, grads: {} })}>{t.reset}</button>
          </div>
        )}
        <button onClick={() => s.patch({ theme: s.theme === 'dark' ? 'light' : 'dark' })}>{s.theme === 'dark' ? t.light : t.dark}</button>
        <button onClick={() => s.patch({ lang: s.lang === 'ru' ? 'en' : 'ru' })}>{s.lang === 'ru' ? 'English' : 'Русский'}</button>
      </aside>

      <main className={s.view === 'canvas' && map ? 'cvmode' : ''}>
        {s.errors.length > 0 && (
          <div className="err">
            <b>{t.errors}</b>
            <ul>{s.errors.slice(0, 12).map((e, i) => <li key={i}>{e}</li>)}</ul>
            <button onClick={() => s.patch({ errors: [] })}>{t.close}</button>
          </div>
        )}
        {map ? (
          <>
            <header>
              <input className="mt" key={map.id + ':' + s.rev} defaultValue={map.title}
                onBlur={e => e.target.value.trim() && s.editMap(m => ({ ...m, title: e.target.value.trim() }))} />
              <div className="tools">
                <button className={s.view === 'canvas' ? 'on' : ''} onClick={() => s.patch({ view: 'canvas' })}>{t.canvas}</button>
                <button className={s.view === 'tree' ? 'on' : ''} onClick={() => s.patch({ view: 'tree' })}>{t.tree}</button>
                <button className={s.view === 'board' ? 'on' : ''} onClick={() => s.patch({ view: 'board' })}>{t.board}</button>
                <button title={t.undo + ' (Ctrl+Z)'} disabled={!s.past.length} onClick={s.undo}>↶</button>
                <button title={t.redo + ' (Ctrl+Y)'} disabled={!s.future.length} onClick={s.redo}>↷</button>
                <button onClick={() => act.add(null)}>+ {t.addRoot}</button>
                <button className={delArm ? 'danger' : ''} onClick={delMap}>{delArm ? t.delSure : t.delMap}</button>
              </div>
            </header>
            {s.view === 'canvas'
              ? <Canvas map={map} />
              : s.view === 'tree'
                ? map.items.map(i => <Node key={i.id} item={i} depth={0} map={map} collapsed={collapsed} toggle={toggle} reveal={reveal} />)
                : <Board map={map} />}
            {s.view !== 'canvas' && map.items.length === 0 && <div className="empty">{t.addRoot}</div>}
          </>
        ) : (
          <div className="empty">{t.empty}</div>
        )}
      </main>
      {map && s.sel && <Editor map={map} />}
    </div>
  );
}

'use strict';
/* ===== utilidades ===== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 10);
const rkey = n => { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < n; i++) s += a[Math.floor(Math.random() * a.length)]; return s; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function h(tag, a = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(a)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
let toastT;
function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 3200); }

/* ===== imagens (IndexedDB) ===== */
const idb = (() => {
  let db;
  const open = () => db ? Promise.resolve(db) : new Promise((res, rej) => {
    const r = indexedDB.open('mesa-virtual', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('img');
    r.onsuccess = () => { db = r.result; res(db); };
    r.onerror = () => rej(r.error);
  });
  const run = (mode, fn) => open().then(d => new Promise((res, rej) => {
    const t = d.transaction('img', mode), q = fn(t.objectStore('img'));
    t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error);
  }));
  return { put: (k, v) => run('readwrite', s => s.put(v, k)), get: k => run('readonly', s => s.get(k)), del: k => run('readwrite', s => s.delete(k)) };
})();

function fileToData(file, max, png) {
  return createImageBitmap(file).then(bm => {
    const k = Math.min(1, max / Math.max(bm.width, bm.height));
    const c = document.createElement('canvas'); c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k);
    c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
    return { data: c.toDataURL(png ? 'image/png' : 'image/jpeg', .86), w: c.width, h: c.height };
  });
}

const IMGS = new Map(), PEND = new Set();
function setImg(id, data) {
  const im = new Image(); im.onload = () => { IMGS.set(id, im); T.redraw(); T.renderLists(); }; im.src = data;
}
function getImg(id) {
  if (!id) return null;
  const c = IMGS.get(id); if (c) return c;
  if (PEND.has(id)) return null;
  PEND.add(id);
  if (S.role === 'guest') Net.sendHost({ t: 'img?', id });
  else idb.get(id).then(d => { if (d) setImg(id, d); });
  return null;
}

/* ===== estado e campanhas ===== */
const S = { camp: null, role: 'solo', me: 'Mestre', chat: [] };
const Store = {
  idx() { try { return JSON.parse(localStorage.getItem('mesa.idx') || '[]'); } catch { return []; } },
  setIdx(l) { localStorage.setItem('mesa.idx', JSON.stringify(l)); },
  load(id) { try { return JSON.parse(localStorage.getItem('mesa.c.' + id)); } catch { return null; } },
  create(name) {
    const c = { id: uid(), name, room: rkey(6), key: rkey(8), maps: [], map: null, tokens: [], draw: [], sheets: [], music: { vid: '', list: '', playing: false, pos: 0, ts: 0 } };
    localStorage.setItem('mesa.c.' + c.id, JSON.stringify(c));
    this.setIdx([...this.idx(), { id: c.id, name }]); return c;
  },
  remove(id) {
    const c = this.load(id);
    if (c) { c.maps.forEach(m => idb.del(m.id)); c.tokens.forEach(t => t.img && idb.del(t.img)); }
    localStorage.removeItem('mesa.c.' + id); this.setIdx(this.idx().filter(x => x.id !== id));
  }
};
let saveT;
function save() {
  if (!S.camp) return;
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try {
      if (S.role === 'guest') localStorage.setItem('mesa.guestSheets', JSON.stringify(S.camp.sheets));
      else localStorage.setItem('mesa.c.' + S.camp.id, JSON.stringify(S.camp));
    } catch (e) { toast('Sem espaço para salvar. Exporte e apague campanhas antigas.'); }
  }, 250);
}

async function exportCamp(id) {
  const c = Store.load(id); if (!c) return;
  const ids = [...c.maps.map(m => m.id), ...c.tokens.map(t => t.img).filter(Boolean)], imgs = {};
  for (const i of ids) imgs[i] = await idb.get(i);
  const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ camp: c, imgs })], { type: 'application/json' })), download: c.name.replace(/\W+/g, '_') + '.json' });
  document.body.append(a); a.click(); a.remove();
}
async function importCamp(file) {
  try {
    const { camp, imgs } = JSON.parse(await file.text());
    camp.id = uid(); camp.room = rkey(6); camp.key = rkey(8);
    for (const [k, v] of Object.entries(imgs || {})) if (v) await idb.put(k, v);
    localStorage.setItem('mesa.c.' + camp.id, JSON.stringify(camp));
    Store.setIdx([...Store.idx(), { id: camp.id, name: camp.name }]); renderHome(); toast('Campanha importada.');
  } catch { toast('Arquivo inválido.'); }
}

/* ===== ações sincronizadas ===== */
const GUEST_OPS = ['moveToken', 'addToken', 'updToken', 'delToken', 'addDraw'];
const curMap = () => S.camp && S.camp.maps.find(m => m.id === S.camp.map) || null;
function applyAct(op, p) {
  const c = S.camp;
  switch (op) {
    case 'moveToken': { const t = c.tokens.find(t => t.id === p.id); if (t) { t.x = p.x; t.y = p.y; } break; }
    case 'addToken': c.tokens.push(p.tok); break;
    case 'updToken': { const t = c.tokens.find(t => t.id === p.id); if (t) Object.assign(t, p.patch); break; }
    case 'delToken': c.tokens = c.tokens.filter(t => t.id !== p.id); break;
    case 'addDraw': c.draw.push(p.d); if (c.draw.length > 400) c.draw.shift(); break;
    case 'clearDraw': c.draw = c.draw.filter(d => d.map !== p.map); break;
    case 'addMap': c.maps.push(p.map); c.map = p.map.id; break;
    case 'setMap': c.map = p.id; break;
    case 'delMap': c.maps = c.maps.filter(m => m.id !== p.id); c.tokens = c.tokens.filter(t => t.map !== p.id); if (c.map === p.id) c.map = c.maps[0]?.id || null; break;
    case 'mapCfg': { const m = c.maps.find(m => m.id === p.id); if (m) Object.assign(m, p.patch); break; }
    case 'music': c.music = p.music; break;
  }
}
function act(op, p) {
  if (S.role === 'guest') {
    if (!GUEST_OPS.includes(op)) return;
    if (op === 'addToken') p.tok.owner = S.me;
    applyAct(op, p); Net.sendHost({ t: 'act', op, p }); save();
  } else { applyAct(op, p); save(); Net.bcastState(); }
  T.redraw(); T.renderLists();
}
function stateObj() {
  const c = S.camp; return { name: c.name, maps: c.maps, map: c.map, tokens: c.tokens, draw: c.draw, music: c.music };
}
function applyState(st) {
  const c = S.camp, keep = T.dragId && c.tokens.find(t => t.id === T.dragId);
  const musicChanged = JSON.stringify(st.music) !== JSON.stringify(c.music);
  Object.assign(c, st);
  if (keep) { const t = c.tokens.find(t => t.id === keep.id); if (t) { t.x = keep.x; t.y = keep.y; } }
  T.redraw(); T.renderLists(); T.syncMapCfg();
  if (musicChanged) Mu.apply(c.music);
}

/* ===== tela inicial ===== */
function renderHome() {
  const box = $('#campList'); box.replaceChildren();
  const l = Store.idx();
  if (!l.length) box.append(h('p', { class: 'muted' }, 'Nenhuma campanha ainda. Crie a primeira abaixo.'));
  l.forEach(x => box.append(h('div', { class: 'item' },
    h('span', { class: 'grow' }, x.name),
    h('button', { class: 'primary', onclick: () => openCamp(x.id) }, 'Abrir'),
    h('button', { onclick: () => exportCamp(x.id) }, 'Exportar'),
    h('button', { onclick: e => { const b = e.currentTarget; if (b.dataset.sure) { Store.remove(x.id); renderHome(); } else { b.dataset.sure = 1; b.textContent = 'Confirmar?'; setTimeout(() => { b.dataset.sure = ''; b.textContent = 'Excluir'; }, 3000); } } }, 'Excluir'))));
}
function showApp(on) { $('#home').hidden = on; $('#app').hidden = !on; document.body.classList.toggle('guest', S.role === 'guest'); }
function openCamp(id) {
  const c = Store.load(id); if (!c) return;
  S.camp = c; S.role = 'solo'; S.me = localStorage.getItem('mesa.me') || 'Mestre'; S.chat = [];
  enterApp();
}
function enterApp() {
  $('#campTitle').textContent = S.camp.name; showApp(true);
  goTab('mesa'); T.enter(); Net.renderLobby(); SH.enter();
}
function goTab(n) {
  $$('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === n));
  $$('.pane').forEach(p => p.classList.toggle('on', p.id === 'pane-' + n));
  if (n === 'mesa') T.resize();
}
function leaveApp() {
  Net.close(); Mu.stop(); S.camp = null; S.role = 'solo'; showApp(false); renderHome();
}

'use strict';
/* ===== MESA (tabletop) ===== */
const T = {
  tool: 'select', view: { x: 0, y: 0, k: 1 }, sel: null, dragId: null,
  ruler: null, remote: null, pen: null, _raf: 0, _lastSend: 0,

  world() {
    const m = curMap();
    return { w: m ? m.w : 2800, h: m ? m.h : 2000, g: m ? m.grid : 70, unit: m ? m.unit : '1,5 m', id: m ? m.id : null, blank: !m || m.blank };
  },
  show() { return $('#gridShow').checked; },
  snapOn() { return $('#snap').checked; },
  size() { const c = $('#stage'); return { w: c.clientWidth, h: c.clientHeight }; },
  toWorld(sx, sy) { const v = T.view; return { x: (sx - v.x) / v.k, y: (sy - v.y) / v.k }; },
  evPos(e) { const r = $('#stage').getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; },

  resize() {
    const c = $('#stage'), d = devicePixelRatio || 1;
    c.width = Math.max(1, c.clientWidth * d); c.height = Math.max(1, c.clientHeight * d); T.redraw();
  },
  fit() {
    const w = T.world(), s = T.size(); if (!s.w) return;
    const k = Math.min(s.w / w.w, s.h / w.h) * .96;
    T.view = { k, x: (s.w - w.w * k) / 2, y: (s.h - w.h * k) / 2 }; T.redraw();
  },
  redraw() { if (T._raf) return; T._raf = requestAnimationFrame(() => { T._raf = 0; T.paint(); }); },

  snapPt(p) { if (!T.snapOn()) return p; const s = T.world().g / 2; return { x: Math.round(p.x / s) * s, y: Math.round(p.y / s) * s }; },
  snapTok(t) {
    if (!T.snapOn()) return;
    const g = T.world().g;
    const f = (v, sz) => sz % 2 === 0 ? Math.round(v / g) * g : Math.floor(v / g) * g + g / 2;
    t.x = f(t.x, t.size); t.y = f(t.y, t.size);
  },
  unitInfo(u) { const m = String(u).match(/([\d.,]+)\s*(.*)/); return { v: m ? parseFloat(m[1].replace(',', '.')) || 1 : 1, s: m ? m[2] : '' }; },
  fmt(cells) {
    const u = T.unitInfo(T.world().unit), n = cells * u.v;
    return (Math.round(n * 10) / 10).toString().replace('.', ',') + (u.s ? ' ' + u.s : '') + '  (' + (Math.round(cells * 10) / 10).toString().replace('.', ',') + ' casas)';
  },

  paint() {
    const cv = $('#stage'), ctx = cv.getContext('2d'), d = devicePixelRatio || 1, v = T.view, W = T.world(), c = S.camp;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    if (!c) return;
    ctx.setTransform(d * v.k, 0, 0, d * v.k, d * v.x, d * v.y);
    const img = W.id && !W.blank ? getImg(W.id) : null;
    ctx.fillStyle = '#1a1d23'; ctx.fillRect(0, 0, W.w, W.h);
    if (img) ctx.drawImage(img, 0, 0, W.w, W.h);
    if (T.show()) {
      ctx.beginPath();
      for (let x = 0; x <= W.w; x += W.g) { ctx.moveTo(x, 0); ctx.lineTo(x, W.h); }
      for (let y = 0; y <= W.h; y += W.g) { ctx.moveTo(0, y); ctx.lineTo(W.w, y); }
      ctx.strokeStyle = img ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.1)'; ctx.lineWidth = 1 / v.k; ctx.stroke();
    }
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const s of c.draw) if (s.map === c.map) T.stroke(ctx, s);
    if (T.pen) T.stroke(ctx, T.pen);
    for (const t of c.tokens) if (t.map === c.map) T.token(ctx, t, W.g);
    const sel = c.tokens.find(t => t.id === T.sel);
    if (sel && sel.map === c.map) { ctx.beginPath(); ctx.arc(sel.x, sel.y, sel.size * W.g / 2 + 4 / v.k, 0, 7); ctx.strokeStyle = '#fff'; ctx.setLineDash([6 / v.k, 4 / v.k]); ctx.lineWidth = 2 / v.k; ctx.stroke(); ctx.setLineDash([]); }
    if (T.remote && Date.now() < T.remote.exp && T.remote.r.map === c.map) T.shape(ctx, T.remote.r, W.g, true);
    if (T.ruler) T.shape(ctx, T.ruler, W.g, false);
  },
  stroke(ctx, s) {
    ctx.beginPath(); s.pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    if (s.pts.length === 1) ctx.lineTo(s.pts[0][0] + .1, s.pts[0][1]);
    ctx.strokeStyle = s.color; ctx.lineWidth = s.w / T.view.k * 1.2 + 1; ctx.stroke();
  },
  token(ctx, t, g) {
    const r = t.size * g / 2 * .94, v = T.view.k;
    ctx.save(); ctx.beginPath(); ctx.arc(t.x, t.y, r, 0, 7); ctx.fillStyle = t.color; ctx.fill(); ctx.clip();
    const im = t.img ? getImg(t.img) : null;
    if (im) { const s = Math.min(im.width, im.height); ctx.drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, t.x - r, t.y - r, 2 * r, 2 * r); }
    else { ctx.fillStyle = '#0008'; ctx.font = `700 ${r}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText((t.name || '?').slice(0, 2).toUpperCase(), t.x, t.y + r * .05); }
    ctx.restore();
    ctx.beginPath(); ctx.arc(t.x, t.y, r, 0, 7); ctx.strokeStyle = '#000a'; ctx.lineWidth = 3 / v; ctx.stroke();
    ctx.strokeStyle = t.color; ctx.lineWidth = 1.6 / v; ctx.stroke();
    if (t.hpMax > 0) {
      const bw = r * 1.7, bh = Math.max(5 / v, g * .09), by = t.y + r + 3 / v, p = clamp(t.hp / t.hpMax, 0, 1);
      ctx.fillStyle = '#000b'; ctx.fillRect(t.x - bw / 2, by, bw, bh);
      ctx.fillStyle = p < .3 ? '#eb5757' : '#6fcf97'; ctx.fillRect(t.x - bw / 2, by, bw * p, bh);
    }
    if (t.name) {
      const fs = Math.max(12 / v, g * .2), ty = t.y + r + (t.hpMax > 0 ? Math.max(5 / v, g * .09) + 4 / v : 0) + fs;
      ctx.font = `600 ${fs}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = fs * .25; ctx.strokeStyle = '#000'; ctx.strokeText(t.name, t.x, ty); ctx.fillStyle = '#fff'; ctx.fillText(t.name, t.x, ty);
    }
  },
  // geometria da régua: retorna {path(), label}
  shape(ctx, r, g, remote) {
    const { a, b } = r, dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), v = T.view.k;
    let label = '';
    ctx.save(); ctx.globalAlpha = remote ? .8 : 1; ctx.lineWidth = 2.5 / v; ctx.strokeStyle = r.color; ctx.fillStyle = r.color + '40';
    ctx.beginPath();
    if (r.shape === 'line') { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); label = T.fmt(len / g); }
    else if (r.shape === 'circle') { ctx.arc(a.x, a.y, len, 0, 7); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); label = 'raio ' + T.fmt(len / g); }
    else if (r.shape === 'cone') {
      const ang = Math.atan2(dy, dx), half = Math.atan(.5);
      ctx.moveTo(a.x, a.y); ctx.arc(a.x, a.y, len, ang - half, ang + half); ctx.closePath(); label = 'cone ' + T.fmt(len / g);
    } else if (r.shape === 'square') {
      const s = Math.max(Math.abs(dx), Math.abs(dy)); ctx.rect(a.x - s, a.y - s, 2 * s, 2 * s); label = 'lado ' + T.fmt(2 * s / g);
    } else if (r.shape === 'rect') { ctx.rect(a.x, a.y, dx, dy); label = T.fmt(Math.abs(dx) / g) + ' × ' + T.fmt(Math.abs(dy) / g); }
    if (r.shape !== 'line') ctx.fill();
    ctx.stroke(); ctx.restore();
    ctx.beginPath(); ctx.arc(a.x, a.y, 4 / v, 0, 7); ctx.fillStyle = r.color; ctx.fill();
    if (!remote) { const m = $('#measure'); m.textContent = label; m.hidden = false; }
  },
  setRemote(r) { T.remote = r ? { r, exp: Date.now() + 6000 } : null; T.redraw(); if (r) setTimeout(T.redraw, 6100); },

  hit(p) {
    const W = T.world(), c = S.camp;
    for (let i = c.tokens.length - 1; i >= 0; i--) { const t = c.tokens[i]; if (t.map === c.map && Math.hypot(p.x - t.x, p.y - t.y) <= t.size * W.g / 2) return t; }
    return null;
  },

  /* ----- entrada ----- */
  init() {
    const cv = $('#stage'), pts = new Map(); let mode = null, pinch = null, off = null, panFrom = null;
    new ResizeObserver(T.resize).observe(cv);
    cv.addEventListener('pointerdown', e => {
      if (!S.camp) return;
      cv.setPointerCapture(e.pointerId); const sp = T.evPos(e); pts.set(e.pointerId, sp);
      if (pts.size === 2) { const [p, q] = [...pts.values()]; pinch = { d: Math.hypot(p.x - q.x, p.y - q.y) || 1, cx: (p.x + q.x) / 2, cy: (p.y + q.y) / 2, v: { ...T.view } }; mode = 'pinch'; T.ruler = null; T.pen = null; return; }
      const w = T.toWorld(sp.x, sp.y); T.ruler = null; $('#measure').hidden = true;
      if (T.tool === 'select') {
        const t = T.hit(w);
        if (t) { T.sel = t.id; T.dragId = t.id; off = { x: t.x - w.x, y: t.y - w.y }; mode = 'token'; T.renderLists(); }
        else { T.sel = null; mode = 'pan'; panFrom = { sx: sp.x, sy: sp.y, v: { ...T.view } }; T.renderLists(); }
      } else if (T.tool === 'pen') { mode = 'pen'; T.pen = { map: S.camp.map, color: $('#penColor').value, w: 3, pts: [[w.x, w.y]] }; }
      else { const a = T.snapPt(w); T.ruler = { shape: T.tool, a, b: a, color: $('#penColor').value, map: S.camp.map }; mode = 'ruler'; }
      T.redraw();
    });
    cv.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      const sp = T.evPos(e); pts.set(e.pointerId, sp);
      if (mode === 'pinch' && pts.size >= 2) {
        const [p, q] = [...pts.values()], d = Math.hypot(p.x - q.x, p.y - q.y), cx = (p.x + q.x) / 2, cy = (p.y + q.y) / 2;
        const k = clamp(pinch.v.k * d / pinch.d, .05, 6), wx = (pinch.cx - pinch.v.x) / pinch.v.k, wy = (pinch.cy - pinch.v.y) / pinch.v.k;
        T.view = { k, x: cx - wx * k, y: cy - wy * k }; T.redraw(); return;
      }
      const w = T.toWorld(sp.x, sp.y);
      if (mode === 'pan') { T.view = { ...panFrom.v, x: panFrom.v.x + sp.x - panFrom.sx, y: panFrom.v.y + sp.y - panFrom.sy }; T.redraw(); }
      else if (mode === 'token') {
        const t = S.camp.tokens.find(t => t.id === T.dragId); if (!t) return;
        t.x = w.x + off.x; t.y = w.y + off.y; T.redraw();
        const now = Date.now(); if (now - T._lastSend > 70) { T._lastSend = now; const c = { ...t }; T.snapTok(c); act('moveToken', { id: t.id, x: c.x, y: c.y }); }
      } else if (mode === 'ruler') {
        T.ruler.b = T.snapPt(w); T.redraw();
        const now = Date.now(); if (now - T._lastSend > 90) { T._lastSend = now; Net.sendRuler(T.ruler); }
      } else if (mode === 'pen') {
        const l = T.pen.pts[T.pen.pts.length - 1]; if (Math.hypot(w.x - l[0], w.y - l[1]) * T.view.k > 2) { T.pen.pts.push([Math.round(w.x), Math.round(w.y)]); T.redraw(); }
      }
    });
    const up = e => {
      pts.delete(e.pointerId);
      if (mode === 'pinch') { if (pts.size < 2) mode = null; return; }
      if (mode === 'token') { const t = S.camp.tokens.find(t => t.id === T.dragId); if (t) { T.snapTok(t); act('moveToken', { id: t.id, x: t.x, y: t.y }); } T.dragId = null; }
      if (mode === 'ruler' && T.ruler) Net.sendRuler(T.ruler);
      if (mode === 'pen' && T.pen) { if (T.pen.pts.length) act('addDraw', { d: T.pen }); T.pen = null; }
      mode = null; T.redraw();
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => {
      e.preventDefault(); const sp = T.evPos(e), v = T.view, k = clamp(v.k * Math.pow(1.0015, -e.deltaY), .05, 6), wx = (sp.x - v.x) / v.k, wy = (sp.y - v.y) / v.k;
      T.view = { k, x: sp.x - wx * k, y: sp.y - wy * k }; T.redraw();
    }, { passive: false });

    $$('#toolbar [data-tool]').forEach(b => b.onclick = () => { T.tool = b.dataset.tool; T.ruler = null; $('#measure').hidden = true; $$('#toolbar [data-tool]').forEach(x => x.classList.toggle('on', x === b)); T.redraw(); });
    $('#btnFit').onclick = T.fit;
    $('#btnClearDraw').onclick = () => act('clearDraw', { map: S.camp.map });
    $('#sideToggle').onclick = () => { $('#side').classList.toggle('open'); };
    $$('.subtabs [data-side]').forEach(b => b.onclick = () => T.sideTab(b.dataset.side));
    $('#gridShow').onchange = T.redraw;
    $('#gridSize').onchange = e => { const m = curMap(); if (m) act('mapCfg', { id: m.id, patch: { grid: clamp(+e.target.value || 70, 16, 400) } }); };
    $('#gridUnit').onchange = e => { const m = curMap(); if (m) act('mapCfg', { id: m.id, patch: { unit: e.target.value || '1,5 m' } }); };
    $('#mapFile').onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try {
        const { data, w, h } = await fileToData(f, 2600, false), id = 'map-' + uid();
        await idb.put(id, data); setImg(id, data);
        act('addMap', { map: { id, name: f.name.replace(/\.\w+$/, '').slice(0, 30), grid: 70, unit: '1,5 m', w, h } }); T.fit();
      } catch { toast('Não consegui ler essa imagem.'); }
    };
    $('#btnAddToken').onclick = async () => {
      const f = $('#tkImg').files[0]; let img = null;
      if (f) { try { const r = await fileToData(f, 256, true); img = 'tk-' + uid(); setImg(img, r.data); if (S.role === 'guest') Net.sendHost({ t: 'imgup', id: img, data: r.data }); else await idb.put(img, r.data); } catch { toast('Imagem inválida.'); } }
      const s = T.size(), p = T.toWorld(s.w / 2, s.h / 2), t = { id: uid(), map: S.camp.map, x: p.x, y: p.y, size: +$('#tkSize').value, color: $('#tkColor').value, img, name: $('#tkName').value.trim(), hp: 0, hpMax: 0, owner: S.me };
      T.snapTok(t); act('addToken', { tok: t }); T.sel = t.id; $('#tkName').value = ''; $('#tkImg').value = ''; T.renderLists();
    };
  },
  enter() {
    T.sel = null; T.ruler = null; T.remote = null; T.resize(); T.fit(); T.renderLists(); T.syncMapCfg();
    if (S.camp.music && (S.camp.music.vid || S.camp.music.list)) Mu.apply(S.camp.music);
  },
  sideTab(n) { $$('.subtabs [data-side]').forEach(b => b.classList.toggle('on', b.dataset.side === n)); $$('.sp').forEach(p => p.classList.toggle('on', p.id === 'sp-' + n)); },
  syncMapCfg() { const m = curMap(); if (!m) return; if (document.activeElement !== $('#gridSize')) $('#gridSize').value = m.grid; if (document.activeElement !== $('#gridUnit')) $('#gridUnit').value = m.unit; },

  renderLists() {
    const c = S.camp; if (!c) return;
    const ml = $('#mapList'); ml.replaceChildren();
    c.maps.forEach(m => ml.append(h('div', { class: 'item' + (m.id === c.map ? ' sel' : '') },
      h('span', { class: 'grow' }, m.name),
      S.role !== 'guest' && m.id !== c.map ? h('button', { onclick: () => { act('setMap', { id: m.id }); T.fit(); T.syncMapCfg(); } }, 'Usar') : null,
      S.role !== 'guest' ? h('button', { onclick: () => { act('delMap', { id: m.id }); idb.del(m.id); T.fit(); } }, 'X') : null)));
    if (S.role !== 'guest') ml.append(h('button', { onclick: () => { act('addMap', { map: { id: 'map-' + uid(), name: 'Mapa em branco', blank: true, grid: 70, unit: '1,5 m', w: 2800, h: 2000 } }); T.fit(); } }, 'Mapa em branco'));
    const tl = $('#tokenList'); tl.replaceChildren();
    c.tokens.filter(t => t.map === c.map).forEach(t => tl.append(h('div', { class: 'item' + (t.id === T.sel ? ' sel' : ''), onclick: () => { T.sel = t.id; T.renderLists(); T.redraw(); } },
      h('span', { class: 'dot', style: 'background:' + t.color }), h('span', { class: 'grow' }, t.name || '(sem nome)'),
      t.hpMax > 0 ? h('span', { class: 'muted' }, t.hp + '/' + t.hpMax) : null)));
    const ed = $('#tkEdit'), t = c.tokens.find(x => x.id === T.sel);
    ed.hidden = !t; if (!t) return; ed.replaceChildren();
    const up = patch => act('updToken', { id: t.id, patch });
    ed.append(h('h3', {}, 'Token selecionado'),
      h('input', { value: t.name, placeholder: 'Nome', maxlength: 24, onchange: e => up({ name: e.target.value }) }),
      h('div', { class: 'row' },
        h('input', { type: 'color', value: t.color, onchange: e => up({ color: e.target.value }) }),
        h('select', { onchange: e => up({ size: +e.target.value }) }, [1, 2, 3, 4].map(n => h('option', { value: n, selected: n === t.size }, n + (n > 1 ? ' casas' : ' casa'))))),
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'PV'),
        h('input', { type: 'number', value: t.hp, style: 'max-width:80px', onchange: e => up({ hp: +e.target.value || 0 }) }), '/',
        h('input', { type: 'number', value: t.hpMax, style: 'max-width:80px', onchange: e => up({ hpMax: Math.max(0, +e.target.value || 0) }) })),
      h('button', { onclick: () => { act('delToken', { id: t.id }); T.sel = null; T.renderLists(); } }, 'Remover token'));
  }
};

/* ===== MÚSICA (YouTube) ===== */
function ytParse(u) {
  try {
    const x = new URL(u.trim()), list = x.searchParams.get('list') || ''; let vid = '';
    if (x.hostname.includes('youtu.be')) vid = x.pathname.slice(1);
    else vid = x.searchParams.get('v') || (x.pathname.match(/\/(embed|shorts)\/([\w-]{11})/) || [])[2] || '';
    return { vid: vid.slice(0, 11), list };
  } catch { return { vid: '', list: '' }; }
}
const Mu = {
  p: null, cur: '', apiP: null,
  api() {
    if (Mu.apiP) return Mu.apiP;
    return Mu.apiP = new Promise((res, rej) => {
      if (window.YT && YT.Player) return res();
      window.onYouTubeIframeAPIReady = res;
      const s = h('script', { src: 'https://www.youtube.com/iframe_api' }); s.onerror = () => { Mu.apiP = null; rej(); }; document.head.append(s);
    });
  },
  async ensure() {
    await Mu.api(); if (Mu.p) return Mu.p;
    const wrap = $('#ytWrap'); if (!$('#ytBox')) wrap.append(h('div', { id: 'ytBox' }));
    return Mu.p = await new Promise(res => { const p = new YT.Player('ytBox', { width: '100%', height: '100%', playerVars: { playsinline: 1, rel: 0 }, events: { onReady: () => { p.setVolume(+$('#ytVol').value); res(p); } } }); });
  },
  async apply(m) {
    let p; try { p = await Mu.ensure(); } catch { return toast('Não consegui carregar o player do YouTube.'); }
    if (!m.vid && !m.list) { p.stopVideo(); Mu.cur = ''; return; }
    const key = m.vid + '|' + m.list, pos = m.playing ? m.pos + (Date.now() - m.ts) / 1000 : m.pos;
    if (key !== Mu.cur) {
      Mu.cur = key;
      if (m.vid) (m.playing ? p.loadVideoById : p.cueVideoById).call(p, { videoId: m.vid, startSeconds: pos });
      else (m.playing ? p.loadPlaylist : p.cuePlaylist).call(p, { list: m.list, listType: 'playlist' });
      if (m.playing && S.role === 'guest') setTimeout(() => { if ([-1, 5, 2].includes(p.getPlayerState())) toast('Toque no player (aba Música) para liberar o áudio.'); }, 2000);
    } else if (m.playing) { if (m.vid && Math.abs(p.getCurrentTime() - pos) > 3) p.seekTo(pos, true); p.playVideo(); }
    else p.pauseVideo();
  },
  async set(playing, fresh) {
    if (S.role === 'guest') return;
    let m = { ...S.camp.music };
    if (fresh) { const r = ytParse($('#ytUrl').value); if (!r.vid && !r.list) return toast('Link do YouTube inválido.'); m = { ...r, pos: 0 }; }
    else { try { const p = await Mu.ensure(); m.pos = m.vid ? p.getCurrentTime() : 0; } catch { return; } }
    m.playing = playing; m.ts = Date.now();
    act('music', { music: m }); Mu.apply(m);
  },
  stop() { if (Mu.p) { try { Mu.p.destroy(); } catch { } Mu.p = null; Mu.cur = ''; } },
  init() {
    $('#btnYtLoad').onclick = () => Mu.set(true, true);
    $('#btnYtPlay').onclick = () => Mu.set(true, false);
    $('#btnYtPause').onclick = () => Mu.set(false, false);
    $('#ytVol').oninput = e => { if (Mu.p) Mu.p.setVolume(+e.target.value); };
  }
};

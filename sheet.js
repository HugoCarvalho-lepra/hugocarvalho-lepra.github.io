'use strict';
/* ===== FICHA: texto -> ficha interativa ===== */
const EXAMPLE = `Nome: Thorin Pedra-Férrea
Classe: Guerreiro
Raça: Anão
Nível: 3
PV: 24/30
Mana: 4/8
CA: 16
Força: 16
Destreza: 12
Constituição: 15
Inteligência: 9
Sabedoria: 11
Carisma: 8

Perícias:
[Físicas]
- Atletismo +5
- Acrobacia +1
[Mentais]
- Percepção +2
- Intimidação +1
- História -1

Inventário:
- [x] Machado de batalha
- [ ] Poção de cura
- [ ] Corda (15 m)

Anotações:
Procura o martelo do avô, perdido nas minas de Karak.`;

const ATTR = /^(for(ç|c)a|destreza|constitui(ç|c)(ã|a)o|intelig(ê|e)ncia|sabedoria|carisma|str|dex|con|int|wis|cha|agilidade|vigor|presen(ç|c)a|intelecto)$/i;
const NOTEKEY = /nota|hist(ó|o)ria d|descri|background|anota|apar(ê|e)ncia|personalidade/i;
const SKILLKEY = /per(í|i)cia|skill|compet(ê|e)ncia/i;

/* ----- sistema de dados ----- */
const DEFAULT_DICE = { faces: 20, count: 1, mode: 'sum', target: 6, bonus: 'dnd', countFrom: 'fixed' };
const MODES = {
  sum: 'Somar todos os dados + bônus',
  high: 'Maior dado + bônus',
  low: 'Menor dado + bônus',
  pool: 'Contar sucessos (reserva de dados)',
  under: 'Rolar abaixo do valor (sucesso se ≤)'
};
const MODE_HINT = {
  sum: 'Rola os dados, soma tudo e adiciona o bônus do atributo ou o valor da perícia.',
  high: 'Rola os dados e fica com o maior (vantagem). Soma o bônus.',
  low: 'Rola os dados e fica com o menor (desvantagem). Soma o bônus.',
  pool: 'O valor do atributo/perícia não é somado. Cada dado igual ou acima do alvo conta como um sucesso. Combine com "quantidade vem do valor" para montar a reserva.',
  under: 'O valor do atributo/perícia é o alvo: o teste passa quando o resultado é menor ou igual a ele (ex.: d100 com perícia 60).'
};
const sgn = n => (n >= 0 ? '+' : '') + n;

function planOf(cfg, val, attr) {
  const f = clamp(Math.round(+cfg.faces) || 20, 2, 1000);
  let n = clamp(Math.round(+cfg.count) || 1, 1, 30);
  const fromVal = cfg.countFrom === 'value' && val != null;
  if (fromVal) n = clamp(Math.round(val), 1, 30);
  let flat = 0;
  if (val != null && !fromVal && cfg.mode !== 'under' && cfg.mode !== 'pool')
    flat = attr ? (cfg.bonus === 'dnd' ? Math.floor((val - 10) / 2) : cfg.bonus === 'direct' ? val : 0)
                : (cfg.bonus === 'none' ? 0 : val);
  return { n, f, flat };
}
function btnLabel(cfg, val, attr) {
  const { n, f, flat } = planOf(cfg, val, attr);
  if (cfg.mode === 'under') return val == null ? `${n}d${f}` : `${n}d${f} ≤ ${val}`;
  if (cfg.mode === 'pool') return `${n}d${f}`;
  return `${n > 1 ? n : ''}d${f}${flat ? ' ' + sgn(flat) : ''}`;
}
function sheetRoll(cfg, val, attr) {
  const { n, f, flat } = planOf(cfg, val, attr);
  if (cfg.mode === 'under' && val == null) return { err: 'Defina um valor para esta perícia antes de rolar.' };
  const rs = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * f));
  const list = `[${rs.join(', ')}]`, dd = `${n}d${f}`, add = flat ? ' ' + sgn(flat) : '';
  const sum = rs.reduce((a, b) => a + b, 0);
  switch (cfg.mode) {
    case 'high': return { txt: `${dd} maior: ${list}${add} = ${Math.max(...rs) + flat}` };
    case 'low': return { txt: `${dd} menor: ${list}${add} = ${Math.min(...rs) + flat}` };
    case 'pool': {
      const t = clamp(Math.round(+cfg.target) || 6, 1, f), k = rs.filter(r => r >= t).length;
      return { txt: `${dd} (sucesso ≥ ${t}): ${list} → ${k} sucesso${k === 1 ? '' : 's'}` };
    }
    case 'under': return { txt: `${dd}: ${list}${n > 1 ? ' = ' + sum : ''} contra ${val} → ${sum <= val ? 'SUCESSO' : 'FALHA'}` };
    default: return { txt: `${dd}: ${list}${add} = ${sum + flat}` };
  }
}

/* ----- conversão texto <-> dados da ficha ----- */
function addItem(sec, txt) {
  let done = false, box = false; const cb = txt.match(/^\[( |x|X)\]\s*(.*)$/);
  if (cb) { box = true; done = cb[1] !== ' '; txt = cb[2]; }
  const m = txt.match(/\(?([+-]\d+)\)?\s*$/);
  sec.items.push({ t: txt.trim(), mod: m ? +m[1] : null, done, box });
}
function skillFrom(txt, g) {
  txt = txt.trim();
  const m = txt.match(/^(.*?)[\s:]*\(?\s*([+-]?\d+)\s*\)?\s*%?$/);
  if (m && m[1].trim()) return { g, t: m[1].trim(), val: +m[2], sg: /^[+-]/.test(m[2]) };
  return { g, t: txt, val: null, sg: false };
}
function parseSheet(text) {
  const d = { fields: [], bars: [], stats: [], skills: [], lists: [], notes: [] }; let cur = null, grp = '';
  const loose = () => { let n = d.notes.find(n => n.title === 'Anotações'); if (!n) { n = { type: 'notes', title: 'Anotações', text: '' }; d.notes.push(n); } return n; };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { if (cur && cur.type === 'notes') cur.text += '\n'; continue; }
    const sec = line.match(/^#{1,3}\s*(.+?)\s*:?$/) || line.match(/^([^:\d\[][^:]{0,38}):$/);
    if (sec) {
      const title = sec[1].trim();
      if (SKILLKEY.test(title)) { cur = { type: 'skills' }; grp = ''; }
      else if (NOTEKEY.test(title)) { cur = { type: 'notes', title, text: '' }; d.notes.push(cur); }
      else { cur = { type: 'list', title, items: [] }; d.lists.push(cur); }
      continue;
    }
    if (cur && cur.type === 'notes') { cur.text += line + '\n'; continue; }
    if (cur && cur.type === 'skills') {
      const gm = line.match(/^\[(.+)\]$/);
      if (gm) { grp = gm[1].trim(); continue; }
      const bl = line.match(/^[-*•]\s*(.*)$/);
      if (bl) { d.skills.push(skillFrom(bl[1], grp)); continue; }
      if (!line.includes(':')) { d.skills.push(skillFrom(line, grp)); continue; }
    }
    const bullet = line.match(/^[-*•]\s*(.*)$/);
    if (bullet) { if (!cur || cur.type !== 'list') { cur = { type: 'list', title: 'Itens', items: [] }; d.lists.push(cur); } addItem(cur, bullet[1]); continue; }
    const kv = line.match(/^([^:]{1,40}):\s*(.+)$/);
    if (kv) {
      cur = null; const k = kv[1].trim(), v = kv[2].trim(), b = v.match(/^(-?\d+)\s*\/\s*(\d+)$/);
      if (b) d.bars.push({ k, cur: +b[1], max: +b[2] });
      else if (/^[+-]?\d+$/.test(v)) d.stats.push({ k, n: +v });
      else d.fields.push({ k, v });
      continue;
    }
    if (cur && cur.type === 'list') addItem(cur, line); else loose().text += line + '\n';
  }
  d.notes.forEach(n => { n.text = n.text.trim(); delete n.type; }); d.lists.forEach(l => delete l.type);
  return d;
}
function serializeSheet(d) {
  const o = [];
  d.fields.forEach(f => o.push(`${f.k}: ${f.v}`)); d.bars.forEach(b => o.push(`${b.k}: ${b.cur}/${b.max}`)); d.stats.forEach(s => o.push(`${s.k}: ${s.n}`));
  if (d.skills.length) {
    o.push('', 'Perícias:');
    const groups = ['', ...new Set(d.skills.map(s => s.g || '').filter(Boolean))];
    groups.forEach(g => {
      const rows = d.skills.filter(s => (s.g || '') === g); if (!rows.length) return;
      if (g) o.push(`[${g}]`);
      rows.forEach(s => o.push(`- ${s.t}${s.val === null ? '' : ' ' + (s.sg && s.val >= 0 ? '+' : '') + s.val}`));
    });
  }
  d.lists.forEach(l => { o.push('', l.title + ':'); l.items.forEach(i => o.push('- ' + (i.box ? (i.done ? '[x] ' : '[ ] ') : '') + i.t)); });
  d.notes.forEach(n => o.push('', n.title + ':', n.text));
  return o.join('\n');
}
// fichas salvas antes desta versão: perícias saem das listas e ganham config de dados
function migrate(s) {
  const d = s.data;
  if (!d.skills) {
    d.skills = [];
    d.lists = d.lists.filter(l => {
      if (!SKILLKEY.test(l.title)) return true;
      l.items.forEach(i => d.skills.push({ g: '', t: i.t.replace(/\s*\(?[+-]\d+\)?\s*$/, '').trim() || i.t, val: i.mod, sg: i.mod !== null }));
      return false;
    });
  }
  if (!s.dice) s.dice = { ...DEFAULT_DICE };
}

const SH = {
  id: null, editing: null, diceOpen: false, skillFilter: '',
  list() { return S.camp ? S.camp.sheets : []; },
  cur() { return SH.list().find(s => s.id === SH.id) || null; },
  charName(s) { const f = s.data.fields.find(f => /^(nome|name|personagem)$/i.test(f.k)); return f ? f.v : s.name; },
  enter() { SH.list().forEach(migrate); SH.id = SH.list()[0]?.id || null; SH.hideText(); SH.renderSel(); SH.render(); },
  renderSel() {
    const sel = $('#sheetSel'); sel.replaceChildren();
    SH.list().forEach(s => sel.append(h('option', { value: s.id, selected: s.id === SH.id }, SH.charName(s))));
    sel.hidden = !SH.list().length;
  },
  showText(txt, editing) { SH.editing = editing; $('#sheetArea').value = txt; $('#sheetText').hidden = false; $('#sheetArea').focus(); },
  hideText() { $('#sheetText').hidden = true; SH.editing = null; },
  roll(label, val, attr) {
    const s = SH.cur(), r = sheetRoll(s.dice, val, attr);
    if (r.err) return toast(r.err);
    const txt = `${SH.charName(s)} — ${label}: ${r.txt}`;
    const o = $('.rollout'); if (o) o.textContent = txt; Net.say(txt, true);
  },

  render() {
    const v = $('#sheetView'); v.replaceChildren(); const s = SH.cur();
    if (!s) { v.append(h('div', { class: 'card' }, h('p', {}, 'Nenhuma ficha ainda. Clique em "Nova ficha" e cole o texto da sua ficha.'))); return; }
    const d = s.data, root = h('div', { class: 'sheet' }, h('h2', {}, SH.charName(s)), h('div', { class: 'rollout' }, 'Clique em um atributo ou perícia para rolar.'));
    v.append(root);
    root.append(SH.diceCard(s));

    if (d.bars.length) { const c = h('div', { class: 'card' }, h('h3', {}, 'Recursos')); d.bars.forEach(b => c.append(SH.barEl(b))); root.append(c); }
    if (d.stats.length) {
      const g = h('div', { class: 'stats' });
      d.stats.forEach(st => {
        const isAttr = ATTR.test(st.k), inp = h('input', { type: 'number', value: st.n });
        const btn = isAttr ? h('button', { onclick: () => SH.roll(st.k, st.n, true) }, btnLabel(s.dice, st.n, true)) : null;
        inp.oninput = () => { st.n = +inp.value || 0; if (btn) btn.textContent = btnLabel(s.dice, st.n, true); save(); };
        g.append(h('div', { class: 'stat' }, h('span', {}, st.k), inp, btn));
      });
      root.append(h('div', { class: 'card' }, h('h3', {}, 'Atributos'), g));
    }
    if (d.fields.length) {
      const c = h('div', { class: 'card' }, h('h3', {}, 'Informações'));
      d.fields.forEach(f => c.append(h('div', { class: 'kv' }, h('span', {}, f.k), h('input', { value: f.v, oninput: e => { f.v = e.target.value; save(); } }))));
      root.append(c);
    }
    root.append(SH.skillsCard(s));
    d.lists.forEach(l => {
      const c = h('div', { class: 'card' }, h('h3', {}, l.title)), box = h('div', {}); c.append(box);
      const draw = () => {
        box.replaceChildren();
        l.items.forEach((it, i) => {
          const row = h('div', { class: 'li' + (it.done ? ' done' : '') });
          if (it.box) row.append(h('input', { type: 'checkbox', checked: it.done, onchange: e => { it.done = e.target.checked; row.classList.toggle('done', it.done); save(); } }));
          row.append(h('span', { class: 't' }, it.t));
          if (it.mod !== null) row.append(h('button', { onclick: () => SH.roll(it.t, it.mod, false) }, btnLabel(s.dice, it.mod, false)));
          row.append(h('button', { title: 'Remover', onclick: () => { l.items.splice(i, 1); save(); draw(); } }, '×'));
          box.append(row);
        });
      };
      draw();
      const add = h('input', { placeholder: 'Adicionar item...', maxlength: 120 });
      const go = () => { const t = add.value.trim(); if (!t) return; addItem(l, '[ ] ' + t); l.items[l.items.length - 1].box = false; save(); add.value = ''; draw(); };
      add.onkeydown = e => { if (e.key === 'Enter') go(); };
      c.append(h('div', { class: 'row' }, add, h('button', { onclick: go }, 'Adicionar'))); root.append(c);
    });
    d.notes.forEach(n => root.append(h('div', { class: 'card' }, h('h3', {}, n.title),
      h('textarea', { rows: 6, value: n.text, oninput: e => { n.text = e.target.value; save(); } }))));
  },

  diceCard(s) {
    const c = s.dice, set = p => { Object.assign(c, p); save(); SH.render(); };
    const num = (key, min, max) => h('input', { type: 'number', min, max, value: c[key], onchange: e => set({ [key]: clamp(Math.round(+e.target.value) || min, min, max) }) });
    const chips = [4, 6, 8, 10, 12, 20, 100].map(f => h('button', { class: c.faces === f ? 'on' : '', onclick: () => set({ faces: f }) }, 'd' + f));
    const modeSel = h('select', { onchange: e => set({ mode: e.target.value }) }, Object.entries(MODES).map(([k, t]) => h('option', { value: k, selected: k === c.mode }, t)));
    const bonusSel = h('select', { onchange: e => set({ bonus: e.target.value }) }, [['dnd', 'Modificador (valor − 10) ÷ 2'], ['direct', 'Valor do atributo direto'], ['none', 'Nenhum']].map(([k, t]) => h('option', { value: k, selected: k === c.bonus }, t)));
    const fromVal = h('input', { type: 'checkbox', checked: c.countFrom === 'value', onchange: e => set({ countFrom: e.target.checked ? 'value' : 'fixed' }) });
    return h('details', { class: 'card dicecfg', open: SH.diceOpen, ontoggle: e => { SH.diceOpen = e.target.open; } },
      h('summary', {}, 'Sistema de dados: ', h('b', {}, `${c.countFrom === 'value' ? 'N' : c.count}d${c.faces}`), ' · ', MODES[c.mode]),
      h('div', { class: 'chips' }, chips),
      h('div', { class: 'dgrid' },
        h('label', {}, 'Faces do dado', num('faces', 2, 1000)),
        h('label', {}, 'Dados por teste', num('count', 1, 30)),
        h('label', { class: 'wide' }, 'Regra do teste', modeSel),
        c.mode === 'pool' ? h('label', {}, 'Sucesso quando o dado for ≥', num('target', 1, 1000)) : null,
        c.mode !== 'pool' && c.mode !== 'under' ? h('label', { class: 'wide' }, 'Bônus de atributo', bonusSel) : null,
        h('label', { class: 'check wide' }, fromVal, 'Quantidade de dados vem do valor do atributo/perícia')),
      h('p', { class: 'muted' }, MODE_HINT[c.mode]));
  },

  skillsCard(s) {
    const d = s.data, card = h('div', { class: 'card skills' }, h('h3', {}, 'Perícias')), box = h('div', {});
    const filter = h('input', { placeholder: 'Filtrar perícias...', value: SH.skillFilter, oninput: e => { SH.skillFilter = e.target.value; draw(); } });
    const draw = () => {
      box.replaceChildren(); const q = SH.skillFilter.trim().toLowerCase();
      const groups = ['', ...new Set(d.skills.map(k => k.g || '').filter(Boolean))]; let shown = 0;
      groups.forEach(g => {
        const rows = d.skills.filter(k => (k.g || '') === g && (!q || k.t.toLowerCase().includes(q))); if (!rows.length) return;
        if (g) box.append(h('div', { class: 'grp' }, g));
        rows.forEach(k => {
          shown++;
          const btn = h('button', { class: 'rollbtn', onclick: () => SH.roll(k.t, k.val, false) }, btnLabel(s.dice, k.val, false));
          const val = h('input', { type: 'number', class: 'sv', value: k.val === null ? '' : k.val, placeholder: '—', oninput: e => { k.val = e.target.value === '' ? null : +e.target.value; btn.textContent = btnLabel(s.dice, k.val, false); save(); } });
          box.append(h('div', { class: 'li' }, h('span', { class: 't' }, k.t), val, btn, h('button', { title: 'Remover', onclick: () => { d.skills.splice(d.skills.indexOf(k), 1); save(); draw(); } }, '×')));
        });
      });
      if (!shown) box.append(h('p', { class: 'muted' }, d.skills.length ? 'Nenhuma perícia com esse nome.' : 'Sem perícias. Adicione abaixo ou use uma seção "Perícias:" no texto da ficha.'));
      const dl = $('#grpList'); if (dl) dl.replaceChildren(...groups.filter(Boolean).map(g => h('option', { value: g })));
    };
    const nm = h('input', { placeholder: 'Nova perícia', maxlength: 40 }), vl = h('input', { type: 'number', class: 'sv', placeholder: 'valor' }), gp = h('input', { placeholder: 'Grupo (opcional)', list: 'grpList', maxlength: 24 });
    const go = () => {
      const t = nm.value.trim(); if (!t) return;
      const val = vl.value === '' ? null : +vl.value;
      d.skills.push({ g: gp.value.trim(), t, val, sg: val !== null && s.dice.mode !== 'under' });
      nm.value = ''; vl.value = ''; save(); draw(); nm.focus();
    };
    nm.onkeydown = e => { if (e.key === 'Enter') go(); };
    card.append(filter, box, h('datalist', { id: 'grpList' }), h('div', { class: 'row addskill' }, nm, vl, gp, h('button', { onclick: go }, 'Adicionar')));
    draw(); return card;
  },

  barEl(b) {
    const fill = h('div', { class: 'fill' }), c = h('input', { type: 'number', value: b.cur }), m = h('input', { type: 'number', value: b.max });
    const wrap = h('div', { class: 'bar' + (/mana|pm|magia|energia|foco/i.test(b.k) ? ' mana' : '') });
    const upd = () => { const p = clamp(b.cur / Math.max(1, b.max), 0, 1); fill.style.width = p * 100 + '%'; wrap.classList.toggle('low', p < .3); c.value = b.cur; m.value = b.max; save(); };
    const step = n => h('button', { onclick: () => { b.cur = clamp(b.cur + n, 0, b.max); upd(); } }, (n > 0 ? '+' : '') + n);
    c.onchange = () => { b.cur = clamp(+c.value || 0, 0, b.max); upd(); };
    m.onchange = () => { b.max = Math.max(1, +m.value || 1); b.cur = Math.min(b.cur, b.max); upd(); };
    wrap.append(h('div', { class: 'top' }, h('b', {}, b.k), h('div', { class: 'nums' }, step(-5), step(-1), c, '/', m, step(1), step(5))), h('div', { class: 'track' }, fill));
    upd(); return wrap;
  },
  init() {
    $('#sheetSel').onchange = e => { SH.id = e.target.value; SH.render(); };
    $('#btnNewSheet').onclick = () => SH.showText('', null);
    $('#btnEditText').onclick = () => { const s = SH.cur(); if (s) SH.showText(serializeSheet(s.data), s.id); else SH.showText('', null); };
    $('#btnExample').onclick = () => { $('#sheetArea').value = EXAMPLE; };
    $('#btnCancelText').onclick = SH.hideText;
    $('#btnParse').onclick = () => {
      const txt = $('#sheetArea').value; if (!txt.trim()) return toast('Cole o texto da ficha primeiro.');
      const data = parseSheet(txt);
      if (SH.editing) { const s = SH.list().find(x => x.id === SH.editing); if (s) s.data = data; }
      else { const s = { id: uid(), name: 'Ficha ' + (SH.list().length + 1), data, dice: { ...DEFAULT_DICE } }; S.camp.sheets.push(s); SH.id = s.id; }
      save(); SH.hideText(); SH.renderSel(); SH.render();
    };
    $('#btnDelSheet').onclick = e => {
      const b = e.currentTarget, s = SH.cur(); if (!s) return;
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Confirmar?'; setTimeout(() => { b.dataset.sure = ''; b.textContent = 'Excluir'; }, 3000); return; }
      b.dataset.sure = ''; b.textContent = 'Excluir'; S.camp.sheets = S.camp.sheets.filter(x => x.id !== s.id);
      SH.id = S.camp.sheets[0]?.id || null; save(); SH.renderSel(); SH.render();
    };
  }
};

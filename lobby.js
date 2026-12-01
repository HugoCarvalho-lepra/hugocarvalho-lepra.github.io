'use strict';
/* ===== LOBBY: sala (PeerJS), voz, chat e dados ===== */
function rollDice(expr) {
  const m = String(expr).replace(/\s/g, '').match(/^(\d*)d(\d+)([+-]\d+)?$/i); if (!m) return null;
  const n = clamp(+m[1] || 1, 1, 50), d = clamp(+m[2], 2, 1000), k = +(m[3] || 0), rs = [];
  for (let i = 0; i < n; i++) rs.push(1 + Math.floor(Math.random() * d));
  const tot = rs.reduce((a, b) => a + b, 0) + k;
  return { tot, txt: `${n}d${d}${k ? (k > 0 ? '+' : '') + k : ''}: [${rs.join(', ')}]${k ? ' ' + (k > 0 ? '+' : '') + k : ''} = ${tot}` };
}

const Net = {
  peer: null, conns: new Map(), hostConn: null, roster: [], calls: new Map(), stream: null, muted: false, _bp: false, _join: null,

  chip() { const c = $('#netChip'); const on = S.role !== 'solo' && Net.peer; c.textContent = !on ? 'offline' : S.role === 'host' ? 'sala aberta · ' + Net.conns.size + ' jogador(es)' : 'conectado'; c.classList.toggle('live', !!on); },
  toAll(msg, except) { Net.conns.forEach(e => { if (e.auth && e.c !== except && e.c.open) e.c.send(msg); }); },
  sendHost(msg) { if (Net.hostConn && Net.hostConn.open) Net.hostConn.send(msg); },
  bcastState() {
    if (S.role !== 'host' || Net._bp) return; Net._bp = true;
    setTimeout(() => { Net._bp = false; Net.toAll({ t: 'state', state: stateObj() }); }, 60);
  },
  _rt: 0,
  sendRuler(r) {
    if (S.role === 'solo') return;
    const m = { t: 'ruler', r: { ...r } };
    if (S.role === 'host') Net.toAll(m); else Net.sendHost(m);
  },
  close() {
    Net.leaveVoice(); clearTimeout(Net._join && Net._join.to);
    Net.conns.forEach(e => { try { e.c.close(); } catch { } }); Net.conns.clear();
    if (Net.peer) { try { Net.peer.destroy(); } catch { } } Net.peer = null; Net.hostConn = null; Net.roster = []; Net._join = null;
    if (S.role === 'host') S.role = 'solo'; Net.chip();
    if (S.camp) Net.renderLobby();
  },

  /* ----- anfitrião ----- */
  openRoom() {
    if (Net.peer) return;
    if (!window.Peer) return toast('A biblioteca de conexão não carregou. Verifique a internet.');
    const p = Net.peer = new Peer('mesa-rpg-' + S.camp.room);
    p.on('open', () => { S.role = 'host'; Net.roster = [{ id: p.id, name: S.me + ' (mestre)' }]; Net.chip(); Net.renderLobby(); Net.postChat('', 'Sala aberta.', false, true); });
    p.on('error', e => { toast(e.type === 'unavailable-id' ? 'Esta sala já está aberta em outra aba ou aparelho.' : 'Erro de conexão: ' + e.type); if (e.type === 'unavailable-id') { Net.peer = null; Net.renderLobby(); } });
    p.on('connection', c => { c.on('data', d => Net.hostData(c, d)); c.on('close', () => Net.drop(c)); c.on('error', () => Net.drop(c)); });
    p.on('call', Net.onCall);
  },
  hostRoster() { return [{ id: Net.peer.id, name: S.me + ' (mestre)' }, ...[...Net.conns.values()].filter(e => e.auth).map(e => ({ id: e.c.peer, name: e.name }))]; },
  drop(c) {
    const e = Net.conns.get(c.peer); if (!e) return; Net.conns.delete(c.peer);
    const k = Net.calls.get(c.peer); if (k) { k.close(); Net.calls.delete(c.peer); } Net.detach(c.peer);
    if (e.auth) { Net.roster = Net.hostRoster(); Net.toAll({ t: 'roster', roster: Net.roster }); Net.postChat('', e.name + ' saiu.', false, true); }
    Net.chip(); Net.renderLobby();
  },
  hostData(c, d) {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'hello') {
      if (String(d.key || '').toUpperCase() !== S.camp.key) { c.send({ t: 'deny' }); setTimeout(() => c.close(), 400); return; }
      const name = String(d.name || 'Jogador').slice(0, 24);
      Net.conns.set(c.peer, { c, name, auth: true });
      Net.roster = Net.hostRoster();
      c.send({ t: 'welcome', state: stateObj(), roster: Net.roster, chat: S.chat.slice(-60) });
      Net.toAll({ t: 'roster', roster: Net.roster }, c);
      Net.postChat('', name + ' entrou na mesa.', false, true); Net.chip(); Net.renderLobby(); return;
    }
    const e = Net.conns.get(c.peer); if (!e || !e.auth) return;
    try {
      if (d.t === 'act' && GUEST_OPS.includes(d.op)) {
        if (d.op === 'addToken') { const k = d.p.tok; d.p.tok = { id: String(k.id), map: S.camp.map, x: +k.x || 0, y: +k.y || 0, size: clamp(+k.size || 1, 1, 4), color: String(k.color).slice(0, 9), img: k.img ? String(k.img) : null, name: String(k.name || '').slice(0, 24), hp: 0, hpMax: 0, owner: e.name }; }
        applyAct(d.op, d.p); save(); Net.bcastState(); T.redraw(); T.renderLists();
      } else if (d.t === 'imgup' && typeof d.data === 'string' && d.data.length < 700000 && /^tk-\w+$/.test(d.id)) {
        idb.put(d.id, d.data).then(() => { setImg(d.id, d.data); Net.bcastState(); });
      } else if (d.t === 'img?') idb.get(String(d.id)).then(data => data && c.send({ t: 'img', id: d.id, data }));
      else if (d.t === 'chat') Net.postChat(e.name, String(d.text || '').slice(0, 300), !!d.roll);
      else if (d.t === 'ruler') { Net.toAll({ t: 'ruler', r: d.r }, c); T.setRemote(d.r); }
    } catch (err) { console.warn(err); }
  },
  kick(id) { const e = Net.conns.get(id); if (e) { e.c.send({ t: 'kick' }); setTimeout(() => e.c.close(), 300); } },

  /* ----- jogador ----- */
  join(code, key, name) {
    code = code.trim().toUpperCase(); key = key.trim().toUpperCase(); name = name.trim();
    if (!code || !key || !name) return toast('Preencha código, chave e nome.');
    if (!window.Peer) return toast('A biblioteca de conexão não carregou. Verifique a internet.');
    localStorage.setItem('mesa.me', name);
    const j = Net._join = { name, to: 0 }, p = Net.peer = new Peer();
    const fail = m => { toast(m); clearTimeout(j.to); if (S.role !== 'guest') Net.close(); };
    j.to = setTimeout(() => fail('Não consegui conectar. Confira o código e se o mestre abriu a sala.'), 15000);
    p.on('error', e => fail(e.type === 'peer-unavailable' ? 'Sala não encontrada. Confira o código e se o mestre abriu a sala.' : 'Erro de conexão: ' + e.type));
    p.on('call', Net.onCall);
    p.on('open', () => {
      const c = Net.hostConn = p.connect('mesa-rpg-' + code, { reliable: true });
      c.on('open', () => c.send({ t: 'hello', key, name }));
      c.on('data', d => Net.guestData(d, fail));
      c.on('close', () => { if (S.role === 'guest') { toast('A conexão com a mesa foi encerrada.'); leaveApp(); } });
    });
  },
  guestData(d, fail) {
    if (!d || typeof d !== 'object') return;
    switch (d.t) {
      case 'deny': fail('Chave de acesso incorreta.'); break;
      case 'kick': toast('Você foi removido da mesa.'); leaveApp(); break;
      case 'welcome': {
        clearTimeout(Net._join.to); S.role = 'guest'; S.me = Net._join.name;
        let sheets = []; try { sheets = JSON.parse(localStorage.getItem('mesa.guestSheets') || '[]'); } catch { }
        S.camp = { id: 'guest', ...d.state, sheets }; S.chat = d.chat || []; Net.roster = d.roster || [];
        enterApp(); Net.chip(); if (d.state.music && d.state.music.playing) toast('Abra a aba Música no painel para liberar o áudio.'); break;
      }
      case 'state': applyState(d.state); break;
      case 'img': if (typeof d.data === 'string') setImg(d.id, d.data); break;
      case 'roster': Net.roster = d.roster; Net.renderLobby(); break;
      case 'chat': Net.addChat(d.m); break;
      case 'ruler': T.setRemote(d.r); break;
    }
  },

  /* ----- chat ----- */
  postChat(from, text, roll, sys) {
    const m = { from, text, roll: !!roll, sys: !!sys };
    if (S.role === 'host') Net.toAll({ t: 'chat', m });
    Net.addChat(m);
  },
  addChat(m) {
    S.chat.push(m); if (S.chat.length > 200) S.chat.shift();
    const log = $('#chatLog'); if (!log) return;
    log.append(h('div', { class: 'msg' + (m.sys ? ' sys' : '') + (m.roll ? ' roll' : '') }, m.sys ? m.text : [h('b', {}, m.from + ': '), m.text]));
    log.scrollTop = log.scrollHeight;
  },
  say(text, roll) { if (S.role === 'guest') Net.sendHost({ t: 'chat', text, roll }); else Net.postChat(S.me, text, roll); },
  sendLine() {
    const i = $('#chatInput'), v = i.value.trim(); if (!v) return; i.value = '';
    const r = rollDice(v); r ? Net.say(r.txt, true) : Net.say(v, false);
  },

  /* ----- voz ----- */
  async joinVoice() {
    if (!Net.peer) return toast('Abra a sala (ou entre em uma) antes de entrar na chamada.');
    try { Net.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { return toast('Sem permissão para usar o microfone.'); }
    $('#btnVoice').textContent = 'Sair da chamada'; $('#btnMute').disabled = false;
    Net.roster.forEach(r => { if (r.id !== Net.peer.id) Net.callPeer(r.id); });
  },
  leaveVoice() {
    if (Net.stream) Net.stream.getTracks().forEach(t => t.stop()); Net.stream = null; Net.muted = false;
    Net.calls.forEach(c => c.close()); Net.calls.clear(); $$('#audioBox audio').forEach(a => a.remove());
    const b = $('#btnVoice'); if (b) { b.textContent = 'Entrar na chamada'; $('#btnMute').disabled = true; $('#btnMute').textContent = 'Silenciar mic'; }
  },
  callPeer(id) {
    const old = Net.calls.get(id); if (old) old.close();
    const call = Net.peer.call(id, Net.stream); Net.hook(call);
  },
  onCall(call) { call.answer(Net.stream || undefined); Net.hook(call); },
  hook(call) {
    Net.calls.set(call.peer, call);
    call.on('stream', s => Net.attach(call.peer, s)); call.on('close', () => Net.detach(call.peer)); call.on('error', () => Net.detach(call.peer));
  },
  attach(id, s) {
    let a = $('#audioBox audio[data-p="' + CSS.escape(id) + '"]');
    if (!a) { a = h('audio', { 'data-p': id, autoplay: true, playsinline: true }); $('#audioBox').append(a); }
    a.srcObject = s; a.play().catch(() => { });
    Net.renderLobby();
  },
  detach(id) { const a = $('#audioBox audio[data-p="' + CSS.escape(id) + '"]'); if (a) a.remove(); Net.renderLobby(); },
  toggleMute() {
    Net.muted = !Net.muted; if (Net.stream) Net.stream.getAudioTracks().forEach(t => t.enabled = !Net.muted);
    $('#btnMute').textContent = Net.muted ? 'Ativar mic' : 'Silenciar mic';
  },

  /* ----- interface ----- */
  renderLobby() {
    if (!S.camp) return;
    const hb = $('#hostBox'); hb.replaceChildren();
    if (S.role === 'guest') hb.append(h('p', {}, 'Você está conectado como ', h('b', {}, S.me), '.'), h('button', { onclick: leaveApp }, 'Sair da mesa'));
    else if (!Net.peer || S.role !== 'host') {
      hb.append(h('p', { class: 'muted' }, 'Abra a sala para os jogadores entrarem com o código e a chave de acesso. Mantenha esta aba aberta durante a sessão.'),
        h('label', {}, 'Seu nome', h('input', { id: 'meName', value: S.me, maxlength: 24 })),
        h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => { S.me = $('#meName').value.trim() || 'Mestre'; localStorage.setItem('mesa.me', S.me); Net.openRoom(); } }, 'Abrir sala')));
    } else {
      const invite = () => `Entre na minha mesa:\n${location.href.split('#')[0]}\nCódigo: ${S.camp.room}\nChave: ${S.camp.key}`;
      hb.append(
        h('div', { class: 'grid3' }, h('div', {}, h('span', { class: 'muted' }, 'Código da sala'), h('div', { style: 'font:700 1.5rem ui-monospace,monospace' }, S.camp.room)),
          h('div', {}, h('span', { class: 'muted' }, 'Chave de acesso'), h('div', { style: 'font:700 1.5rem ui-monospace,monospace' }, S.camp.key))),
        h('div', { class: 'row' },
          h('button', { class: 'primary', onclick: () => navigator.clipboard.writeText(invite()).then(() => toast('Convite copiado.'), () => toast('Não consegui copiar.')) }, 'Copiar convite'),
          h('button', { onclick: () => { S.camp.key = rkey(8); save(); Net.renderLobby(); toast('Nova chave gerada. Quem já está na mesa continua conectado.'); } }, 'Gerar nova chave'),
          h('button', { onclick: Net.close }, 'Fechar sala')));
    }
    const pl = $('#peerList'); pl.replaceChildren();
    (Net.roster.length ? Net.roster : [{ id: 'me', name: S.me }]).forEach(r => pl.append(h('div', { class: 'item' },
      h('span', { class: 'grow' }, r.name), $('#audioBox audio[data-p="' + CSS.escape(r.id) + '"]') ? h('span', { class: 'chip live' }, 'voz') : null,
      S.role === 'host' && Net.peer && r.id !== Net.peer.id ? h('button', { onclick: () => Net.kick(r.id) }, 'Expulsar') : null)));
    const log = $('#chatLog'); log.replaceChildren();
    const old = S.chat; S.chat = []; old.forEach(m => Net.addChat(m));
    Net.chip();
  },
  init() {
    $('#btnSend').onclick = Net.sendLine;
    $('#chatInput').onkeydown = e => { if (e.key === 'Enter') Net.sendLine(); };
    $$('.dice [data-d]').forEach(b => b.onclick = () => { const r = rollDice(b.dataset.d); Net.say(r.txt, true); });
    $('#btnVoice').onclick = () => Net.stream ? Net.leaveVoice() : Net.joinVoice();
    $('#btnMute').onclick = Net.toggleMute;
  }
};

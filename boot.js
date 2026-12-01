'use strict';
/* ===== inicialização ===== */
$('#btnNewCamp').onclick = () => {
  const n = $('#newCampName').value.trim(); if (!n) return toast('Dê um nome à campanha.');
  const c = Store.create(n); $('#newCampName').value = ''; openCamp(c.id);
};
$('#newCampName').onkeydown = e => { if (e.key === 'Enter') $('#btnNewCamp').click(); };
$('#impFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importCamp(f); };
$('#btnJoin').onclick = () => Net.join($('#joinCode').value, $('#joinKey').value, $('#joinName').value);
$('#btnHome').onclick = leaveApp;
$$('.tab').forEach(b => b.onclick = () => goTab(b.dataset.tab));
$('#joinName').value = localStorage.getItem('mesa.me') || '';

T.init(); Mu.init(); Net.init(); SH.init(); renderHome();

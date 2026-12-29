/* Pencarian cepat (Ctrl+K atau /) dan panel notifikasi. Membaca data yang sudah dimuat; tidak mengubah data. */
(function (root) {
  'use strict';
  const U = root.AsystUI, A = root.AsystAnalysis;
  const { esc, state } = U;
  let box = null, items = [], cur = 0, prevFocus = null;

  function source(q) {
    const m = state.model, t = q.trim().toLowerCase();
    const has = s => !t || String(s).toLowerCase().includes(t);
    const pages = root.AsystApp.nav().filter(n => n.id !== 'project' && has(n.label)).map(n => ({ grp: 'Halaman', ic: n.icon, main: n.label, sub: '', go: () => { location.hash = '#/' + n.id; } }));
    const projs = m.projects.filter(p => has(p.pmo + ' ' + p.shortName + ' ' + (p.title || ''))).slice(0, t ? 12 : 5).map(p => {
      const s = m.snap(p.id, state.period);
      return { grp: 'Proyek', ic: 'detail', main: p.shortName, sub: p.pmo + (s ? ' · ' + s.lifecycle + ' · ' + A.fmtPct(s.done || 0) : ' · tidak tercantum di periode ini'), go: () => { location.hash = '#/project/' + encodeURIComponent(p.id); } };
    });
    const pms = t ? U.pmNames().filter(has).map(n => ({ grp: 'Project Manager', ic: 'user', main: n, sub: 'Tampilkan proyek PM ini', go: () => {
      state.filters.pm = n; state.linesSelected = null; state.listPage = 1;
      if (location.hash === '#/projects') root.AsystApp.refresh(); else location.hash = '#/projects';
    } })) : [];
    return pages.concat(projs, pms);
  }
  function draw() {
    const list = U.$('#cmd-list', box);
    let g = '';
    list.innerHTML = items.length ? items.map((it, i) => {
      const head = it.grp !== g ? '<div class="cmd-grp" role="presentation">' + esc(it.grp) + '</div>' : ''; g = it.grp;
      return head + '<div class="cmd-it' + (i === cur ? ' on' : '') + '" role="option" id="cmd-' + i + '" aria-selected="' + (i === cur) + '" data-i="' + i + '">' + U.icon(it.ic) + '<span class="cmd-m">' + esc(it.main) + '</span><span class="cmd-s">' + esc(it.sub) + '</span></div>';
    }).join('') : '<div class="empty">Tidak ada hasil. Coba nomor PMO atau nama proyek.</div>';
    U.$('#cmd-q', box).setAttribute('aria-activedescendant', items.length ? 'cmd-' + cur : '');
    const on = U.$('.cmd-it.on', list); if (on) on.scrollIntoView({ block: 'nearest' });
  }
  function close() { if (!box) return; box.remove(); box = null; if (prevFocus && prevFocus.isConnected) prevFocus.focus(); }
  function pick(i) { const it = items[i]; if (!it) return; close(); it.go(); }
  function open() {
    if (box || !state.model) return;
    prevFocus = document.activeElement; cur = 0; items = source('');
    box = document.createElement('div');
    box.className = 'modal-backdrop cmd-back';
    box._close = close;
    box.innerHTML = '<div class="cmd" role="dialog" aria-modal="true" aria-label="Pencarian cepat"><div class="cmd-top">' + U.icon('search') +
      '<input id="cmd-q" type="text" role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-label="Cari halaman, proyek, atau PM" placeholder="Cari halaman, proyek, atau PM" autocomplete="off"><kbd>Esc</kbd></div><div id="cmd-list" class="cmd-list" role="listbox"></div></div>';
    document.body.appendChild(box);
    draw();
    const q = U.$('#cmd-q', box);
    q.addEventListener('input', () => { items = source(q.value); cur = 0; draw(); });
    box.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (items.length) { cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; draw(); } }
      else if (e.key === 'Enter') { e.preventDefault(); pick(cur); }
      else if (e.key === 'Tab') e.preventDefault();
    });
    box.addEventListener('click', e => { if (e.target === box) return close(); const it = e.target.closest('.cmd-it'); if (it) pick(+it.dataset.i); });
    q.focus();
  }

  /* ---------- Notifikasi: proyek yang perlu ditinjau (perhitungan sama dengan halaman Overview) ---------- */
  function attention() { return A.attention(state.model, U.filteredIds(), state.period, U.ref(), { stagnantN: state.stagnantN, uatDays: state.uatDays }); }
  function bell(btn, pop) {
    const list = attention();
    btn.innerHTML = U.icon('bell') + (list.length ? '<span class="bell-n">' + list.length + '</span>' : '');
    btn.setAttribute('aria-label', list.length + ' proyek perlu ditinjau');
    pop.innerHTML = '<div class="pop-h"><strong>Perlu ditinjau</strong><span>' + list.length + ' proyek</span></div>' +
      (list.length ? '<div class="pop-l">' + list.slice(0, 6).map(it => { const p = state.model.projectById.get(it.projectId); return '<a href="#/project/' + encodeURIComponent(it.projectId) + '"><b>' + esc(p.pmo) + '</b> ' + esc(p.shortName) + '<small>' + esc(it.reasons[0].reason) + '</small></a>'; }).join('') + '</div><button class="btn small" type="button" id="pop-all">Lihat semua di Overview</button>' : '<div class="empty">Tidak ada indikator untuk filter ini.</div>');
  }
  root.AsystCommand = Object.freeze({ open, close, bell });
})(window);

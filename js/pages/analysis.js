/* Halaman Analisis Proyek — lima analisis berbasis data historis.
 * Setiap bagian memakai pola yang sama: ringkasan angka → grafik → tabel rincian. */
(function (root) {
  'use strict';
  const U = root.AsystUI, A = root.AsystAnalysis, D = root.AsystDates, CH = root.AsystCharts, M = root.AsystModel;
  const { esc, state } = U;
  let a1Sort = { key: 'delta', dir: -1 };
  let a6Tab = 'up';

  const SECTIONS = [
    ['a1', 'Perubahan progres', 'Analisis perubahan progres'], ['a2', 'Kestabilan progres', 'Analisis kestabilan progres'], ['a3', 'Perubahan status', 'Analisis perubahan status'],
    ['a6', 'Jadwal UAT', 'Analisis jadwal UAT'], ['a7', 'Ringkasan temuan', 'Ringkasan temuan'],
  ];

  function render(el) {
    const m = state.model, ref = U.ref();
    const scope = U.scopeIds().filter(id => !A.releasedBefore(m, id));
    const from = state.trendFrom, to = state.trendTo;
    const perOpts = sel => m.periods.map(p => '<option value="' + p.id + '"' + (p.id === sel ? ' selected' : '') + '>' + esc(p.label) + '</option>').join('');
    const dper = m.meta.detailPeriod || state.period;

    el.innerHTML = U.datasetBanner() +
      '<section class="panel an-params"><div class="an-params-row">' +
      '<div class="an-scope"><div class="an-scope-l">Cakupan analisis</div><div class="an-scope-v">' + scope.length + ' proyek</div><div class="an-scope-s">' + esc(U.filterSummary()) + '</div></div>' +
      '<label class="field"><span>Periode awal</span><select id="af">' + perOpts(from) + '</select></label>' +
      '<label class="field"><span>Periode akhir</span><select id="at">' + perOpts(to) + '</select></label>' +
      '<label class="field"><span>Dianggap stagnan bila sama ≥</span><select id="an">' + Array.from({ length: m.periods.length - 1 }, (_, i) => i + 2).map(n => '<option value="' + n + '"' + (n === state.stagnantN ? ' selected' : '') + '>' + n + ' periode</option>').join('') + '</select></label>' +
      '</div><nav class="an-nav" aria-label="Bagian analisis">' + SECTIONS.map(([id, t], i) => '<a href="#' + id + '" data-jump="' + id + '"><span>' + (i + 1) + '</span>' + esc(t) + '</a>').join('') + '</nav></section>' +

      SECTIONS.map(([id, , title], i) => sec(id, i + 1, title)).join('');

    U.$('#af', el).addEventListener('change', e => { state.trendFrom = e.target.value; render(el); });
    U.$('#at', el).addEventListener('change', e => { state.trendTo = e.target.value; render(el); });
    U.$('#an', el).addEventListener('change', e => { state.stagnantN = +e.target.value; render(el); });
    U.$$('[data-jump]', el).forEach(a => a.addEventListener('click', e => { e.preventDefault(); const t = document.getElementById(a.dataset.jump); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }));

    a1(el, m, scope, from, to);
    a2(el, m, scope, to);
    a3(el, m, scope, from, to);
    a6(el, m, scope, ref, from, to, dper);
    a7(el, m, scope, from, to, ref);
  }

  function sec(id, n, title) {
    return '<section class="panel an-sec" id="' + id + '"><div class="an-head"><span class="an-num">' + n + '</span><div><h2>' + esc(title) + '</h2></div></div><div class="an-content" id="' + id + '-c"></div></section>';
  }
  const tiles = arr => '<div class="an-stats">' + arr.map(([v, l, tone]) => '<div class="an-stat' + (tone ? ' t-' + tone : '') + '"><div class="v">' + v + '</div><div class="l">' + esc(l) + '</div></div>').join('') + '</div>';
  const block = (title, inner, extra) => '<div class="an-block' + (extra ? ' ' + extra : '') + '">' + (title ? '<h3 class="an-block-t">' + esc(title) + '</h3>' : '') + inner + '</div>';
  const emptyMsg = t => '<div class="an-empty">' + esc(t) + '</div>';
  const pname = (m, id, max) => { const p = m.projectById.get(id); const n = p.shortName; return p.pmo + ' ' + (n.length > (max || 30) ? n.slice(0, (max || 30) - 1) + '…' : n); };
  function chartBox(id, h) { return '<div class="chart-box" style="height:' + h + 'px"><canvas id="' + id + '"></canvas></div>'; }

  /* ---------- 1. Perubahan progres ---------- */
  function a1(el, m, scope, from, to) {
    const all = scope.map(id => A.progressChange(m, id, from, to));
    const valid = all.filter(c => c.delta != null);
    const up = valid.filter(c => c.delta > 0), down = valid.filter(c => c.delta < 0), same = valid.filter(c => c.delta === 0);
    const changed = valid.filter(c => c.delta !== 0).sort((a, b) => b.delta - a.delta);
    const box = U.$('#a1-c', el);
    box.innerHTML = tiles([[up.length, 'proyek naik', 'green'], [down.length, 'proyek turun', 'red'], [same.length, 'proyek tetap', ''], [all.length - valid.length, 'tidak tercantum di salah satu periode', 'muted']]) +
      block('Proyek yang progresnya berubah', changed.length ? chartBox('c-a1', Math.max(160, changed.length * 28 + 50)) : emptyMsg('Tidak ada proyek yang progresnya berubah pada rentang ini.')) +
      '<details class="an-details"><summary>Tabel lengkap semua proyek (' + all.length + ')</summary><div class="table-wrap" id="a1-table"></div></details>';
    if (changed.length) {
      CH.make(U.$('#c-a1', el), {
        type: 'bar',
        data: { labels: changed.map(c => pname(m, c.projectId, 36)), datasets: [{ label: 'Perubahan Done (pp)', data: changed.map(c => c.delta), backgroundColor: changed.map(c => c.delta >= 0 ? CH.C.done : CH.C.red), borderRadius: 10, barThickness: 16 }] },
        options: { indexAxis: 'y', layout: { padding: { right: 56 } },
          scales: { x: { grid: { color: CH.C.grid }, ticks: { callback: v => v + ' pp' }, border: { display: false } }, y: { grid: { display: false }, ticks: { font: { size: 12 } } } },
          plugins: { legend: { display: false }, valueLabels: { mode: 'bar', fmt: v => (v > 0 ? '+' : '') + v + ' pp' },
            tooltip: { callbacks: { label: c => { const x = changed[c.dataIndex]; return [A.fmtPct(x.prev) + ' → ' + A.fmtPct(x.cur), 'Perubahan: ' + A.fmtPP(x.delta)]; } } } },
          onClick: (e, els) => { if (els.length) location.hash = '#/project/' + encodeURIComponent(changed[els[0].index].projectId); } },
      });
    }
    const tb = U.$('#a1-table', el);
    const draw = () => {
      const rr = U.sortRows(all, a1Sort.key, a1Sort.dir, { pmo: c => parseInt(m.projectById.get(c.projectId).pmo.replace(/\D/g, ''), 10), prev: c => c.prev, cur: c => c.cur, delta: c => c.delta });
      tb.innerHTML = '<table class="tbl"><thead><tr>' + U.th('Proyek', 'pmo', a1Sort, 'w-name') + U.th(esc(m.periodLabel(from)), 'prev', a1Sort, 'num') + U.th(esc(m.periodLabel(to)), 'cur', a1Sort, 'num') + U.th('Perubahan', 'delta', a1Sort, 'num') + '<th>Status proyek</th></tr></thead><tbody>' +
        rr.map(c => '<tr><td class="w-name">' + U.projLink(c.projectId) + '</td><td class="num">' + (c.prev == null ? '<span class="muted">—</span>' : A.fmtPct(c.prev)) + '</td><td class="num">' + (c.cur == null ? '<span class="muted">—</span>' : A.fmtPct(c.cur)) + '</td><td class="num">' + U.deltaCell(c.delta) + '</td><td class="nowrap">' +
          (c.prevLifecycle && c.curLifecycle && c.prevLifecycle !== c.curLifecycle ? U.lifecycleBadge(c.prevLifecycle) + ' <span class="muted">→</span> ' : '') + U.lifecycleBadge(c.curLifecycle || c.prevLifecycle) + '</td></tr>').join('') + '</tbody></table>';
      U.bindSort(tb, a1Sort, draw);
    };
    draw();
  }

  /* ---------- 2. Kestabilan progres ---------- */
  function a2(el, m, scope, to) {
    const st = A.stagnation(m, scope, to, state.stagnantN);
    const box = U.$('#a2-c', el);
    if (st.insufficient) { box.innerHTML = emptyMsg('Jumlah periode hingga ' + m.periodLabel(to) + ' kurang dari ' + state.stagnantN + '. Pilih periode akhir yang lebih baru atau kurangi jumlah periode.'); return; }
    const items = st.items;
    const hold = items.filter(i => i.lifecycle === 'Hold').length, risk = items.filter(i => i.risk !== 'none').length;
    const avgRun = items.length ? A.round1(items.reduce((a, i) => a + i.run, 0) / items.length) : 0;
    box.innerHTML = tiles([[items.length, 'proyek dengan progres tetap', 'amber'], [hold, 'di antaranya berstatus Hold', 'yellow'], [risk, 'memiliki risk tercatat', 'red'], [avgRun.toLocaleString('id-ID'), 'rata-rata periode berturut-turut', '']]) +
      (items.length ? block('Lama progres tidak berubah (jumlah periode berturut-turut)', chartBox('c-a2', Math.max(160, Math.min(items.length, 20) * 26 + 50)) + (items.length > 20 ? '<div class="an-note">Grafik menampilkan 20 proyek dengan periode terlama; semua proyek ada di tabel.</div>' : '')) +
        '<details class="an-details" open><summary>Rincian dan konteks dari catatan proyek (' + items.length + ' proyek)</summary><div class="table-wrap"><table class="tbl"><thead><tr><th class="w-name">Proyek</th><th class="num">Done</th><th class="num">Berturut-turut</th><th>Status proyek</th><th>STATUS laporan</th><th>Catatan terakhir</th></tr></thead><tbody>' +
          items.map(i => {
            const ld = m.latestDetailPeriod(i.projectId);
            const ctx = ld ? m.notesOf(i.projectId, ld).filter(n => n.type !== 'next' && !/:\s*-$/.test(n.text)).slice(-1)[0] : null;
            return '<tr><td class="w-name">' + U.projLink(i.projectId) + '</td><td class="num">' + A.fmtPct(i.value) + '</td><td class="num nowrap">' + i.run + ' periode</td><td class="nowrap">' + U.lifecycleBadge(i.lifecycle) + '</td><td class="nowrap">' + U.reportStatusBadge(i.statusReport) + '</td><td><div class="clip">' + (ctx ? esc(ctx.text) : '<span class="muted">Tidak ada catatan</span>') + '</div></td></tr>';
          }).join('') + '</tbody></table></div></details>'
        : emptyMsg('Tidak ada proyek dengan progres tetap pada rentang ini.'));
    if (items.length) {
      const top = items.slice(0, 20);
      CH.make(U.$('#c-a2', el), {
        type: 'bar',
        data: { labels: top.map(i => pname(m, i.projectId, 36)), datasets: [{ label: 'Periode berturut-turut', data: top.map(i => i.run), backgroundColor: top.map(i => i.lifecycle === 'Hold' ? CH.C.yellow : CH.C.prog), borderRadius: 10, barThickness: 16 }] },
        options: { indexAxis: 'y', layout: { padding: { right: 70 } },
          scales: { x: { beginAtZero: true, max: m.periods.length, ticks: { stepSize: 1 }, grid: { color: CH.C.grid }, border: { display: false } }, y: { grid: { display: false }, ticks: { font: { size: 12 } } } },
          plugins: { legend: { display: false }, valueLabels: { mode: 'bar', fmt: v => v + ' periode' },
            tooltip: { callbacks: { label: c => { const x = top[c.dataIndex]; return ['Done ' + A.fmtPct(x.value) + ' selama ' + x.run + ' periode', 'Status: ' + x.lifecycle + ' · STATUS laporan: ' + (x.statusReport || '—')]; } } } },
          onClick: (e, els) => { if (els.length) location.hash = '#/project/' + encodeURIComponent(top[els[0].index].projectId); } },
      });
    }
  }

  /* ---------- 3. Perubahan status ---------- */
  function a3(el, m, scope, from, to) {
    const tr = A.statusTransitions(m, scope, from, to);
    const keys = M.LIFECYCLE;
    const count = (per) => { const c = {}; keys.forEach(k => { c[k] = 0; }); scope.forEach(id => { const s = m.snap(id, per); if (s) c[s.lifecycle]++; }); return c; };
    const cA = count(from), cB = count(to);
    const moves = [];
    Object.keys(tr.matrix).forEach(a => Object.keys(tr.matrix[a]).forEach(b => { if (a !== b) tr.matrix[a][b].forEach(id => moves.push({ id, a, b })); }));
    const moved = moves.filter(x => x.a !== '(tidak ada)' && x.b !== '(tidak ada)');
    const added = moves.filter(x => x.a === '(tidak ada)'), removed = moves.filter(x => x.b === '(tidak ada)');
    const repCh = tr.reportChanges.filter(c => !c.riskFrom);
    const box = U.$('#a3-c', el);
    box.innerHTML = tiles([[moved.length, 'proyek berpindah status', 'blue'], [added.length, 'proyek baru tercantum', 'green'], [removed.length, 'tidak tercantum lagi', 'muted'], [repCh.length, 'perubahan STATUS laporan', 'amber']]) +
      block('Jumlah proyek per status', chartBox('c-a3', 170)) +
      block('Proyek yang berpindah status', moved.length ? '<div class="table-wrap"><table class="tbl"><thead><tr><th class="w-name">Proyek</th><th>' + esc(m.periodLabel(from)) + '</th><th>' + esc(m.periodLabel(to)) + '</th></tr></thead><tbody>' +
        moved.map(x => '<tr><td class="w-name">' + U.projLink(x.id) + '</td><td class="nowrap">' + U.lifecycleBadge(x.a) + '</td><td class="nowrap">' + U.lifecycleBadge(x.b) + '</td></tr>').join('') + '</tbody></table></div>' : emptyMsg('Tidak ada proyek yang berpindah status.')) +
      (repCh.length ? block('Perubahan STATUS laporan', '<div class="table-wrap"><table class="tbl"><thead><tr><th class="w-name">Proyek</th><th>Sebelumnya</th><th>Sesudahnya</th></tr></thead><tbody>' +
        repCh.map(c => '<tr><td class="w-name">' + U.projLink(c.projectId) + '</td><td class="nowrap">' + U.reportStatusBadge(c.from) + '</td><td class="nowrap">' + U.reportStatusBadge(c.to) + '</td></tr>').join('') + '</tbody></table></div>') : '') +
      ((added.length || removed.length) ? block('Proyek masuk / keluar tabel High Level', '<div class="an-grid">' +
        '<div><div class="an-sub">Baru tercantum di ' + esc(m.periodLabel(to)) + '</div>' + (added.length ? '<ul class="an-list">' + added.map(x => '<li>' + U.projLink(x.id) + ' ' + U.lifecycleBadge(x.b) + '</li>').join('') + '</ul>' : '<div class="muted">—</div>') + '</div>' +
        '<div><div class="an-sub">Tidak tercantum lagi di ' + esc(m.periodLabel(to)) + '</div>' + (removed.length ? '<ul class="an-list">' + removed.map(x => '<li>' + U.projLink(x.id) + ' <span class="muted">(terakhir ' + esc(x.a) + ')</span></li>').join('') + '</ul>' : '<div class="muted">—</div>') + '</div></div>') : '');
    const colors = { 'On Progress': CH.C.prog, Hold: CH.C.yellow, Done: CH.C.done };
    CH.make(U.$('#c-a3', el), {
      type: 'bar',
      data: { labels: [m.periodLabel(from), m.periodLabel(to)], datasets: keys.map(k => ({ label: k, data: [cA[k], cB[k]], backgroundColor: colors[k], borderColor: '#fff', borderWidth: { right: 2 }, borderSkipped: false, barThickness: 34, labelColor: k === 'Hold' ? '#3b2a00' : '#fff' })) },
      options: { indexAxis: 'y', scales: { x: { stacked: true, beginAtZero: true, ticks: { precision: 0 }, grid: { color: CH.C.grid }, border: { display: false } }, y: { stacked: true, grid: { display: false } } },
        plugins: { legend: { position: 'bottom' }, valueLabels: { mode: 'bar', skipZero: true, minPx: 18 } } },
    });
  }

  /* ---------- 4. Jadwal UAT ---------- */
  function a6(el, m, scope, ref, from, to, per) {
    const ev = A.scheduleEvents(m, scope, per, ref, 3650).filter(e => e.kind === 'UAT');
    const up = ev.filter(e => e.state.code === 'upcoming' && !e.duplicateOfMilestone).sort((a, b) => a.target.start - b.target.start);
    const withAct = ev.filter(e => e.actual && e.actual.start);
    const passed = ev.filter(e => e.state.code === 'passed' && !e.duplicateOfMilestone);
    const changes = A.scheduleTextChanges(m, scope, from, to);
    const box = U.$('#a6-c', el);
    const tabs = [['up', 'UAT mendatang', up.length], ['act', 'Realisasi tercatat', withAct.length], ['passed', 'Target lewat, belum tercatat', passed.length], ['chg', 'Perubahan jadwal', changes.length]];
    // jumlah UAT mendatang per bulan
    const byMonth = new Map();
    up.forEach(e => { const k = e.target.start.getUTCFullYear() * 12 + e.target.start.getUTCMonth(); byMonth.set(k, (byMonth.get(k) || 0) + 1); });
    const months = Array.from(byMonth.keys()).sort((a, b) => a - b);
    box.innerHTML = tiles([[up.length, 'UAT mendatang', 'blue'], [withAct.length, 'UAT dengan realisasi tercatat', 'green'], [passed.length, 'target lewat, realisasi belum tercatat', 'amber'], [changes.length, 'perubahan teks UAT/PLAN RELEASE', '']]) +
      block('UAT mendatang per bulan', months.length ? chartBox('c-a6', 200) : emptyMsg('Tidak ada UAT mendatang dengan tanggal.')) +
      block('', '<div class="tabs an-tabs">' + tabs.map(([k, l, n]) => '<button data-t="' + k + '" class="' + (a6Tab === k ? 'on' : '') + '">' + esc(l) + '<span class="count">' + n + '</span></button>').join('') + '</div><div id="a6-tab" class="table-wrap"></div>');
    const draw = () => {
      let h = '';
      if (a6Tab === 'up') h = up.length ? '<table class="tbl"><thead><tr><th class="w-name">Proyek</th><th>Target</th><th class="num">Hari lagi</th></tr></thead><tbody>' + up.map(e => '<tr><td class="w-name">' + U.projLink(e.projectId) + '<div class="comp">' + esc(e.name) + '</div></td><td class="nowrap">' + esc(e.targetText) + '</td><td class="num">' + Math.max(0, D.diffDays(e.target.start, ref)) + '</td></tr>').join('') + '</tbody></table>' : emptyMsg('Tidak ada.');
      else if (a6Tab === 'act') h = withAct.length ? '<table class="tbl"><thead><tr><th class="w-name">Proyek</th><th>Target</th><th>Realisasi</th><th class="num">Selisih</th></tr></thead><tbody>' + withAct.map(e => { const v = e.target && e.target.start ? A.variance(e.target, e.actual) : null; return '<tr><td class="w-name">' + U.projLink(e.projectId) + '<div class="comp">' + esc(e.name) + '</div></td><td class="nowrap">' + esc(e.targetText) + '</td><td class="nowrap">' + esc(D.fmtParsed(e.actual)) + '</td><td class="num nowrap">' + (v ? (v.days > 0 ? '+' : '') + v.days + ' hari' : '—') + '</td></tr>'; }).join('') + '</tbody></table>' : emptyMsg('Tidak ada.');
      else if (a6Tab === 'passed') h = passed.length ? '<table class="tbl"><thead><tr><th class="w-name">Proyek</th><th>Target</th><th class="num">Progres</th></tr></thead><tbody>' + passed.map(e => '<tr><td class="w-name">' + U.projLink(e.projectId) + '<div class="comp">' + esc(e.name) + '</div></td><td class="nowrap">' + esc(e.targetText) + '</td><td class="num">' + (e.progress == null ? '—' : e.progress + '%') + '</td></tr>').join('') + '</tbody></table>' : emptyMsg('Tidak ada.');
      else h = changes.length ? '<table class="tbl"><thead><tr><th class="w-name">Proyek</th><th>Kolom</th><th>Sebelum</th><th>Sesudah</th><th>Periode</th></tr></thead><tbody>' + changes.map(c => '<tr><td class="w-name">' + U.projLink(c.projectId) + '</td><td class="nowrap">' + esc(c.field) + '</td><td>' + esc(c.from || '—') + '</td><td>' + esc(c.to || '—') + '</td><td class="nowrap comp">' + esc(m.periodLabel(c.fromPer)) + ' → ' + esc(m.periodLabel(c.toPer)) + '</td></tr>').join('') + '</tbody></table>' : emptyMsg('Tidak ada perubahan.');
      U.$('#a6-tab', el).innerHTML = h;
    };
    U.$$('.an-tabs button', el).forEach(b => b.addEventListener('click', () => { a6Tab = b.dataset.t; U.$$('.an-tabs button', el).forEach(x => x.classList.toggle('on', x === b)); draw(); }));
    draw();
    if (months.length) {
      const lab = k => D.MONTH_LABEL[k % 12] + ' ' + Math.floor(k / 12);
      CH.make(U.$('#c-a6', el), {
        type: 'bar',
        data: { labels: months.map(lab), datasets: [{ label: 'UAT mendatang', data: months.map(k => byMonth.get(k)), backgroundColor: CH.C.prog, borderRadius: 10, maxBarThickness: 48 }] },
        options: { scales: { y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: CH.C.grid }, border: { display: false } }, x: CH.catAxis },
          plugins: { legend: { display: false }, valueLabels: { mode: 'bar' },
            tooltip: { callbacks: { afterLabel: c => up.filter(e => e.target.start.getUTCFullYear() * 12 + e.target.start.getUTCMonth() === months[c.dataIndex]).map(e => '• ' + m.projectById.get(e.projectId).pmo + ' ' + e.targetText) } } } },
      });
    }
  }

  /* ---------- 5. Temuan ---------- */
  function a7(el, m, scope, from, to, ref) {
    const f = A.findings(m, scope, from, to, ref, { stagnantN: state.stagnantN });
    const icon = { trend: 'trend', change: 'analysis', up: 'trend', down: 'warn', stagnant: 'clock', status: 'list', curve: 'analysis' };
    U.$('#a7-c', el).innerHTML = f.length ? '<ul class="an-findings">' + f.map(x => '<li><span class="fi">' + U.icon(icon[x.type] || 'info') + '</span><div><strong>' + esc(x.text) + '</strong>' + (x.detail ? '<p>' + esc(x.detail) + '</p>' : '') + (x.list ? '<ul>' + x.list.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') + '</div></li>').join('') + '</ul>' : emptyMsg('Tidak ada temuan untuk cakupan ini.');
  }

  root.AsystPages = root.AsystPages || {};
  root.AsystPages.analysis = { title: 'Analisis Proyek', sub: 'Perubahan progres, kestabilan, status, dan jadwal', render, reset: () => { a1Sort = { key: 'delta', dir: -1 }; a6Tab = 'up'; } };
})(window);

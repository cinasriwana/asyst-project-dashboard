/* Halaman 1 — Overview Dashboard */
(function (root) {
  'use strict';
  const U = root.AsystUI, A = root.AsystAnalysis, D = root.AsystDates, CH = root.AsystCharts, M = root.AsystModel;
  const { esc, state } = U;
  let trendMode = 'avg', attTab = 'stagnant', ppSort = 'desc', vTab = '', vAll = false;
  const isViewer = () => !!root.ASYST_AUTH && root.ASYST_AUTH.role === 'viewer';

  function counts(ids, per) {
    const m = state.model;
    const snaps = ids.map(id => m.snap(id, per)).filter(Boolean);
    const by = l => snaps.filter(s => s.lifecycle === l).length;
    const ev = A.scheduleEvents(m, ids, per, U.ref(), state.uatDays);
    const uat = new Set(ev.filter(e => e.kind === 'UAT' && e.state.code === 'upcoming').map(e => e.projectId));
    return { total: snaps.length, Hold: by('Hold'), 'On Progress': by('On Progress'), Done: by('Done'), uat: uat.size, risk: snaps.filter(s => s.risk !== 'none').length, ev };
  }
  function board(ids) {
    const m = state.model;
    const idx = m.periodIndex.get(state.period);
    const prevPer = idx > 0 ? m.periods[idx - 1] : null;
    const cur = counts(ids, state.period);
    const prev = prevPer ? counts(U.filteredIds(prevPer.id), prevPer.id) : null;
    const delta = k => {
      if (!prev || k === 'uat') return '';
      const d = cur[k] - prev[k];
      return d === 0 ? 'sama dengan ' + esc(prevPer.label) : '<span class="' + (d > 0 ? 'up' : 'down') + '">' + (d > 0 ? '+' : '−') + Math.abs(d) + '</span> dari ' + esc(prevPer.label);
    };
    // Riwayat jumlah proyek per periode laporan (sampai periode terpilih) untuk grafik mini pada kartu.
    const hist = m.periods.slice(0, idx + 1).map(p => ({ label: p.label, c: p.id === state.period ? cur : counts(U.filteredIds(p.id), p.id) }));
    const spark = k => {
      if (k === 'uat' || hist.length < 2) return '';
      const mx = Math.max(1, ...hist.map(h => h.c[k]));
      return '<span class="spark" aria-hidden="true">' + hist.map((h, i) => '<i style="--h:' + Math.max(6, Math.round(h.c[k] / mx * 100)) + '%;--n:' + i + '" title="' + esc(h.label) + ': ' + h.c[k] + ' proyek"></i>').join('') + '</span>';
    };
    const tile = (label, k, color, ic, go, foot) => '<button class="tile" data-go="' + esc(go) + '" title="' + esc(foot) + '" style="--c:' + color + '"><span class="t-label"><span class="t-ic">' + U.icon(ic) + '</span>' + esc(label) + '</span><span class="t-row"><span class="t-value" data-roll="ov-' + esc(k) + '">' + cur[k] + '</span>' + spark(k) + '</span><span class="t-delta">' + (delta(k) || esc(foot)) + '</span></button>';
    return '<section class="ov-hero" aria-label="Ringkasan status portofolio"><div class="ov-tiles">' +
      tile('Total proyek', 'total', '#3c57a7', 'list', '', 'Tercantum di tabel High Level') +
      tile('On Progress', 'On Progress', CH.C.prog, 'trend', 'status=On Progress', 'Sebagian pekerjaan berjalan') +
      tile('Done', 'Done', CH.C.done, 'check', 'status=Done', 'Done 100% atau status Done') +
      tile('Hold', 'Hold', '#b07d00', 'pause', 'status=Hold', 'STATUS laporan Hold') +
      tile('UAT mendatang', 'uat', '#5a45c4', 'calendar', 'uat', state.uatDays + ' hari sejak ' + D.fmt(U.ref())) +
      tile('Risk perlu ditinjau', 'risk', CH.C.red, 'warn', 'risk', 'At Risk atau Risk di catatan proyek') +
      '</div>' + monitor(ids) + '</section>' + (isViewer() ? '' : insights(ids, prevPer, cur));
  }

  /* Panel gelap: rata-rata komposisi progres untuk kelompok status terpilih. */
  let monMode = '';
  function monData(ids, mode) {
    const s = ids.map(id => state.model.snap(id, state.period)).filter(x => x && (!mode || x.lifecycle === mode));
    const avg = k => s.length ? Math.round(s.reduce((a, x) => a + (x[k] || 0), 0) / s.length * 10) / 10 : null;
    return { n: s.length, done: avg('done'), ip: avg('inProgress'), bl: avg('backlog') };
  }
  function monitor(ids) {
    if (monMode && !monData(ids, monMode).n) monMode = '';
    return '<aside class="ov-monitor" aria-label="Rata-rata progres"><div class="mon-h"><h2>Rata-rata progres</h2><span>' + esc(state.model.periodLabel(state.period)) + '</span></div>' +
      '<div class="mon-seg">' + [['', 'Semua'], ['On Progress', 'On Progress'], ['Hold', 'Hold']].map(([k, l]) => { const n = monData(ids, k).n; return '<button type="button" data-mon="' + k + '"' + (n ? '' : ' disabled') + '>' + l + ' <b>' + n + '</b></button>'; }).join('') + '</div>' +
      '<div class="gauge"><svg viewBox="0 0 220 124" aria-hidden="true"><defs><linearGradient id="g-arc"><stop stop-color="#0a7cc4"/><stop offset="1" stop-color="#8fe0ff"/></linearGradient></defs><path class="g-bg" d="M24 112A86 86 0 01196 112"/><path class="g-on" pathLength="100" d="M24 112A86 86 0 01196 112"/><g class="g-needle"><path d="M106.5 112L110 44l3.5 68z"/><circle cx="110" cy="112" r="7"/></g></svg><div class="gauge-v" id="mon-v"></div></div>' +
      '<div class="mon-stats"><div><span>Done</span><b id="mon-d"></b></div><div><span>In Progress</span><b id="mon-i"></b></div><div><span>Backlog</span><b id="mon-b"></b></div></div></aside>';
  }
  function drawMonitor(el, ids, first) {
    const box = U.$('.ov-monitor', el); if (!box) return;
    const d = monData(ids, monMode), v0 = Math.min(100, d.done || 0);
    U.$$('[data-mon]', box).forEach(b => { const x = b.dataset.mon === monMode; b.classList.toggle('on', x); b.setAttribute('aria-pressed', String(x)); });
    const paint = () => U.$('.gauge', box).style.setProperty('--v', v0);
    if (first) requestAnimationFrame(() => requestAnimationFrame(paint)); else paint();
    [['v', d.done], ['d', d.done], ['i', d.ip], ['b', d.bl]].forEach(([k, v]) => { const n = U.$('#mon-' + k, box); clearTimeout(n._od); n.textContent = v == null ? '–' : A.fmtPct(v); n.dataset.roll = 'mon-' + k; if (!first) root.AsystMotion.roll(n, 'mon-' + k); });
  }
  function insights(ids, prevPer, cur) {
    const m = state.model;
    const out = [];
    if (prevPer) {
      const tr = A.averageTrend(m, ids, prevPer.id, state.period, true);
      const a = tr.rows[0], b = tr.rows[tr.rows.length - 1];
      const ch = ids.map(id => A.progressChange(m, id, prevPer.id, state.period)).filter(c => c.delta);
      out.push(['trend', 'blue', b && a && b.n ? 'Rata-rata progres <strong>' + A.fmtPct(b.mean) + '</strong> (' + (b.mean === a.mean ? 'tetap sejak' : A.fmtPP(A.round1(b.mean - a.mean)) + ' dari') + ' ' + esc(prevPer.label) + '). <strong>' + ch.length + '</strong> proyek berubah progresnya dibanding ' + esc(prevPer.label) + '.' : 'Belum ada pembanding periode sebelumnya.']);
    } else out.push(['trend', 'blue', 'Periode pertama; belum ada pembanding minggu sebelumnya.']);
    const up = cur.ev.filter(e => e.kind === 'UAT' && e.state.code === 'upcoming' && !e.duplicateOfMilestone && e.target && e.target.start).sort((x, y) => x.target.start - y.target.start)[0];
    out.push(['clock', 'violet', up ? 'UAT terdekat: <strong>' + esc(m.projectById.get(up.projectId).pmo) + '</strong> ' + esc(m.projectById.get(up.projectId).shortName.slice(0, 40)) + ' — ' + esc(D.fmtParsed(up.target)) + '.' : 'Tidak ada UAT terjadwal dalam ' + state.uatDays + ' hari ke depan.']);
    const att = A.attention(m, ids, state.period, U.ref(), { stagnantN: state.stagnantN, uatDays: state.uatDays });
    out.push(['warn', 'amber', '<strong>' + att.length + '</strong> proyek memiliki indikator untuk ditinjau (progres tetap, target lewat, risk tercatat). <a href="#p-att" data-scroll="p-att">Lihat daftar</a>']);
    return '<div class="insights">' + out.map(([ic, tone, html]) => '<div class="insight"><span class="ic ' + tone + '">' + U.icon(ic) + '</span><p>' + html + '</p></div>').join('') + '</div>';
  }

  function render(el) {
    const m = state.model;
    const ids = U.filteredIds();
    const scope = U.scopeIds();
    const perOpts = sel => m.periods.map(p => '<option value="' + p.id + '"' + (p.id === sel ? ' selected' : '') + '>' + esc(p.label) + '</option>').join('');
    if (!ids.length) {
      el.innerHTML = U.datasetBanner() + board(ids) +
        '<section class="panel"><div class="empty-state">' + U.icon('filter') + '<h3>Tidak ada proyek untuk kombinasi filter ini</h3><p>' + esc(U.filterSummary()) + ' pada ' + esc(m.periodLabel(state.period)) + ' tidak menghasilkan proyek, sehingga grafik tidak dapat ditampilkan. Ubah salah satu filter atau reset.</p><button class="btn primary" id="empty-reset">Reset filter</button></div></section>';
      U.$('#empty-reset', el).addEventListener('click', () => { state.filters = { group: '', pm: '', status: '', risk: '' }; root.AsystApp.refresh(); });
      return;
    }
    if (isViewer()) { renderViewer(el, ids, scope); return; }
    el.innerHTML = U.datasetBanner() +
      board(ids) +
      '<section class="panel" id="p-trend"><div class="panel-head"><div><h2>Tren progres proyek dari minggu ke minggu</h2></div>' +
      '<div class="actions"><div class="seg" role="tablist"><button data-mode="avg" class="' + (trendMode === 'avg' ? 'on' : '') + '">Rata-rata portofolio</button><button data-mode="ind" class="' + (trendMode === 'ind' ? 'on' : '') + '">Proyek individual</button></div>' +
      '<label class="field"><span>Dari</span><select id="tr-from">' + perOpts(state.trendFrom) + '</select></label><label class="field"><span>Sampai</span><select id="tr-to">' + perOpts(state.trendTo) + '</select></label></div></div>' +
      '<div class="panel-body"><div id="trend-controls" class="stack-v" style="margin-bottom:6px"></div><div class="chart-box tall"><canvas id="c-trend" aria-label="Grafik tren progres"></canvas></div><details class="chart-table"><summary>Lihat tabel data grafik</summary><div id="trend-table" class="table-wrap"></div></details></div></section>' +
      '<section class="panel" id="p-proj"><div class="panel-head"><div><h2>Progres per proyek — ' + esc(m.periodLabel(state.period)) + '</h2></div>' +
      '<div class="actions"><div class="seg" id="pp-sort"><button data-s="desc" class="' + (ppSort === 'desc' ? 'on' : '') + '">Tertinggi</button><button data-s="asc" class="' + (ppSort === 'asc' ? 'on' : '') + '">Terendah</button><button data-s="delta" class="' + (ppSort === 'delta' ? 'on' : '') + '">Perubahan terbesar</button></div></div></div>' +
      '<div class="panel-body"><div class="scroll-y"><div class="chart-box" id="pp-box"><canvas id="c-proj" aria-label="Progres per proyek"></canvas></div></div></div></section>' +
      '<div class="grid-2">' +
      '<section class="panel"><div class="panel-head"><div><h2>Jumlah proyek berdasarkan status</h2></div></div><div class="panel-body"><div class="chart-box ov-chart"><canvas id="c-status"></canvas></div><details class="chart-table"><summary>Lihat tabel data grafik</summary><div id="status-table" class="table-wrap"></div></details></div></section>' +
      '<section class="panel"><div class="panel-head"><div><h2>Distribusi risk proyek</h2></div></div><div class="panel-body"><div class="chart-box ov-chart"><canvas id="c-risk"></canvas></div></div></section>' +
      '</div>' +
      '<section class="panel" id="p-tva"><div class="panel-head"><div><h2>Ringkasan target dan realisasi jadwal</h2></div></div><div class="panel-body" id="tva-body"></div></section>' +
      '<section class="panel" id="p-att"><div class="panel-head"><div><h2>Proyek yang perlu diperhatikan</h2></div>' +
      '<div class="actions"><label class="field"><span>Stagnan ≥ periode</span><input type="number" id="att-n" min="2" max="' + m.periods.length + '" value="' + state.stagnantN + '"></label><label class="field"><span>UAT dalam (hari)</span><input type="number" id="att-days" min="1" max="180" value="' + state.uatDays + '"></label></div></div>' +
      '<div id="att-body"></div></section>';

    U.$$('[data-scroll]', el).forEach(a => a.addEventListener('click', e => { e.preventDefault(); const t = document.getElementById(a.dataset.scroll); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
    bindBoard(el, ids);
    U.$$('#p-trend .seg button', el).forEach(b => b.addEventListener('click', () => { trendMode = b.dataset.mode; render(el); }));
    U.$('#tr-from', el).addEventListener('change', e => { state.trendFrom = e.target.value; render(el); });
    U.$('#tr-to', el).addEventListener('change', e => { state.trendTo = e.target.value; render(el); });
    U.$('#att-n', el).addEventListener('change', e => { state.stagnantN = Math.max(2, Math.min(m.periods.length, +e.target.value || 3)); render(el); });
    U.$('#att-days', el).addEventListener('change', e => { state.uatDays = Math.max(1, +e.target.value || 30); render(el); });

    U.$$('#pp-sort button', el).forEach(b => b.addEventListener('click', () => { ppSort = b.dataset.s; U.$$('#pp-sort button', el).forEach(x => x.classList.toggle('on', x === b)); renderProjects(el, ids); }));
    renderTrend(el, scope);
    renderProjects(el, ids);
    renderStatus(el, scope);
    renderRisk(el, ids);
    renderTVA(el, scope);
    renderAttention(el, ids);
  }

  function bindBoard(el, ids) {
    U.$$('.tile', el).forEach(b => b.addEventListener('click', () => {
      const g = b.dataset.go;
      if (g.startsWith('status=')) { state.filters.status = g.slice(7); location.hash = '#/projects'; }
      else if (g === 'uat') location.hash = '#/schedule';
      else if (g === 'risk') { state.filters.risk = 'any'; location.hash = '#/projects'; }
      else location.hash = '#/projects';
    }));
    drawMonitor(el, ids, true);
    U.$$('[data-mon]', el).forEach(b => b.addEventListener('click', () => { monMode = b.dataset.mon; drawMonitor(el, ids, false); }));
  }

  /* ---------- Overview untuk Viewer: kondisi tiap proyek dalam satu kartu, lalu dua grafik ringkas ---------- */
  function weekLabels(pers) {
    const y = new Set(pers.map(p => p.label.slice(-4)));
    return pers.map(p => y.size === 1 ? p.label.slice(0, -5) : p.label);
  }
  function viewerRows(ids) {
    const m = state.model, idx = m.periodIndex.get(state.period), prev = idx > 0 ? m.periods[idx - 1] : null, ref = U.ref();
    const att = new Map(A.attention(m, ids, state.period, ref, { stagnantN: state.stagnantN, uatDays: state.uatDays }).map(x => [x.projectId, x.reasons]));
    const still = new Map(A.stagnation(m, ids, state.period, 2).items.map(x => [x.projectId, x.run]));
    return ids.map(id => {
      const s = m.snap(id, state.period), sch = root.AsystPages.projects.scheduleInfo(m, id, state.period);
      const ch = prev ? A.progressChange(m, id, prev.id, state.period).delta : null;
      const late = (x, done) => !!(x && !done && s.lifecycle !== 'Done' && x.parsed && x.parsed.end && D.diffDays(x.parsed.end, ref) < 0);
      const reasons = att.get(id) || [];
      return { id, p: m.projectById.get(id), s, ch, prev, run: still.get(id) || 0, reasons, review: reasons.length > 0 || s.risk !== 'none',
        uat: sch.uat, uatLate: late(sch.uat, sch.uatActual || sch.uatDoneNoDate), rel: sch.golive, relLate: late(sch.golive, sch.goliveActual),
        risks: m.notesOf(id, state.period, 'risk'), next: m.notesOf(id, state.period, 'next') };
    }).sort((a, b) => (a.s.risk === 'none') - (b.s.risk === 'none') || b.review - a.review || (a.s.done || 0) - (b.s.done || 0));
  }
  function viewerCard(r, i) {
    const s = r.s, d = s.done || 0, ip = s.inProgress || 0, bl = s.backlog || 0;
    const move = s.lifecycle === 'Done' ? ['ok', 'Selesai'] : r.ch ? [r.ch > 0 ? 'ok' : 'bad', (r.ch > 0 ? 'Naik ' : 'Turun ') + A.fmtPct(Math.abs(r.ch)).replace('%', ' poin') + ' dari ' + r.prev.label]
      : r.run > 1 ? [r.run >= state.stagnantN ? 'warn' : '', 'Tetap selama ' + r.run + ' laporan'] : ['', r.prev ? 'Baru tercatat' : 'Laporan pertama'];
    const fact = (k, x, late) => '<div><dt>' + k + '</dt><dd' + (late ? ' class="late"' : '') + '>' + (x ? esc(x.text) + (late ? ' <span>sudah lewat</span>' : '') : '<span class="none">Belum ada</span>') + '</dd></div>';
    const line = (k, notes, cls) => notes.length ? '<p class="' + cls + '"><b>' + k + '</b> ' + esc(notes[0].text) + (notes.length > 1 ? ' (+' + (notes.length - 1) + ' lainnya)' : '') + '</p>' : '';
    const seg = (v, k) => v ? '<i class="' + k + '" style="width:' + v + '%"></i>' : '';
    return '<a class="vp" href="#/project/' + encodeURIComponent(r.id) + '" style="--n:' + i + '">' +
      '<span class="vp-top"><span class="vp-pmo">' + esc(r.p.pmo) + '</span><span class="vp-tags">' + (s.risk !== 'none' ? U.riskBadge(s.risk) : '') + U.lifecycleBadge(s.lifecycle) + '</span></span>' +
      '<h3>' + esc(r.p.shortName) + '</h3><span class="vp-pm">PM ' + esc(r.p.pm || 'belum tercatat') + '</span>' +
      '<span class="vp-prog"><strong>' + A.fmtPct(d) + '</strong><span class="vp-move ' + move[0] + '">' + esc(move[1]) + '</span></span>' +
      '<span class="vp-bar" role="img" aria-label="Done ' + A.fmtPct(d) + ', In Progress ' + A.fmtPct(ip) + ', Backlog ' + A.fmtPct(bl) + '">' + seg(d, 'd') + seg(ip, 'p') + seg(bl, 'b') + '</span>' +
      '<span class="vp-leg" aria-hidden="true"><span class="d">Done ' + A.fmtPct(d) + '</span><span class="p">In Progress ' + A.fmtPct(ip) + '</span><span class="b">Backlog ' + A.fmtPct(bl) + '</span></span>' +
      '<dl class="vp-facts">' + fact('Target UAT', r.uat, r.uatLate) + fact('Target rilis', r.rel, r.relLate) + '</dl>' +
      line('Risk:', r.risks, 'risk') + line('Berikutnya:', r.next, '') + '</a>';
  }
  function renderViewer(el, ids, scope) {
    const m = state.model;
    el.innerHTML = U.datasetBanner() + board(ids) +
      '<section class="vp-sec" id="p-att"><div class="vp-head"><h2>Kondisi setiap proyek</h2><div class="seg" id="vp-tabs" role="group" aria-label="Tampilkan proyek"></div></div><div class="vp-grid" id="vp-grid"></div></section>' +
      '<div class="grid-2"><section class="panel"><div class="panel-head"><div><h2>Tren rata-rata progres</h2></div></div><div class="panel-body"><div class="chart-box ov-chart"><canvas id="c-trend" aria-label="Grafik tren rata-rata progres"></canvas></div></div></section>' +
      '<section class="panel"><div class="panel-head"><div><h2>Jumlah proyek per status</h2></div></div><div class="panel-body"><div class="chart-box ov-chart"><canvas id="c-status" aria-label="Grafik jumlah proyek per status"></canvas></div></div></section></div>';
    bindBoard(el, ids);

    const rows = viewerRows(ids);
    const tabs = [['', 'Semua', () => true], ['review', 'Perlu ditinjau', r => r.review]].concat(['On Progress', 'Hold', 'Done'].map(k => [k, k, r => r.s.lifecycle === k]));
    const cards = () => {
      if (!rows.some(tabs.find(t => t[0] === vTab)[2])) vTab = '';
      const list = rows.filter(tabs.find(t => t[0] === vTab)[2]), max = vAll ? list.length : 9;
      U.$('#vp-tabs', el).innerHTML = tabs.map(([k, l, f]) => { const n = rows.filter(f).length; return '<button type="button" data-vt="' + k + '" aria-pressed="' + (k === vTab) + '" class="' + (k === vTab ? 'on' : '') + '"' + (n ? '' : ' disabled') + '>' + l + ' <b>' + n + '</b></button>'; }).join('');
      U.$('#vp-grid', el).innerHTML = list.slice(0, max).map(viewerCard).join('') + (list.length > 9 ? '<button type="button" class="btn vp-more" id="vp-more">' + (vAll ? 'Ringkas' : 'Tampilkan semua (' + list.length + ')') + '</button>' : '');
      U.$$('[data-vt]', el).forEach(b => b.addEventListener('click', () => { vTab = b.dataset.vt; vAll = false; cards(); U.$('[data-vt="' + vTab + '"]', el).focus({ preventScroll: true }); }));
      const more = U.$('#vp-more', el); if (more) more.addEventListener('click', () => { vAll = !vAll; cards(); });
    };
    cards();

    const pers = A.periodRange(m, state.trendFrom, state.trendTo);
    let tr = A.averageTrend(m, scope, state.trendFrom, state.trendTo, true);
    if (!tr.projectIds.length) tr = A.averageTrend(m, scope, state.trendFrom, state.trendTo, false);
    CH.make(U.$('#c-trend', el), {
      type: 'line',
      data: { labels: weekLabels(pers), datasets: [{ label: 'Rata-rata Done', data: tr.rows.map(r => r.mean), borderColor: CH.C.navy, pointBackgroundColor: CH.C.navy, fill: 'origin', backgroundColor: areaFill, borderWidth: 3, pointRadius: 4, pointHoverRadius: 7, tension: .4 }] },
      options: { interaction: { mode: 'index', intersect: false }, scales: { y: CH.pctAxis(), x: CH.catAxis },
        plugins: { legend: { display: false }, valueLabels: { mode: 'point', fmt: v => A.fmtPct(v) }, tooltip: { callbacks: { label: c => 'Rata-rata Done: ' + A.fmtPct(c.parsed.y), afterBody: it => tr.rows[it[0].dataIndex].n + ' proyek' } } } },
    });
    renderStatus(el, scope, true);
  }

  function renderTrend(el, scope) {
    const m = state.model;
    const pers = A.periodRange(m, state.trendFrom, state.trendTo);
    const labels = pers.map(p => p.label);
    const ctr = U.$('#trend-controls', el), tbl = U.$('#trend-table', el);
    if (trendMode === 'avg') {
      const cohort = state.cohort !== false;
      const tr = A.averageTrend(m, scope, state.trendFrom, state.trendTo, cohort);
      ctr.innerHTML = '<label class="flex note"><input type="checkbox" id="cohort"' + (cohort ? ' checked' : '') + '> Hanya proyek yang ada di semua periode</label>';
      U.$('#cohort', ctr).addEventListener('change', e => { state.cohort = e.target.checked; render(el); });
      CH.make(U.$('#c-trend', el), {
        type: 'line',
        data: { labels, datasets: [
          { label: 'Rata-rata Done%', data: tr.rows.map(r => r.mean), borderColor: CH.C.navy, pointBackgroundColor: CH.C.navy, fill: 'origin', backgroundColor: areaFill, borderWidth: 2.5, pointRadius: 4, pointHoverRadius: 7, tension: .4 },
          { label: 'Median Done%', data: tr.rows.map(r => r.median), borderColor: CH.C.cat[0], backgroundColor: CH.C.cat[0], borderDash: [5, 4], borderWidth: 2, pointRadius: 3, tension: .4, noLabels: true },
        ] },
        options: {
          interaction: { mode: 'index', intersect: false },
          scales: { y: CH.pctAxis(), x: CH.catAxis },
          plugins: { valueLabels: { mode: 'point', fmt: v => A.fmtPct(v) },
            tooltip: { callbacks: { afterBody: items => { const r = tr.rows[items[0].dataIndex]; return ['n proyek: ' + r.n, 'min–maks: ' + A.fmtPct(r.min) + ' – ' + A.fmtPct(r.max)]; }, label: c => c.dataset.label + ': ' + A.fmtPct(c.parsed.y) } } },
        },
      });
      if (!tr.projectIds.length) overlay(el, 'Tidak ada proyek yang tercatat di semua periode ' + m.periodLabel(state.trendFrom) + '–' + m.periodLabel(state.trendTo) + '. Hilangkan centang "Hanya proyek yang ada di semua periode" atau persempit rentang periode.');
      tbl.innerHTML = '<table class="tbl compact"><thead><tr><th>Periode</th><th class="num">n</th><th class="num">Rata-rata</th><th class="num">Median</th><th class="num">Min</th><th class="num">Maks</th></tr></thead><tbody>' +
        tr.rows.map(r => '<tr><td>' + esc(m.periodLabel(r.period)) + '</td><td class="num">' + r.n + '</td><td class="num">' + A.fmtPct(r.mean) + '</td><td class="num">' + A.fmtPct(r.median) + '</td><td class="num">' + A.fmtPct(r.min) + '</td><td class="num">' + A.fmtPct(r.max) + '</td></tr>').join('') + '</tbody></table>';
    } else {
      // pilihan proyek individual (maks 6)
      const avail = scope.filter(id => pers.some(p => m.snap(id, p.id)));
      if (!state.linesSelected || !state.linesSelected.every(id => avail.includes(id))) {
        const ch = avail.map(id => A.progressChange(m, id, state.trendFrom, state.trendTo)).filter(c => c.delta != null).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
        state.linesSelected = ch.slice(0, 4).map(c => c.projectId);
      }
      const sel = state.linesSelected;
      ctr.innerHTML = '<div class="multi">' + avail.map(id => {
        const p = m.projectById.get(id), i = sel.indexOf(id);
        return '<button class="chip-btn' + (i >= 0 ? ' on' : '') + '" data-id="' + esc(id) + '" title="' + esc(p.shortName) + '">' + (i >= 0 ? '<span class="sw" style="background:' + CH.C.cat[i % 8] + '"></span>' : '') + esc(p.pmo) + (/-[A-Z]+$/.test(id) ? ' ' + esc(id.split('-').slice(2).join('-')) : '') + '</button>';
      }).join('') + '</div>';
      U.$$('.chip-btn', ctr).forEach(b => b.addEventListener('click', () => {
        const id = b.dataset.id, i = sel.indexOf(id);
        if (i >= 0) sel.splice(i, 1); else if (sel.length < 6) sel.push(id); else return alertLimit(ctr);
        render(el);
      }));
      const datasets = sel.map((id, i) => {
        const p = m.projectById.get(id);
        return { label: p.pmo + ' ' + p.shortName.slice(0, 40), data: pers.map(pp => { const s = m.snap(id, pp.id); return s ? (s.done || 0) : null; }),
          borderColor: CH.C.cat[i % 8], backgroundColor: CH.C.cat[i % 8], borderWidth: 2, pointRadius: 4, pointHoverRadius: 6, spanGaps: false, tension: .4 };
      });
      CH.make(U.$('#c-trend', el), {
        type: 'line', data: { labels, datasets },
        options: { interaction: { mode: 'index', intersect: false }, layout: { padding: { right: 40 } },
          scales: { y: CH.pctAxis(), x: CH.catAxis },
          plugins: { valueLabels: { mode: 'last', fmt: v => A.fmtPct(v) }, legend: { position: 'bottom' },
            tooltip: { callbacks: { label: c => c.dataset.label + ': ' + (c.parsed.y == null ? 'tidak tercantum' : A.fmtPct(c.parsed.y)) } } } },
      });
      if (!sel.length) overlay(el, avail.length ? 'Pilih minimal satu proyek pada daftar di atas grafik.' : 'Tidak ada proyek dalam filter untuk rentang periode ini.');
      tbl.innerHTML = '<table class="tbl compact"><thead><tr><th>Proyek</th>' + pers.map(p => '<th class="num">' + esc(p.label) + '</th>').join('') + '</tr></thead><tbody>' +
        sel.map(id => '<tr><td>' + U.projLink(id) + '</td>' + pers.map(pp => { const s = m.snap(id, pp.id); return '<td class="num">' + (s ? A.fmtPct(s.done || 0) : '–') + '</td>'; }).join('') + '</tr>').join('') + '</tbody></table>';
    }
  }
  function areaFill(c) {
    const a = c.chart.chartArea; if (!a) return 'rgba(60,87,167,.15)';
    const g = c.chart.ctx.createLinearGradient(0, a.top, 0, a.bottom);
    g.addColorStop(0, 'rgba(60,87,167,.28)'); g.addColorStop(1, 'rgba(0,145,208,.02)');
    return g;
  }
  function overlay(el, text) {
    const box = U.$('#c-trend', el).parentElement;
    box.insertAdjacentHTML('beforeend', '<div class="chart-empty">' + esc(text) + '</div>');
  }
  function alertLimit(ctr) {
    if (U.$('.lim', ctr)) return;
    ctr.insertAdjacentHTML('beforeend', '<div class="note lim">Maksimal 6 proyek agar garis tetap terbaca. Hapus salah satu pilihan terlebih dahulu.</div>');
  }

  function renderProjects(el, ids) {
    const m = state.model;
    const idx = m.periodIndex.get(state.period);
    const prevPer = idx > 0 ? m.periods[idx - 1].id : null;
    let rows = ids.map(id => { const s = m.snap(id, state.period), p = m.projectById.get(id), pv = prevPer ? m.snap(id, prevPer) : null;
      return { id, p, done: s.done || 0, ip: s.inProgress || 0, bl: s.backlog || 0, d: pv ? (s.done || 0) - (pv.done || 0) : null }; });
    if (ppSort === 'desc') rows.sort((a, b) => b.done - a.done || b.ip - a.ip);
    else if (ppSort === 'asc') rows.sort((a, b) => a.done - b.done || a.ip - b.ip);
    else rows.sort((a, b) => Math.abs(b.d || 0) - Math.abs(a.d || 0) || b.done - a.done);
    const box = U.$('#pp-box', el);
    box.style.height = Math.max(150, rows.length * 23 + 56) + 'px';
    const lab = r => r.p.pmo + '  ' + (r.p.shortName.length > 34 ? r.p.shortName.slice(0, 33) + '…' : r.p.shortName);
    const ds = (label, key, color, lc) => ({ label, data: rows.map(r => r[key]), backgroundColor: color, borderColor: '#fff', borderWidth: { right: 2 }, borderSkipped: false, barThickness: 14, labelColor: lc });
    const ch = CH.make(U.$('#c-proj', el), {
      type: 'bar',
      data: { labels: rows.map(lab), datasets: [ds('Done', 'done', CH.C.done, '#fff'), ds('In Progress', 'ip', CH.C.prog, '#fff'), ds('Backlog', 'bl', CH.C.backlog, '#1f2937')] },
      options: { indexAxis: 'y',
        scales: { x: Object.assign({ stacked: true, position: 'top' }, CH.pctAxis(Math.max(100, ...rows.map(r => r.done + r.ip + r.bl)))), y: { stacked: true, grid: { display: false }, ticks: { font: { size: 11.5 }, autoSkip: false } } },
        plugins: { legend: { position: 'bottom' }, valueLabels: { mode: 'bar', skipZero: true, minPx: 26, fmt: v => Math.round(v) + '%' },
          tooltip: { callbacks: { title: it => { const r = rows[it[0].dataIndex]; return r.p.pmo + ' – ' + r.p.shortName; }, footer: it => { const r = rows[it[0].dataIndex]; return r.d == null ? 'Tidak ada data periode sebelumnya' : 'Perubahan Done dari minggu sebelumnya: ' + A.fmtPP(r.d); } } } },
        onClick: (e, els) => { if (els.length) location.hash = '#/project/' + encodeURIComponent(rows[els[0].index].id); },
        onHover: (e, els) => { e.native.target.style.cursor = els.length ? 'pointer' : 'default'; } },
    });
    return ch;
  }

  function renderStatus(el, scope, simple) {
    const m = state.model;
    const pers = A.periodRange(m, state.trendFrom, state.trendTo);
    const f = state.filters;
    const counts = pers.map(p => {
      const c = { 'On Progress': 0, Hold: 0, Done: 0 };
      scope.forEach(id => {
        const s = m.snap(id, p.id); if (!s) return;
        const pr = m.projectById.get(id);
        if (f.group && pr.group !== f.group) return;
        c[s.lifecycle]++;
      });
      return c;
    });
    const mk = (k, color, lc) => ({ label: k, data: counts.map(c => c[k]), backgroundColor: color, borderColor: '#fff', borderWidth: { top: 2 }, borderSkipped: false, borderRadius: 10, labelColor: lc });
    CH.make(U.$('#c-status', el), {
      type: 'bar',
      data: { labels: simple ? weekLabels(pers) : pers.map(p => p.label), datasets: [mk('On Progress', CH.C.prog, '#fff'), mk('Hold', CH.C.yellow, '#3b2a00'), mk('Done', CH.C.done, '#fff')] },
      options: { scales: { x: Object.assign({ stacked: true }, CH.catAxis), y: { stacked: true, beginAtZero: true, ticks: { precision: 0 }, grid: { color: CH.C.grid }, border: { display: false } } },
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'bottom' }, valueLabels: { mode: 'bar', skipZero: true, minPx: 14 },
          tooltip: { callbacks: { footer: items => 'Total: ' + items.reduce((a, i) => a + i.parsed.y, 0) + ' proyek' } } } },
    });
    if (!simple) U.$('#status-table', el).innerHTML = '<table class="tbl compact"><thead><tr><th>Periode</th><th class="num">On Progress</th><th class="num">Hold</th><th class="num">Done</th><th class="num">Total</th></tr></thead><tbody>' +
      counts.map((c, i) => '<tr><td>' + esc(pers[i].label) + '</td><td class="num">' + c['On Progress'] + '</td><td class="num">' + c.Hold + '</td><td class="num">' + c.Done + '</td><td class="num">' + (c.Hold + c['On Progress'] + c.Done) + '</td></tr>').join('') + '</tbody></table>';
  }

  function renderRisk(el, ids) {
    const m = state.model;
    const lv = M.RISK_LEVELS;
    const counts = lv.map(r => ids.filter(id => m.snap(id, state.period).risk === r.id).length);
    const colors = { red: CH.C.red, yellow: CH.C.yellow, amber: CH.C.amber, neutral: CH.C.neutral };
    CH.make(U.$('#c-risk', el), {
      type: 'bar',
      data: { labels: lv.map(r => r.label), datasets: [{ label: 'Jumlah proyek', data: counts, backgroundColor: lv.map(r => colors[r.tone]), borderRadius: 10, barThickness: 26 }] },
      options: { indexAxis: 'y', layout: { padding: { right: 30 } },
        scales: { x: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: CH.C.grid }, border: { display: false } }, y: { grid: { display: false } } },
        plugins: { legend: { display: false }, valueLabels: { mode: 'bar' },
          tooltip: { callbacks: { afterLabel: c => { const ids2 = ids.filter(id => m.snap(id, state.period).risk === lv[c.dataIndex].id); return ids2.slice(0, 8).map(id => '• ' + m.projectById.get(id).pmo + ' ' + m.projectById.get(id).shortName.slice(0, 32)).concat(ids2.length > 8 ? ['…'] : []); } } } } },
    });
  }

  function renderTVA(el, scope) {
    const m = state.model;
    const tva = A.targetVsActual(m, scope, m.meta.detailPeriod);
    const body = U.$('#tva-body', el);
    const on = tva.rows.filter(r => r.days === 0).length, early = tva.rows.filter(r => r.days < 0).length, late = tva.rows.filter(r => r.days > 0).length;
    let html = tva.curves.length ? '<div class="grid-2"><div>' : '<div><div>';
    html += '<div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">' +
      '<div class="kpi" style="cursor:default"><span class="k-label"><span class="k-dot" style="background:' + CH.C.done + '"></span>Dalam rentang target</span><span class="k-value">' + on + '</span></div>' +
      '<div class="kpi" style="cursor:default"><span class="k-label"><span class="k-dot" style="background:' + CH.C.prog + '"></span>Lebih awal</span><span class="k-value">' + early + '</span></div>' +
      '<div class="kpi" style="cursor:default"><span class="k-label"><span class="k-dot" style="background:' + CH.C.amber + '"></span>Setelah target</span><span class="k-value">' + late + '</span></div></div>';
    html += '</div><div>';
    if (tva.curves.length) {
      html += '<div class="chart-box short"><canvas id="c-curve"></canvas></div>';
    }
    html += '</div></div>';
    body.innerHTML = html;
    if (tva.curves.length) {
      const labels = tva.curves.map(c => m.projectById.get(c.projectId).pmo + ' · ' + c.label.replace(/\(.*\)/, '').trim());
      CH.make(U.$('#c-curve', el), {
        type: 'bar',
        data: { labels, datasets: [
          { label: 'Rencana', data: tva.curves.map(c => c.planned), backgroundColor: '#b9dcf2', borderRadius: 10, barPercentage: .8, categoryPercentage: .7 },
          { label: 'Aktual', data: tva.curves.map(c => c.actual), backgroundColor: CH.C.navy, borderRadius: 10, barPercentage: .8, categoryPercentage: .7 },
        ] },
        options: { indexAxis: 'y', layout: { padding: { right: 44 } }, scales: { x: CH.pctAxis(), y: { grid: { display: false } } },
          plugins: { legend: { position: 'bottom' }, valueLabels: { mode: 'bar', fmt: v => A.fmtPct(v) },
            tooltip: { callbacks: { footer: items => { const c = tva.curves[items[0].dataIndex]; return 'Selisih (laporan): ' + (c.deviation > 0 ? '+' : '') + c.deviation + ' pp'; } } } } },
      });
    }
  }

  function renderAttention(el, ids) {
    const m = state.model;
    const items = A.attention(m, ids, state.period, U.ref(), { stagnantN: state.stagnantN, uatDays: state.uatDays });
    const cats = [
      ['stagnant', 'Progres tidak berubah'], ['uat', 'UAT mendekat'], ['variance', 'Target ≠ realisasi'],
      ['issue', 'Risk tercatat'], ['nextaction', 'Next Action lewat tanggal'], ['passed', 'Milestone lewat target'],
    ];
    const byCat = {};
    cats.forEach(([k]) => { byCat[k] = []; });
    items.forEach(it => it.reasons.forEach(r => byCat[r.cat] && byCat[r.cat].push({ pid: it.projectId, r })));
    if (!byCat[attTab]) attTab = 'stagnant';
    const body = U.$('#att-body', el);
    const list = byCat[attTab];
    body.innerHTML = '<div class="tabs" role="tablist">' + cats.map(([k, l]) => '<button data-tab="' + k + '" class="' + (k === attTab ? 'on' : '') + '">' + esc(l) + '<span class="count">' + byCat[k].length + '</span></button>').join('') + '</div>' +
      (list.length ? '<div class="att-list">' + list.slice(0, state.attAll ? list.length : 8).map(({ pid, r }) => {
        const s = m.snap(pid, state.period);
        return '<div class="att-item"><div>' + U.projLink(pid) + '<div class="flex" style="margin-top:4px">' + U.lifecycleBadge(s && s.lifecycle) + U.reportStatusBadge(s && s.statusReport) + '</div></div>' +
          '<div><div class="att-reason">' + esc(r.reason) + '</div><div class="att-evidence">' + esc(r.evidence) + '</div></div></div>';
      }).join('') + '</div>' + (list.length > 8 ? '<div class="pager"><span>' + (state.attAll ? list.length : Math.min(8, list.length)) + ' dari ' + list.length + ' ditampilkan</span><span class="spacer"></span><button class="btn small" id="att-more">' + (state.attAll ? 'Ringkas' : 'Tampilkan semua') + '</button></div>' : '') : '<div class="att-empty">Tidak ada proyek pada kategori ini untuk filter & periode terpilih.</div>');
    U.$$('.tabs button', body).forEach(b => b.addEventListener('click', () => { attTab = b.dataset.tab; state.attAll = false; renderAttention(el, ids); }));
    const more = U.$('#att-more', body); if (more) more.addEventListener('click', () => { state.attAll = !state.attAll; renderAttention(el, ids); });
  }

  root.AsystPages = root.AsystPages || {};
  root.AsystPages.overview = { title: 'Overview Dashboard', sub: 'Ringkasan portofolio proyek IT', render, reset: () => { trendMode = 'avg'; attTab = 'stagnant'; ppSort = 'desc'; monMode = ''; vTab = ''; vAll = false; } };
})(window);

/* Halaman 3 — Detail Proyek dan Analisis */
(function (root) {
  'use strict';
  const U = root.AsystUI, A = root.AsystAnalysis, D = root.AsystDates, CH = root.AsystCharts;
  const { esc, state } = U;

  function render(el, params) {
    const m = state.model;
    const pid = params && params.id;
    const p = pid && m.projectById.get(pid);
    if (!p) {
      el.innerHTML = '<section class="panel"><div class="empty">Pilih proyek dari halaman <a href="#/projects">Daftar Proyek</a> untuk melihat detail.</div></section>' + pickList(m);
      return;
    }
    const detailPers = m.periods.filter(x => m.msBy.has(pid + '|' + x.id) || m.notesBy.has(pid + '|' + x.id)).map(x => x.id);
    const dper = (state.detailPeriod && detailPers.includes(state.detailPeriod)) ? state.detailPeriod : detailPers[detailPers.length - 1] || null;
    const snapPer = m.snap(pid, state.period) ? state.period : (dper && m.snap(pid, dper) ? dper : lastSnapPer(m, pid));
    const s = m.snap(pid, snapPer);
    const sch = root.AsystPages.projects.scheduleInfo(m, pid, dper || snapPer);
    const notes = dper ? m.notesOf(pid, dper) : [];
    const ofType = t => notes.filter(n => n.type === t);
    const ref = U.ref();
    const hist = A.history(m, pid);
    const att = A.attention(m, [pid], snapPer, ref, { stagnantN: state.stagnantN, uatDays: state.uatDays });

    const kv = (k, v) => '<div><div class="k">' + esc(k) + '</div><div class="v">' + (v || U.na('Belum tersedia')) + '</div></div>';
    const lastNote = ofType('note').slice(-1)[0];
    const d0 = s ? (s.done || 0) : 0, ip0 = s ? (s.inProgress || 0) : 0, bl0 = s ? (s.backlog || 0) : 0;

    el.innerHTML = U.datasetBanner() +
      '<div class="detail-toolbar"><a class="btn small" href="#/projects">' + U.icon('chevron-left') + 'Kembali ke daftar</a>' +
      (detailPers.length > 1 ? '<label class="field" style="flex-direction:row;align-items:center;gap:8px"><span>Periode detail</span><select id="dper">' + detailPers.map(x => '<option value="' + x + '"' + (x === dper ? ' selected' : '') + '>' + esc(m.periodLabel(x)) + '</option>').join('') + '</select></label>' : '') +
      '<span class="note">Snapshot progres: <strong>' + esc(m.periodLabel(snapPer)) + '</strong>' + (snapPer !== state.period ? ' (proyek tidak tercantum di ' + esc(m.periodLabel(state.period)) + ')' : '') + ' · Catatan: <strong>' + (dper ? esc(m.periodLabel(dper)) : 'tidak tersedia') + '</strong></span></div>' +

      // A. Informasi utama
      '<section class="panel detail-hero"><div class="panel-head"><div><div class="detail-eyebrow"><span class="proj-pmo">' + esc(p.pmo) + '</span><span>' + esc(p.group) + '</span></div><h2 class="detail-title">' + esc(p.title || p.shortName) + '</h2>' +
      (p.scope ? '<div class="desc">' + esc(p.scope) + '</div>' : '') + '</div><div class="actions">' + U.lifecycleBadge(s && s.lifecycle) + U.riskBadge(s ? s.risk : 'none') + '</div></div>' +
      '<div class="panel-body"><div class="detail-head"><div class="kv">' +
      kv('Nomor PMO', esc(p.pmo)) + kv('Project Manager', p.pm ? esc(p.pm) : '') + kv('Tanggal mulai', p.startDate ? esc(p.startDate) : '') + kv('Target selesai', p.endDate ? esc(p.endDate) : '') +
      kv('Status proyek (turunan)', U.lifecycleBadge(s && s.lifecycle)) + kv('STATUS di laporan', U.reportStatusBadge(s && s.statusReport)) +
      kv('Target UAT', sch.uat ? esc(sch.uat.text) + '<div class="comp">' + esc(sch.uat.src) + '</div>' : '') +
      kv('Target Go Live / Release', sch.golive ? esc(sch.golive.text) + '<div class="comp">' + esc(sch.golive.src) + '</div>' : '') +
      (p.testTarget ? kv('Target Test (header)', esc(p.testTarget)) : '') +
      kv('Realisasi UAT', sch.uatActual ? esc(sch.uatActual.text) : sch.uatDoneNoDate ? U.na('Selesai, tanggal tidak tercatat') : '') +
      kv('Realisasi Go Live', sch.goliveActual ? esc(sch.goliveActual.text) : '') +
      kv('Sumber detail', p.detailSource ? 'Laporan ' + esc(m.periodLabel(p.detailSource.period) || p.detailSource.period) + (p.detailSource.page ? ', hal. ' + esc(p.detailSource.page) : '') : '') +
      '</div><div class="big-progress"><div class="bp-label">Progres keseluruhan (Done)</div><div class="num">' + A.fmtPct(d0) + '</div>' +
      '<div class="stack" role="img" aria-label="Komposisi Done ' + d0 + '%, In Progress ' + ip0 + '%, Backlog ' + bl0 + '%"><span style="width:' + d0 + '%;background:' + CH.C.done + '"></span><span style="width:' + ip0 + '%;background:' + CH.C.prog + '"></span><span style="width:' + bl0 + '%;background:' + CH.C.backlog + '"></span></div>' +
      '<div class="legend-inline"><span><i style="background:' + CH.C.done + '"></i>Done ' + A.fmtPct(d0) + '</span><span><i style="background:' + CH.C.prog + '"></i>In Progress ' + A.fmtPct(ip0) + '</span><span><i style="background:' + CH.C.backlog + '"></i>Backlog ' + A.fmtPct(bl0) + '</span></div>' +
      (s && Math.abs(s.sum - 100) > 1.5 ? '<div class="note">Σ komponen di slide = ' + A.fmtPct(s.sum) + ' (bukan 100%), ditampilkan apa adanya.</div>' : '') +
      '<div class="note" style="margin-top:6px"><strong>Catatan terbaru:</strong> ' + (lastNote ? esc(lastNote.text) : 'tidak tersedia') + '</div>' +
      '<div class="note"><strong>Next Action:</strong> ' + (ofType('next').length ? esc(ofType('next')[0].text) + (ofType('next').length > 1 ? ' (+' + (ofType('next').length - 1) + ')' : '') : 'tidak tercatat') + '</div>' +
      '</div></div></div></section>' +

      // B. Riwayat progres
      '<section class="panel"><div class="panel-head"><div><h2>Riwayat progres</h2></div></div>' +
      '<div class="panel-body"><div class="hist-layout"><div class="chart-box"><canvas id="c-hist" aria-label="Riwayat progres per periode"></canvas></div><div class="hist-side" id="hist-side"></div></div></div>' +
      '<div class="table-wrap"><table class="tbl hist-tbl"><thead><tr><th>Periode</th><th class="num">Done</th><th class="num">Perubahan</th><th>Status proyek</th><th>STATUS laporan</th><th>Perubahan yang tercatat</th></tr></thead><tbody>' +
      hist.slice().reverse().filter(r => !r.missing).map(r =>
        '<tr><td class="nowrap"><strong>' + esc(m.periodLabel(r.period)) + '</strong>' + (r.sourcePage ? '<div class="comp">hal. ' + r.sourcePage + '</div>' : '') + '</td>' +
        '<td class="num nowrap"><strong>' + A.fmtPct(r.cur) + '</strong>' + (r.prev != null ? '<div class="comp">sebelumnya ' + A.fmtPct(r.prev) + '</div>' : '') + '</td>' +
        '<td class="num nowrap">' + (r.delta == null ? '<span class="muted">—</span>' : U.deltaCell(r.delta)) + '</td>' +
        '<td class="nowrap">' + U.lifecycleBadge(r.lifecycle) + '</td><td class="nowrap">' + U.reportStatusBadge(r.statusReport) + '</td>' +
        '<td class="explain">' + (r.explain.length ? '<ul class="mini-list">' + r.explain.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : (r.prev == null ? '<span class="muted">Periode pertama yang tercatat</span>' : '<span class="muted">Tidak ada perubahan</span>')) + '</td></tr>').join('') +
      '</tbody></table></div>' + (hist.some(r => r.missing) ? '<div class="footnote">Tidak tercantum di tabel High Level pada: ' + hist.filter(r => r.missing).map(r => esc(m.periodLabel(r.period))).join(', ') + '.</div>' : '') + '</section>' +

      // D. UAT & Go Live
      '<section class="panel"><div class="panel-head"><div><h2>Jadwal UAT dan Go Live</h2></div><div class="actions"><a class="btn small" href="#/schedule">Kalender semua proyek ' + U.icon('arrow-right') + '</a></div></div><div id="uat-body" class="panel-body"></div></section>' +

      // E. Catatan, risiko, tindak lanjut
      '<section class="panel"><div class="panel-head"><div><h2>Catatan, risk, dan tindak lanjut</h2></div></div>' +
      '<div class="panel-body"><div class="notes-grid">' +
      noteCard('Notes Project', ofType('note'), dper, 'tercatat') +
      noteCard('Risk Project', ofType('risk'), dper, 'tercatat', 'recorded', s ? 'STATUS laporan: ' + (s.statusReport || '—') : '') +
      noteCard('Next Action', ofType('next'), dper, 'tercatat') +
      '<div class="note-card analysis span-2" style="grid-column:1/-1"><h4><span class="badge b-analysis">analisis</span> Indikator dari dashboard</h4>' +
      (att.length && att[0].reasons.length ? '<ul class="list-notes">' + att[0].reasons.map(r => '<li><strong>' + esc(r.reason) + '</strong><div class="note">' + esc(r.evidence) + '</div></li>').join('') + '</ul>' : '<div class="note">Tidak ada indikator untuk periode ' + esc(m.periodLabel(snapPer)) + '.</div>') +
      '</div>' +
      '</div></div></section>';

    const sel = U.$('#dper', el);
    if (sel) sel.addEventListener('change', e => { state.detailPeriod = e.target.value; render(el, params); });

    // grafik riwayat: batang bertumpuk Done / In Progress / Backlog per periode
    const labels = m.periods.map(x => x.label);
    const val = k => m.periods.map(x => { const sn = m.snap(pid, x.id); return sn ? (sn[k] || 0) : null; });
    const mk = (label, k, color, lc) => ({ label, data: val(k), backgroundColor: color, borderColor: '#fff', borderWidth: { top: 2 }, borderSkipped: false, maxBarThickness: 46, labelColor: lc });
    CH.make(U.$('#c-hist', el), {
      type: 'bar',
      data: { labels, datasets: [mk('Done', 'done', CH.C.done, '#fff'), mk('In Progress', 'inProgress', CH.C.prog, '#fff'), mk('Backlog', 'backlog', CH.C.backlog, '#1f2937')] },
      options: { interaction: { mode: 'index', intersect: false },
        scales: { x: Object.assign({ stacked: true }, CH.catAxis), y: Object.assign({ stacked: true }, CH.pctAxis(Math.max(100, ...m.periods.map(x => { const sn = m.snap(pid, x.id); return sn ? sn.sum : 0; })))) },
        plugins: { legend: { position: 'bottom' }, valueLabels: { mode: 'bar', skipZero: true, minPx: 16, fmt: v => A.fmtPct(v) },
          tooltip: { callbacks: { label: c => c.dataset.label + ': ' + (c.parsed.y == null ? 'tidak tercantum' : A.fmtPct(c.parsed.y)), footer: items => { const r = hist[items[0].dataIndex]; return r && !r.missing && r.delta != null ? 'Perubahan Done: ' + A.fmtPP(r.delta) : ''; } } } } },
    });
    const okRows = hist.filter(r => !r.missing);
    const side = U.$('#hist-side', el);
    if (okRows.length) {
      const a = okRows[0], b = okRows[okRows.length - 1], d = A.round1(b.cur - a.cur);
      const big = okRows.filter(r => r.delta).sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta))[0];
      let run = 1; for (let k = okRows.length - 1; k > 0; k--) { if (okRows[k].cur === okRows[k - 1].cur) run++; else break; }
      side.innerHTML = '<div class="hs"><div class="hs-l">Done saat ini</div><div class="hs-v">' + A.fmtPct(b.cur) + '</div><div class="hs-s">' + esc(m.periodLabel(b.period)) + '</div></div>' +
        '<div class="hs"><div class="hs-l">Perubahan sejak ' + esc(m.periodLabel(a.period)) + '</div><div class="hs-v">' + U.deltaCell(d) + '</div><div class="hs-s">dari ' + A.fmtPct(a.cur) + '</div></div>' +
        '<div class="hs"><div class="hs-l">Perubahan terbesar</div><div class="hs-v">' + (big ? U.deltaCell(big.delta) : '<span class="muted">—</span>') + '</div><div class="hs-s">' + (big ? esc(m.periodLabel(big.period)) : 'tidak ada perubahan') + '</div></div>' +
        '<div class="hs"><div class="hs-l">Nilai sama berturut-turut</div><div class="hs-v">' + run + ' periode</div><div class="hs-s">hingga ' + esc(m.periodLabel(b.period)) + '</div></div>';
    }

    renderUat(el, m, pid, dper || snapPer, ref);
  }

  function lastSnapPer(m, pid) { for (let i = m.periods.length - 1; i >= 0; i--) if (m.snap(pid, m.periods[i].id)) return m.periods[i].id; return m.periods[m.periods.length - 1].id; }

  function noteCard(title, list, per, tag, cls, foot) {
    return '<div class="note-card ' + (cls || '') + '"><h4>' + esc(title) + ' <span class="badge b-outline plain">' + tag + '</span></h4>' +
      (list.length ? '<ul class="list-notes">' + list.map(n => '<li>' + esc(n.text) + (n.pic ? ' <span class="muted">· PIC: ' + esc(n.pic) + '</span>' : '') + (n.targetText ? ' <span class="muted">· Target: ' + esc(n.targetText) + '</span>' : '') + '</li>').join('') + '</ul>'
        : '<div class="note">' + (per ? 'Tidak tercatat pada laporan periode ini.' : 'Detail proyek tidak tersedia.') + '</div>') +
      (foot ? '<div class="note" style="margin-top:8px">' + esc(foot) + '</div>' : '') + '</div>';
  }

  function renderUat(el, m, pid, per, ref) {
    const ev = A.scheduleEvents(m, [pid], per, ref, state.uatDays).filter(e => !(e.source === 'high-level' && e.duplicateOfMilestone));
    const box = U.$('#uat-body', el);
    if (!ev.length) { box.innerHTML = '<div class="empty">Tidak ada data UAT / CAB / Go Live untuk proyek ini pada periode detail.</div>'; return; }
    const sorted = ev.slice().sort((a, b) => ((a.target && a.target.start) ? a.target.start : 8.64e15) - ((b.target && b.target.start) ? b.target.start : 8.64e15));
    const kindCls = { UAT: 'b-blue', CAB: 'b-analysis', 'Go Live': 'b-green' };
    box.innerHTML = '<div class="table-wrap" style="margin:0 -22px"><table class="tbl sched-tbl"><thead><tr><th class="c-stage">Tahapan</th><th>Nama tahapan</th><th>Target</th><th>Realisasi</th><th class="c-state">Status jadwal</th></tr></thead><tbody>' +
      sorted.map(e => '<tr><td class="c-stage"><span class="badge plain ' + (kindCls[e.kind] || 'b-outline') + '">' + esc(e.kind) + '</span></td><td>' + esc(e.name) + '<div class="comp">' + (e.source === 'milestone' ? 'milestone' : 'tabel High Level') + '</div></td>' +
        '<td class="nowrap">' + esc(e.targetText || '—') + '</td><td class="nowrap">' + (e.actual && e.actual.start ? esc(D.fmtParsed(e.actual)) : '<span class="muted">Belum tercatat</span>') + '</td><td class="c-state">' + U.toneBadge(e.state.tone, e.state.label) + '</td></tr>').join('') +
      '</tbody></table></div>';
  }

  function pickList(m) {
    return '<section class="panel"><div class="panel-head"><h2>Pilih proyek</h2></div><div class="panel-body"><div class="multi">' +
      m.projects.map(p => '<a class="chip-btn" href="#/project/' + encodeURIComponent(p.id) + '">' + esc(p.pmo) + ' ' + esc(p.shortName.slice(0, 40)) + '</a>').join('') + '</div></div></section>';
  }

  root.AsystPages = root.AsystPages || {};
  root.AsystPages.project = { title: 'Detail Proyek', sub: 'Informasi, riwayat, jadwal, risk, dan catatan', render };
})(window);

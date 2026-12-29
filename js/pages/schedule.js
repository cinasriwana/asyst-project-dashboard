/* Jadwal UAT & Go Live — kalender, linimasa, dan tabel semua proyek */
(function (root) {
  'use strict';
  const U = root.AsystUI, A = root.AsystAnalysis, D = root.AsystDates, CH = root.AsystCharts;
  const { esc, state } = U;
  let calMonth = null, kindF = '', stateF = '', view = 'cal';
  let selDay = null, weekAt = null, openKey = null, sheet = false; // kalender: hari terpilih, minggu tampil, kartu terbuka, lembar bulan (HP)
  const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const DOW = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
  const KINDS = ['UAT', 'CAB', 'Go Live'];
  const KIND_IC = { UAT: 'check', CAB: 'user', 'Go Live': 'rocket' };
  const CODES = [['upcoming', 'Akan datang', 'Akan datang / berlangsung', '#0a7cc4'], ['future', 'Terjadwal', 'Terjadwal', '#8fb8e8'], ['passed', 'Target lewat', 'Target lewat, realisasi belum tercatat', '#e07b2a'],
    ['done-actual', 'Terlaksana', 'Terlaksana (realisasi tercatat)', '#5c9e2e'], ['done', 'Selesai', 'Selesai tanpa tanggal realisasi', '#b3d694'], ['nodate', 'Belum bertanggal', 'Belum ada tanggal', '#c3cad5']];
  const kcls = k => 'k-' + k.replace(' ', '');
  const dowOf = d => (d.getUTCDay() + 6) % 7; // Senin = 0
  const addDays = (d, n) => new Date(d.getTime() + n * D.DAY);
  const keyOf = e => [e.projectId, e.kind, e.name, e.targetText].join('|');

  function render(el) {
    const m = state.model, ref = U.ref();
    const ids = U.filteredIds();
    const all = A.scheduleEvents(m, ids, state.period, ref, state.uatDays).filter(e => !(e.source === 'high-level' && e.kind === 'UAT' && e.duplicateOfMilestone));
    const byKind = all.filter(e => !kindF || e.kind === kindF);
    const ev = byKind.filter(e => !stateF || e.state.code === stateF);
    const cnt = c => byKind.filter(e => e.state.code === c).length;
    el.innerHTML = U.datasetBanner() +
      '<section class="sch-bar"><div class="sch-bar-top"><div class="seg" role="group" aria-label="Tampilan">' + [['cal', 'Kalender'], ['tl', 'Linimasa'], ['tbl', 'Tabel']].map(([v, l]) => '<button data-v="' + v + '" data-f="v-' + v + '" aria-pressed="' + (view === v) + '" class="' + (view === v ? 'on' : '') + '">' + l + '</button>').join('') + '</div>' +
      '<div class="kinds" role="group" aria-label="Tahapan">' + KINDS.map(k => '<button class="kind ' + kcls(k) + (kindF === k ? ' on' : '') + '" data-kind="' + k + '" data-f="k-' + k + '" aria-pressed="' + (kindF === k) + '"><i></i>' + k + ' <b>' + all.filter(e => e.kind === k).length + '</b></button>').join('') + '</div>' +
      '<div class="note sch-note">' + all.length + ' jadwal dari ' + ids.length + ' proyek (' + esc(U.filterSummary()) + ') · tanggal acuan ' + esc(D.fmt(ref)) + '</div></div>' +
      '<div class="utabs" role="group" aria-label="Status jadwal"><button data-st="" data-f="s-" aria-pressed="' + !stateF + '" class="' + (stateF ? '' : 'on') + '">Semua <b>' + byKind.length + '</b></button>' +
      CODES.map(([c, short, long]) => '<button data-st="' + c + '" data-f="s-' + c + '" title="' + esc(long) + '" aria-pressed="' + (stateF === c) + '" class="' + (stateF === c ? 'on' : '') + '">' + esc(short) + ' <b>' + cnt(c) + '</b></button>').join('') + '</div></section>' +
      (view === 'cal' ? '<div id="sch-body"></div>' : '<section class="panel"><div class="panel-body" id="sch-body" style="padding-top:20px"></div></section>');
    const go = (sel, fn) => U.$$(sel, el).forEach(b => b.addEventListener('click', () => { fn(b); rerender(el, b.dataset.f); }));
    go('[data-v]', b => { view = b.dataset.v; });
    go('[data-kind]', b => { kindF = kindF === b.dataset.kind ? '' : b.dataset.kind; openKey = null; });
    go('[data-st]', b => { stateF = b.dataset.st; openKey = null; });
    const body = U.$('#sch-body', el);
    if (view === 'cal') renderCal(body, ev, byKind, ref, el);
    else if (view === 'tl') renderTimeline(body, ev, ref);
    else renderTable(body, ev);
  }
  /* Gambar ulang lalu kembalikan fokus keyboard ke tombol yang sama. */
  function rerender(el, f) {
    const x = U.$('.utabs', el), sx = x ? x.scrollLeft : 0;
    render(el);
    const n = U.$('.utabs', el); if (n) n.scrollLeft = sx;
    if (!f) return;
    const t = U.$$('[data-f]', el).find(b => b.dataset.f === f);
    if (t) t.focus({ preventScroll: true });
  }

  function evLabel(e) { const p = state.model.projectById.get(e.projectId); return p.pmo + ' · ' + e.kind + (e.source === 'high-level' ? ' (HL)' : ''); }
  function initials(n) { return n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join(''); }

  /* Penempatan: realisasi harian diutamakan; presisi minggu (≈) di awal minggu; presisi bulan/rentang tidak diberi tanggal. */
  function place(ev) {
    const day = new Map(), loose = [];
    ev.forEach(e => {
      const t = (e.actual && e.actual.start && e.actual.precision === 'day') ? e.actual : e.target;
      if (!t || !t.start) return;
      if (t.precision === 'day' || t.precision === 'week') {
        const k = D.toISO(t.start); if (!day.has(k)) day.set(k, []);
        day.get(k).push(t.precision === 'week' ? Object.assign({ approx: true }, e) : e);
      } else loose.push({ e, start: t.start, end: t.end });
    });
    const inMonth = (y, mo) => {
      const a = D.mk(y, mo, 1), b = D.mk(y, mo + 1, 0), dated = [];
      Array.from(day.keys()).sort().forEach(k => { const d = D.fromISO(k); if (d >= a && d <= b) day.get(k).forEach(e => dated.push({ k, e })); });
      return { dated, loose: loose.filter(x => x.start <= b && x.end >= a).map(x => x.e) };
    };
    return { day, inMonth };
  }
  /* Bulan acuan bila ada jadwal; bila kosong, bulan berjadwal yang paling dekat. */
  function nearestMonth(pl, ref) {
    const y = ref.getUTCFullYear(), mo = ref.getUTCMonth();
    for (let i = 0; i <= 24; i++) for (const s of i ? [i, -i] : [0]) {
      const d = D.mk(y, mo + s, 1), r = pl.inMonth(d.getUTCFullYear(), d.getUTCMonth());
      if (r.dated.length + r.loose.length) return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
    }
    return { y, m: mo };
  }

  function card(e, k, open) {
    const p = state.model.projectById.get(e.projectId), pms = U.projectPMs(e.projectId), id = keyOf(e);
    const when = k ? (e.approx ? '≈ ' : '') + D.fmt(D.fromISO(k)) : 'target ' + (e.targetText || '—');
    return '<article class="ag ' + kcls(e.kind) + (open ? ' open' : '') + '"><button class="ag-b" type="button" data-card="' + esc(id) + '" data-f="c-' + esc(id) + '" aria-expanded="' + open + '">' +
      '<span class="ag-ic">' + U.icon(KIND_IC[e.kind] || 'calendar') + '</span><span class="ag-t"><b>' + esc(p.shortName) + '</b><small>' + esc(p.pmo + ' · ' + e.kind + ' · ' + when) + '</small></span>' +
      '<span class="avs">' + pms.slice(0, 3).map(n => '<i title="' + esc(n) + '">' + esc(initials(n)) + '</i>').join('') + '</span></button>' +
      (open ? '<div class="ag-d"><dl><div><dt>Tahapan</dt><dd>' + esc(e.name) + '</dd></div><div><dt>Target</dt><dd>' + esc(D.fmtParsed(e.target) || e.targetText || '—') + '</dd></div><div><dt>Realisasi</dt><dd>' + (e.actual && e.actual.start ? esc(D.fmtParsed(e.actual)) : 'Belum tercatat') + '</dd></div><div><dt>PM</dt><dd>' + esc(pms.join(', ') || 'Belum tersedia') + '</dd></div></dl>' +
        '<p>' + esc(e.state.label) + '</p><a href="#/project/' + encodeURIComponent(e.projectId) + '">Buka detail proyek ' + U.icon('arrow-right') + '</a></div>' : '') + '</article>';
  }

  function renderCal(body, ev, byKind, ref, el) {
    const pl = place(ev), refK = D.toISO(ref);
    if (!calMonth) calMonth = nearestMonth(pl, ref);
    const { y, m: mo } = calMonth, mName = MONTHS[mo] + ' ' + y;
    const cur = pl.inMonth(y, mo);
    const isRefMonth = y === ref.getUTCFullYear() && mo === ref.getUTCMonth();
    // Minggu yang tampil: pilihan pengguna → hari terpilih → tanggal acuan → jadwal pertama → awal bulan
    const anchor = weekAt || selDay || (isRefMonth ? refK : cur.dated.length ? cur.dated[0].k : D.toISO(D.mk(y, mo, 1)));
    const ws = addDays(D.fromISO(anchor), -dowOf(D.fromISO(anchor)));
    const week = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
    const dated = selDay ? (pl.day.get(selDay) || []).map(e => ({ k: selDay, e })) : cur.dated;
    const first = dated[0] ? dated[0].e : cur.loose[0];
    const openId = openKey == null ? (first ? keyOf(first) : '') : openKey;
    let used = false; // hanya satu kartu terbuka walau ada jadwal kembar
    const cards = list => list.map(({ e, k }) => { const o = !used && keyOf(e) === openId; if (o) used = true; return card(e, k, o); }).join('');
    const dayLong = k => { const d = D.fromISO(k); return DOW[dowOf(d)] + ', ' + D.fmt(d); };

    const start = addDays(D.mk(y, mo, 1), -dowOf(D.mk(y, mo, 1)));
    const nCells = Math.ceil((dowOf(D.mk(y, mo, 1)) + D.mk(y, mo + 1, 0).getUTCDate()) / 7) * 7;
    const tabDay = selDay && D.fromISO(selDay).getUTCMonth() === mo && D.fromISO(selDay).getUTCFullYear() === y ? selDay : isRefMonth ? refK : D.toISO(D.mk(y, mo, 1));
    const cells = Array.from({ length: nCells }, (_, i) => {
      const d = addDays(start, i), k = D.toISO(d), l = pl.day.get(k) || [];
      const cls = ['cd', d.getUTCMonth() !== mo ? 'out' : '', i % 7 > 4 ? 'we' : '', k === refK ? 'today' : '', k === selDay ? 'sel' : '', l.length ? 'has' : ''].filter(Boolean).join(' ');
      return '<button type="button" class="' + cls + '" data-day="' + k + '" data-f="d-' + k + '" tabindex="' + (k === tabDay ? 0 : -1) + '" aria-pressed="' + (k === selDay) + '" aria-label="' + esc(dayLong(k) + (l.length ? ', ' + l.length + ' jadwal' : ', tidak ada jadwal') + (k === refK ? ', tanggal acuan' : '')) + '"' + (l.length ? ' title="' + esc(l.map(evLabel).join('\n')) + '"' : '') + '><span>' + d.getUTCDate() + '</span><em>' + l.slice(0, 3).map(e => '<i class="' + kcls(e.kind) + '"></i>').join('') + '</em></button>';
    }).join('');

    const totals = MONTHS.map((_, i) => { const r = pl.inMonth(y, i); return r.dated.length + r.loose.length; });
    const mx = Math.max(1, ...totals);
    const total = byKind.length;

    body.innerHTML =
      '<section class="years" aria-label="Pilih bulan"><button class="icon-btn" type="button" data-yr="-1" data-f="y-1" aria-label="Tahun sebelumnya">' + U.icon('chevron-left') + '</button><strong>' + y + '</strong><button class="icon-btn" type="button" data-yr="1" data-f="y1" aria-label="Tahun berikutnya">' + U.icon('chevron-right') + '</button>' +
        '<div class="mstrip">' + totals.map((n, i) => '<button type="button" data-mo="' + i + '" data-f="m-' + i + '" class="' + (i === mo ? 'on' : '') + '" aria-pressed="' + (i === mo) + '" aria-label="' + MONTHS[i] + ', ' + n + ' jadwal" style="--v:' + (n / mx).toFixed(2) + '"><span>' + D.MONTH_LABEL[i] + '</span><b>' + (n || '–') + '</b></button>').join('') + '</div></section>' +
      '<div class="sch-grid"><div class="sch-l">' +
        '<section class="panel sch-ag"><div class="sch-h"><div><h2>Agenda</h2><div class="note">' + esc(selDay ? dayLong(selDay) : mName) + ' · ' + (dated.length + cur.loose.length) + ' jadwal</div></div>' +
          (selDay ? '<button class="btn small" type="button" id="clr" data-f="clr">Lihat sebulan</button>' : '') + '<button class="btn small date-btn" type="button" id="sheet-open" data-f="sheet">' + U.icon('calendar') + ' Pilih tanggal</button></div>' +
          '<div class="ag-list">' + (dated.length ? cards(dated) : selDay ? '<div class="ag-empty">Tidak ada jadwal pada tanggal ini.</div>' : '') +
          (cur.loose.length ? '<h3 class="ag-sub">Target sepanjang ' + esc(mName) + ' <span>tanpa tanggal pasti</span></h3>' + cards(cur.loose.map(e => ({ e, k: null }))) : '') +
          (!dated.length && !cur.loose.length && !selDay ? '<div class="ag-empty">Tidak ada jadwal di ' + esc(mName) + ' untuk filter ini.' + (ev.some(e => e.target && e.target.start) ? '<br><button class="btn small" type="button" id="near">Ke bulan berjadwal terdekat</button>' : '<br>Laporan ' + esc(state.model.periodLabel(state.period)) + ' tidak mencantumkan tanggal yang cocok. Coba ubah filter atau periode laporan.') + '</div>' : '') + '</div></section>' +
      '</div><div class="sch-r">' +
        '<section class="week" aria-label="Minggu"><div class="sch-h"><h2>Mingguan</h2><div class="wk-nav"><button class="icon-btn" type="button" data-wk="-7" data-f="w-" aria-label="Minggu sebelumnya">' + U.icon('chevron-left') + '</button><span>' + esc(D.fmt(week[0]).replace(/ \d{4}$/, '') + ' – ' + D.fmt(week[6])) + '</span><button class="icon-btn" type="button" data-wk="7" data-f="w+" aria-label="Minggu berikutnya">' + U.icon('chevron-right') + '</button></div></div>' +
          '<div class="wk">' + week.map((d, i) => { const k = D.toISO(d), l = pl.day.get(k) || [];
            return '<button type="button" class="wd' + (k === selDay ? ' sel' : '') + (k === refK ? ' today' : '') + '" data-day="' + k + '" data-f="wd-' + k + '" aria-pressed="' + (k === selDay) + '"><span class="wd-h"><small>' + DOW[i] + '</small><b>' + d.getUTCDate() + '</b></span>' +
              (l.length ? l.slice(0, 3).map(e => '<span class="wd-e ' + kcls(e.kind) + '" title="' + esc(evLabel(e)) + '">' + (e.approx ? '≈ ' : '') + esc(e.kind) + '<small>' + esc(state.model.projectById.get(e.projectId).pmo) + '</small></span>').join('') + (l.length > 3 ? '<span class="wd-n">+' + (l.length - 3) + ' lagi</span>' : '') : '<span class="wd-n">–</span>') + '</button>'; }).join('') + '</div></section>' +
        '<div class="sch-two"><div class="sheet-back' + (sheet ? ' open' : '') + '" id="sheet-back"></div><section class="panel month' + (sheet ? ' open' : '') + '" aria-label="Kalender ' + esc(mName) + '"><div class="sch-h"><h2>' + esc(mName) + '</h2><div class="wk-nav"><button class="btn small" type="button" id="ctoday" data-f="today">Tanggal acuan</button><button class="icon-btn" type="button" data-mv="-1" data-f="mv-" aria-label="Bulan sebelumnya">' + U.icon('chevron-left') + '</button><button class="icon-btn" type="button" data-mv="1" data-f="mv+" aria-label="Bulan berikutnya">' + U.icon('chevron-right') + '</button></div></div>' +
          '<div class="cg-dow">' + DOW.map(d => '<span>' + d + '</span>').join('') + '</div><div class="cg" id="cg">' + cells + '</div></section>' +
        '<section class="panel donut"><div class="sch-h"><h2>Status seluruh jadwal</h2></div>' + (total ? '<div class="donut-b"><div class="donut-c"><canvas id="c-sched" aria-label="Donut status jadwal"></canvas><div class="donut-n"><b data-roll="sch-total">' + total + '</b><span>jadwal</span></div></div>' +
          '<div class="donut-l">' + CODES.map(([c, , long, col]) => { const n = byKind.filter(e => e.state.code === c).length; return n ? '<button type="button" data-dn="' + c + '" data-f="dn-' + c + '" class="' + (stateF === c ? 'on' : '') + '" aria-pressed="' + (stateF === c) + '"><i style="background:' + col + '"></i><span>' + esc(long) + '</span><b>' + n + '</b></button>' : ''; }).join('') + '</div></div>' : '<div class="ag-empty">Tidak ada jadwal.</div>') + '</section></div>' +
      '</div></div>' +
      (Array.from(pl.day.values()).some(l => l.some(e => e.approx)) ? '<div class="cal-week-note">≈ target hanya menyebut minggu, ditempatkan di awal minggu.</div>' : '');

    const strip = U.$('.mstrip', body), act = U.$('.mstrip .on', body);
    if (strip && act) strip.scrollLeft = act.offsetLeft - strip.offsetLeft - (strip.clientWidth - act.offsetWidth) / 2;

    const on = (sel, fn) => U.$$(sel, body).forEach(b => b.addEventListener('click', () => { fn(b); rerender(el, b.dataset.f); }));
    const move = (yy, mm) => { const d = D.mk(yy, mm, 1); calMonth = { y: d.getUTCFullYear(), m: d.getUTCMonth() }; selDay = null; weekAt = null; openKey = null; };
    const pick = k => { const d = D.fromISO(k); selDay = selDay === k ? null : k; weekAt = k; openKey = null; sheet = false; calMonth = { y: d.getUTCFullYear(), m: d.getUTCMonth() }; };
    on('[data-yr]', b => move(y + +b.dataset.yr, mo));
    on('[data-mo]', b => move(y, +b.dataset.mo));
    on('[data-mv]', b => move(y, mo + +b.dataset.mv));
    on('[data-day]', b => pick(b.dataset.day));
    on('[data-wk]', b => { const d = addDays(ws, +b.dataset.wk); weekAt = D.toISO(d); const mid = addDays(d, 3); if (mid.getUTCMonth() !== mo || mid.getUTCFullYear() !== y) { calMonth = { y: mid.getUTCFullYear(), m: mid.getUTCMonth() }; openKey = null; } if (selDay) { selDay = null; openKey = null; } });
    on('[data-card]', b => { openKey = b.getAttribute('aria-expanded') === 'true' ? '' : b.dataset.card; });
    on('[data-dn]', b => { stateF = stateF === b.dataset.dn ? '' : b.dataset.dn; openKey = null; });
    on('#clr', () => { selDay = null; openKey = null; });
    on('#near', () => { calMonth = nearestMonth(pl, D.mk(y, mo, 1)); weekAt = null; });
    on('#ctoday', () => { calMonth = { y: ref.getUTCFullYear(), m: ref.getUTCMonth() }; selDay = refK; weekAt = null; openKey = null; });
    // Lembar bulan di HP: cukup ganti kelas agar gerak naik-turunnya mulus.
    const setSheet = v => { sheet = v; U.$('.month', body).classList.toggle('open', v); U.$('#sheet-back', body).classList.toggle('open', v); };
    U.$('#sheet-open', body).addEventListener('click', () => { setSheet(true); const c = U.$('.cd[tabindex="0"]', body); if (c) c.focus({ preventScroll: true }); });
    U.$('#sheet-back', body).addEventListener('click', () => setSheet(false));
    U.$('.month', body).addEventListener('keydown', e => {
      if (e.key === 'Escape' && sheet) { e.stopPropagation(); setSheet(false); U.$('#sheet-open', body).focus(); return; }
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], c = e.target.closest('.cd');
      if (!step || !c) return;
      e.preventDefault();
      const d = addDays(D.fromISO(c.dataset.day), step), k = D.toISO(d);
      if (d.getUTCMonth() !== mo || d.getUTCFullYear() !== y) { move(d.getUTCFullYear(), d.getUTCMonth()); render(el); }
      const t = U.$('#cg [data-day="' + k + '"]', el); if (t) { U.$$('#cg .cd', el).forEach(x => { x.tabIndex = -1; }); t.tabIndex = 0; t.focus(); }
    });
    if (total) {
      const used2 = CODES.map(c => ({ c, n: byKind.filter(e => e.state.code === c[0]).length })).filter(x => x.n);
      CH.make(U.$('#c-sched', body), { type: 'doughnut',
        data: { labels: used2.map(x => x.c[2]), datasets: [{ data: used2.map(x => x.n), backgroundColor: used2.map(x => x.c[3]), borderColor: '#fff', borderWidth: 3, borderRadius: 6, hoverOffset: 6, offset: used2.map(x => x.c[0] === stateF ? 8 : 0) }] },
        options: { cutout: '66%', layout: { padding: 8 }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ' ' + c.parsed + ' jadwal (' + Math.round(c.parsed / total * 100) + '%)' } } },
          onClick: (e, a) => { if (!a.length) return; const c = used2[a[0].index].c[0]; stateF = stateF === c ? '' : c; openKey = null; rerender(el); },
          onHover: (e, a) => { e.native.target.style.cursor = a.length ? 'pointer' : 'default'; } } });
    }
  }

  function renderTimeline(body, ev, ref) {
    const dated = ev.filter(e => e.target && e.target.start).sort((a, b) => a.target.start - b.target.start);
    const upcoming = stateF ? dated : dated.filter(e => D.diffDays(e.target.end, ref) >= 0 && !/^done/.test(e.state.code));
    const nodate = ev.filter(e => !e.target || !e.target.start);
    const item = e => '<div class="tl-item ' + e.state.tone + '"><div class="tl-title">' + U.projLink(e.projectId) + '</div><div class="tl-meta"><strong>' + esc(e.kind) + '</strong> · ' + esc(e.name) + ' · target ' + esc(D.fmtParsed(e.target)) + '</div><div class="tl-meta">' + U.toneBadge(e.state.tone, e.state.label) + '</div></div>';
    body.innerHTML = '<div class="grid-2"><div><h3 style="font-size:14px;margin-bottom:10px">' + (stateF ? 'Jadwal: ' + esc(CODES.find(c => c[0] === stateF)[2]) : 'Akan datang (mulai ' + esc(D.fmt(ref)) + ')') + '</h3>' + (upcoming.length ? '<div class="timeline">' + upcoming.map(item).join('') + '</div>' : '<div class="empty">Tidak ada jadwal mendatang.</div>') + '</div>' +
      '<div><h3 style="font-size:14px;margin-bottom:10px">Belum memiliki tanggal (TBC/TBD/–)</h3>' + (nodate.length ? '<div class="timeline">' + nodate.map(e => '<div class="tl-item"><div class="tl-title">' + U.projLink(e.projectId) + '</div><div class="tl-meta">' + esc(e.kind) + ' · ' + esc(e.name) + ' · "' + esc(e.targetText || '—') + '"</div></div>').join('') + '</div>' : '<div class="empty">—</div>') + '</div></div>';
  }

  function renderTable(body, ev) {
    const sorted = ev.slice().sort((a, b) => ((a.target && a.target.start) || 8.64e15) - ((b.target && b.target.start) || 8.64e15));
    const kindCls = { UAT: 'b-blue', CAB: 'b-analysis', 'Go Live': 'b-green' };
    body.innerHTML = '<div class="table-wrap" style="margin:0 -22px"><table class="tbl sched-tbl fixed"><colgroup><col style="width:27%"><col style="width:15%"><col style="width:12%"><col style="width:11%"><col style="width:14%"><col style="width:21%"></colgroup><thead><tr><th class="c-proj">Nama proyek</th><th class="c-stage">Tahapan</th><th>Target</th><th>Realisasi</th><th>Progres</th><th class="c-state">Status jadwal</th></tr></thead><tbody>' +
      sorted.map(e => '<tr><td class="c-proj">' + U.projLink(e.projectId) + '<div class="comp">' + (e.source === 'milestone' ? 'Sumber: milestone' : 'Sumber: tabel High Level') + '</div></td>' +
        '<td class="c-stage"><span class="badge plain ' + (kindCls[e.kind] || 'b-outline') + '">' + esc(e.kind) + '</span><div class="comp" title="' + esc(e.name) + '">' + esc(e.name.length > 34 ? e.name.slice(0, 33) + '…' : e.name) + '</div></td>' +
        '<td class="nowrap">' + esc(e.targetText || '—') + (e.target && e.target.start && e.target.precision !== 'day' ? '<div class="comp">' + esc(D.fmtParsed(e.target)) + '</div>' : '') + '</td>' +
        '<td class="nowrap">' + (e.actual && e.actual.start ? esc(D.fmtParsed(e.actual)) : '<span class="muted">Belum tercatat</span>') + '</td>' +
        '<td style="min-width:130px">' + (e.progress == null ? '<span class="muted">—</span>' : U.miniBar(e.progress)) + '</td>' +
        '<td class="c-state">' + U.toneBadge(e.state.tone, e.state.label) + '</td></tr>').join('') +
      '</tbody></table></div>';
  }

  root.AsystPages = root.AsystPages || {};
  root.AsystPages.schedule = { title: 'Jadwal UAT & Go Live', sub: 'Kalender dan linimasa pengujian & rilis', render, reset: () => { calMonth = null; kindF = ''; stateF = ''; view = 'cal'; selDay = null; weekAt = null; openKey = null; sheet = false; } };
})(window);

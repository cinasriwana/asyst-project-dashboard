/* Halaman "Tambah Laporan" — unggah PDF Weekly Report baru → tinjau → simpan */
(function (root) {
  'use strict';
  const U = root.AsystUI, P = root.AsystPdfImport, S = root.AsystStore, A = root.AsystAnalysis;
  const { esc, state } = U;
  let jobs = [];      // { file, status:'reading'|'done'|'error', progress, ex, periodId, periodLabel, includeDetails, confirmReplace }
  let saved = [];     // daftar periode tambahan tersimpan
  let msg = null;

  let busy = false;
  async function refreshSaved() {
    const session = seq;
    const rows = await S.list();
    if (session === seq) saved = rows;
  }

  async function perform(el, action) {
    if (busy) { U.toast('Tunggu proses sebelumnya selesai.', 'info'); return; }
    busy = true;
    try {
      await action();
    } catch (e) {
      if (el.isConnected) U.toast(e.message, 'error');
    } finally {
      busy = false;
    }
  }

  function render(el) {
    const m = state.model;
    const isReport = state.datasetKey === 'report';
    el.innerHTML =
      (!isReport ? '<div class="banner warn">' + U.icon('warn') + '<div>Anda sedang melihat <strong>' + (state.datasetKey === 'demo' ? 'data ilustrasi' : 'data impor') + '</strong>. Laporan yang ditambahkan akan masuk ke data laporan ASYST. <button class="btn small" id="toReport">Beralih ke data laporan</button></div></div>' : '') +
      (msg ? '<div class="banner ' + (msg.ok ? 'success' : 'warn') + '">' + U.icon(msg.ok ? 'check' : 'warn') + '<div>' + msg.html + '</div></div>' : '') +
      '<section class="panel hero-upload"><div class="panel-body">' +
      '<div class="steps"><div class="step"><span class="num">1</span><div><strong>Unggah PDF</strong></div></div>' +
      '<div class="step"><span class="num">2</span><div><strong>Periksa hasil baca</strong></div></div>' +
      '<div class="step"><span class="num">3</span><div><strong>Simpan</strong></div></div></div>' +
      '<label class="dropzone big" id="dz"><input type="file" id="fi" multiple accept="application/pdf,.pdf" hidden>' +
      '<div class="dz-icon">' + U.icon('upload') + '</div><div class="dz-title">Seret file PDF laporan ke sini</div><div class="muted">atau <span class="link">pilih file</span> · bisa beberapa file sekaligus · maksimal 10 MB per PDF · unggahan dimulai setelah Anda memilih Simpan</div></label>' +
      '</div></section>' +
      jobs.map((j, i) => jobCard(j, i, m)).join('') +
      savedPanel(m) +
      '<section class="panel"><div class="panel-head"><div><h2>Bagaimana cara kerjanya?</h2></div></div><div class="panel-body"><div class="grid-2 howto">' +
      '<div><h4>Yang dibaca otomatis</h4><ul class="list-notes"><li><strong>Tabel High Level Update</strong> — Backlog / In Progress / Done (dibaca dari warna label), STATUS, UAT DATE, PLAN RELEASE. Hanya nomor PMO dengan Customer=ASYST pada master Excel yang diterima; baris Garuda / Garuda Group / Non Garuda diabaikan.</li>' +
      '<li><strong>Slide detail proyek ASYST</strong> — tabel Deliverable/Milestone, Catatan, Next Actions, Risk. Data detail yang tidak dapat dibaca otomatis akan ditandai dan perlu diverifikasi.</li></ul></div>' +
      '<div><h4>Yang tetap perlu dicek</h4><ul class="list-notes"><li>Slide berupa <strong>gambar/screenshot</strong> (mis. kurva-S, gantt) tidak bisa dibaca — akan ditandai.</li><li>Tanggal <strong>realisasi</strong> hanya diambil bila tertulis jelas di catatan (mis. "UAT [Done, 11 Sept 26]").</li>' +
      '<li>Data laporan tersedia bagi Viewer setelah disimpan. Hanya Project Officer yang dapat mengunduh PDF asli.</li></ul></div></div></div></section>';
    bind(el);
  }

  function jobCard(j, i, m) {
    if (j.status === 'reading') return '<section class="panel"><div class="panel-body"><div class="flex"><strong>' + esc(j.file.name) + '</strong><span class="muted">membaca halaman ' + (j.progress || 0) + ' dari ' + (j.total || '…') + '</span></div><div class="track-lg"><span style="width:' + (j.total ? Math.round(j.progress / j.total * 100) : 5) + '%"></span></div></div></section>';
    if (j.status === 'error') return '<section class="panel"><div class="panel-body"><div class="banner warn">' + U.icon('warn') + '<div><strong>' + esc(j.file.name) + '</strong> gagal dibaca: ' + esc(j.error) + '</div></div><button class="btn small" data-act="drop" data-i="' + i + '">Tutup</button></div></section>';
    if (j.status === 'saved') return '';
    if (j.status === 'saving') return '<div class="banner">Menyimpan ' + esc(j.periodLabel) + '…</div>';
    const ex = j.ex;
    const exists = state.datasets.reportBase.periods.some(p => p.id === j.periodId) || saved.some(r => r.id === j.periodId);
    const prevPer = m.periods.filter(p => p.id < j.periodId).pop();
    const hl = ex.highLevel;
    const newProjects = hl.filter(r => !m.projectById.has(r.projectId));
    const notInNew = prevPer ? m.snapshots.filter(s => s.period === prevPer.id && !hl.some(r => r.projectId === s.projectId)).map(s => s.projectId) : [];
    const detOk = ex.details.filter(d => !d.imageOnly);
    const msN = detOk.reduce((a, d) => a + d.milestones.length, 0), notesN = detOk.reduce((a, d) => a + d.notes.length, 0);
    const changes = hl.map(r => {
      const prev = prevPer ? m.snap(r.projectId, prevPer.id) : null;
      return { r, prev: prev ? (prev.done || 0) : null, cur: r.done || 0, d: prev ? A.round1((r.done || 0) - (prev.done || 0)) : null, prevStatus: prev && prev.statusReport };
    }).sort((a, b) => Math.abs(b.d || 0) - Math.abs(a.d || 0));
    const perOpts = buildPeriodOptions(j.periodId);
    return '<section class="panel job" data-i="' + i + '"><div class="panel-head"><div><div class="eyebrow">Hasil baca · ' + esc(ex.sourceFile) + ' · ' + ex.pages + ' halaman</div><h2>Laporan ' + esc(j.periodLabel) + '</h2></div>' +
      '<div class="actions"><label class="field"><span>Periode laporan</span><select data-act="period" data-i="' + i + '">' + perOpts + '</select></label></div></div>' +
      '<div class="panel-body stack-v">' +
      (j.periodNote ? '<div class="banner warn">' + U.icon('warn') + '<div>' + esc(j.periodNote) + '</div></div>' : '') +
      (exists ? '<div class="banner warn">' + U.icon('warn') + '<div>Periode <strong>' + esc(j.periodLabel) + '</strong> sudah ada di dashboard. Menyimpan akan <strong>mengganti</strong> data periode tersebut' + (m.autoPeriods.has(j.periodId) ? '' : ' (termasuk transkripsi manual yang lebih lengkap)') + '. <label class="flex" style="margin-top:6px"><input type="checkbox" data-act="confirm" data-i="' + i + '"' + (j.confirmReplace ? ' checked' : '') + '> Ya, ganti data periode ini</label></div></div>' : '') +
      '<div class="mini-stats">' +
      stat(hl.length, 'proyek ASYST di tabel High Level') + stat(newProjects.length, 'proyek baru') + stat(detOk.length, 'slide detail terbaca') + stat(msN, 'milestone') + stat(notesN, 'catatan / next action / risk') + stat(ex.imagePages.length, 'slide gambar (tidak terbaca)') +
      '</div>' +
      (newProjects.length ? '<div><h4 class="sub">Proyek ASYST baru</h4><div class="table-wrap"><table class="tbl compact"><thead><tr><th>Proyek</th><th>Progres</th><th>Grup</th></tr></thead><tbody>' +
        newProjects.map(r => '<tr><td><span class="proj-pmo">PMO ' + esc(r.pmo) + '</span> ' + esc(r.shortName) + '</td><td>' + A.fmtPct(r.done || 0) + '</td><td><span class="badge b-blue">ASYST Internal</span></td></tr>').join('') + '</tbody></table></div></div>' : '') +
      (notInNew.length ? '<div class="note">Tidak tercantum lagi dibanding ' + esc(prevPer.label) + ': ' + notInNew.map(id => esc((m.projectById.get(id) || {}).pmo || id)).join(', ') + ' (riwayat lama tetap tersimpan).</div>' : '') +
      '<details class="chart-table" open><summary>Pratinjau perubahan progres' + (prevPer ? ' dibanding ' + esc(prevPer.label) : '') + ' (' + changes.length + ' proyek)</summary><div class="table-wrap" style="max-height:360px;margin-top:8px"><table class="tbl compact"><thead><tr><th>Proyek</th><th class="num">Sebelumnya</th><th class="num">Baru</th><th class="num">Perubahan</th><th>Backlog / IP / Done</th><th>STATUS</th><th>UAT DATE</th><th>PLAN RELEASE</th><th class="num">Hal.</th></tr></thead><tbody>' +
      changes.map(c => '<tr><td><span class="proj-pmo">PMO ' + esc(c.r.pmo) + '</span> ' + esc(c.r.shortName.slice(0, 48)) + (m.projectById.has(c.r.projectId) ? '' : ' <span class="badge b-blue plain">baru</span>') + '</td><td class="num">' + (c.prev == null ? '–' : A.fmtPct(c.prev)) + '</td><td class="num"><strong>' + A.fmtPct(c.cur) + '</strong></td><td class="num">' + U.deltaCell(c.d) + '</td><td>' + [c.r.backlog, c.r.inProgress, c.r.done].map(v => v == null ? '–' : v + '%').join(' / ') + '</td><td>' + esc(root.AsystModel.normalizeStatus(c.r.status) || '—') + '</td><td>' + esc(c.r.uatDate || '—') + '</td><td>' + esc(c.r.planRelease || '—') + '</td><td class="num">' + c.r.page + '</td></tr>').join('') +
      '</tbody></table></div></details>' +
      '<details class="chart-table"><summary>Pratinjau detail per proyek (' + ex.details.length + ')</summary><div class="table-wrap" style="max-height:320px;margin-top:8px"><table class="tbl compact"><thead><tr><th>Proyek</th><th>PM</th><th class="num">Milestone</th><th class="num">Catatan</th><th>Hal.</th><th>Keterangan</th></tr></thead><tbody>' +
      ex.details.map(d => '<tr><td><span class="proj-pmo">' + esc(d.projectId) + '</span> ' + esc(d.title.slice(0, 60)) + '</td><td>' + esc((root.asystCanonicalPMs(d.pm || '')).join(' & ') || '—') + '</td><td class="num">' + d.milestones.length + '</td><td class="num">' + d.notes.length + '</td><td>' + d.pages.join(', ') + '</td><td>' + (d.imageOnly ? '<span class="badge b-yellow">slide gambar</span>' : d.hasTable ? '' : '<span class="muted">tanpa tabel</span>') + '</td></tr>').join('') +
      '</tbody></table></div></details>' +
      (ex.warnings.length ? '<details class="chart-table"><summary>Catatan pembacaan (' + ex.warnings.length + ')</summary><ul class="list-notes" style="margin-top:8px">' + ex.warnings.map(w => '<li>' + esc(w) + '</li>').join('') + '</ul></details>' : '') +
      '<label class="flex"><input type="checkbox" data-act="details" data-i="' + i + '"' + (j.includeDetails ? ' checked' : '') + '> Sertakan detail milestone, catatan, risk & next action (dibaca otomatis — tandai "otomatis" di dashboard)</label>' +
      '<div class="flex"><button class="btn primary lg" data-act="save" data-i="' + i + '"' + ((!hl.length && !ex.details.length) ||(exists && !j.confirmReplace)? ' disabled': '') + '>' + U.icon('check') + ' Simpan ke dashboard</button><button class="btn" data-act="drop" data-i="' + i + '">Batal</button></div>' +
      '</div></section>';
  }
  const stat = (n, l) => '<div class="ms"><div class="v">' + n + '</div><div class="l">' + esc(l) + '</div></div>';
  function buildPeriodOptions(sel) {
    const startYear = 2026;
    const startMonth = 8;

    const selected = String(sel || '');
    const match = /^(\d{4})-(\d{2})-W([1-5])$/.exec(selected);

    // A failed filename detection must not prevent choosing a later month.
    const now = new Date();
    const endYear = Math.max(startYear, now.getFullYear(), match ? Number(match[1]) : 0);
    const endMonth = 12;

    const options = [];

    let year = startYear;
    let month = startMonth;

    while (
      year < endYear ||
      (year === endYear && month <= endMonth)
    ) {
      for (let week = 1; week <= 5; week++) {
        const id =
          year + '-' +
          String(month).padStart(2, '0') +
          '-W' + week;

        options.push(id);
      }

      month++;

      if (month > 12) {
        month = 1;
        year++;
      }
    }

    if (selected && !options.includes(selected)) {
      options.push(selected);
    }

    return options.map(id =>
      '<option value="' + id + '"' +
      (id === selected ? ' selected' : '') +
      '>' +
      esc(root.AsystImporter.periodLabel(id)) +
      '</option>'
    ).join('');
  }

  function savedPanel(m) {
    const singleFile = !!root.__ASYST_SOURCE_HTML;
    return '<section class="panel"><div class="panel-head"><div><h2>Laporan tambahan</h2></div>' +
      '<div class="actions">' + (singleFile ? '<button class="btn primary" id="dlHtml">' + U.icon('download') + ' Unduh dashboard terbaru (1 file)</button>' : '') +
      '<button class="btn" id="dlJs">' + U.icon('download') + ' Unduh berkas data (asyst-data.js)</button><button class="btn" id="dlXlsx">Unduh Excel</button></div></div>' +
      (saved.length ? '<div class="table-wrap"><table class="tbl compact"><thead><tr><th>Periode</th><th>Berkas sumber</th><th class="num">Proyek</th><th class="num">Milestone</th><th>Ditambahkan</th><th></th></tr></thead><tbody>' +
        saved.map(r => '<tr><td><strong>' + esc(r.period.label) + '</strong>' + (r.replacesBase ? ' <span class="badge b-yellow plain">mengganti data bawaan</span>' : '') + '</td><td>' + esc(r.period.sourceFile) + '</td><td class="num">' + r.snapshots.length + '</td><td class="num">' + r.milestones.length + '</td><td>' + esc(new Date(r.addedAt).toLocaleString('id-ID')) + '</td><td>' + (r.localOnly ? '<span class="badge b-yellow">Lokal</span> ' : '<button class="btn small" data-pdf="' + esc(r.id) + '">Unduh PDF</button> ') + '<button class="btn small danger" data-del="' + esc(r.id) + '">Hapus</button></td></tr>').join('') + '</tbody></table></div>'
        : '<div class="empty">Belum ada laporan tambahan.</div>') +
      '<div class="footnote">Laporan bersama tersimpan di Supabase. Untuk membagikan laporan berlabel Lokal, pilih kembali PDF asli lalu simpan pada periode yang sama.</div></section>';
  }

  function bind(el) {
    const tr = U.$('#toReport', el); if (tr) tr.addEventListener('click', () => { U.loadDataset('report'); root.AsystApp.refresh(); });
    const fi = U.$('#fi', el), dz = U.$('#dz', el);
    fi.addEventListener('change', () => { handle(fi.files, el); fi.value = ''; });
    dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('drag'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
    dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('drag'); handle(e.dataTransfer.files, el); });
    U.$$('[data-act]', el).forEach(b => {
      const j = jobs[+b.dataset.i], act = b.dataset.act;
      const ev = b.tagName === 'BUTTON' ? 'click' : 'change';
      b.addEventListener(ev, () => {
        if (act === 'drop') { jobs.splice(+b.dataset.i, 1); render(el); }
        else if (act === 'period') { j.confirmReplace = false; j.periodId = b.value; j.periodLabel = root.AsystImporter.periodLabel(b.value); j.periodNote = null; render(el); }
        else if (act === 'confirm') { j.confirmReplace = b.checked; j.confirmedPath = saved.find(r => r.id === j.periodId)?.storagePath; render(el); }
        else if (act === 'details') { j.includeDetails = b.checked; }
        else if (act === 'save') perform(el, async () => {
          j.status = 'saving';
          render(el);
          try {
            await save(j, el);
          } finally {
            if (j.status === 'saving' && jobs.includes(j)) {
              j.status = 'done';
              if (el.isConnected && location.hash.startsWith('#/add')) render(el);
            }
          }
        });
      });
    });
    U.$$('[data-pdf]', el).forEach(b => b.addEventListener('click', () => {
      perform(el, () => S.download(saved.find(r => r.id === b.dataset.pdf)));
    }));
    U.$$('[data-del]', el).forEach(b => b.addEventListener('click', () => perform(el, async () => {
      if (!allowed('report:delete', el)) return;
      const rec = saved.find(r => r.id === b.dataset.del);
      const message = rec.localOnly ? 'Hapus laporan lokal dari perangkat ini?' :
        'PDF asli dan data laporan ini akan dihapus dari penyimpanan bersama untuk semua pengguna.';
      if (!await U.confirmDialog({ title: 'Hapus laporan ' + rec.period.label + '?', message, confirmText: 'Hapus laporan', tone: 'danger', icon: 'trash' })) return;
      await S.remove(rec);
      msg = { ok: true, html: 'Laporan ' + esc(rec.period.label) + ' dihapus.' };
      await root.AsystApp.reloadReport();
    })));
    const dj = U.$('#dlJs', el); if (dj) dj.addEventListener('click', downloadDataJs);
    const dx = U.$('#dlXlsx', el); if (dx) dx.addEventListener('click', downloadXlsx);
    const dh = U.$('#dlHtml', el); if (dh) dh.addEventListener('click', downloadHtml);
  }

  /* Validasi hak akses di setiap aksi (bukan hanya menyembunyikan menu). Mengembalikan false bila ditolak. */
  function allowed(perm, el) {
    try { root.ASYST_AUTH.assert(perm); return true; }
    catch (e) { msg = { ok: false, html: esc(e.message) }; if (el) render(el); U.toast(e.message, 'warn'); return false; }
  }

  async function handle(files, el) {
    if (!allowed('report:upload', el)) return;
    const pdfs = Array.from(files || []).filter(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
    if (!pdfs.length) { msg = { ok: false, html: 'Pilih file berformat PDF.' }; render(el); return; }
    msg = null;
    for (const file of pdfs) {
      if (file.size > 10485760) { msg = { ok: false, html: esc(file.name) + " melebihi batas 10 MB." }; render(el); continue; }
      const j = { file, status: 'reading', progress: 0, total: 0, includeDetails: true, confirmReplace: false };
      jobs.unshift(j); render(el);
      try {
        let last = 0;
        j.ex = await P.extract(file, (p, t) => { j.progress = p; j.total = t; if (p - last >= 4 || p === t) { last = p; const c = U.$('.track-lg span', el); if (c) { c.style.width = Math.round(p / t * 100) + '%'; c.parentElement.previousElementSibling.lastElementChild.textContent = 'membaca halaman ' + p + ' dari ' + t; } } });
        // Proyek internal = bagian "Asyst Project Detail Overview" di PDF; cadangan: daftar Customer=ASYST di config.
        const allowlist = new Set((j.ex.sectionFound ? j.ex.internalPmos : (root.ASYST_CONFIG.ASYST_CUSTOMER_PMO_IDS || [])).map(x => String(x).replace(/^0+/, '')));
        const isAsystPmo = value => allowlist.has(String(value || '').replace(/\D/g, '').replace(/^0+/, ''));
        const totalRows = j.ex.highLevel.length;
        j.ex.highLevel = j.ex.highLevel.filter(r => isAsystPmo(r.pmo));
        j.ex.details = j.ex.details.filter(d => isAsystPmo(d.pmo));
        j.ex.imagePages = j.ex.imagePages.filter(ip => { const m = /PMO\s*(\d+)/i.exec(ip.title || ''); return m && isAsystPmo(m[1]); });
        j.ex.warnings = j.ex.warnings.filter(w => { const m = /PMO\s*(\d+)/i.exec(w); return !m || isAsystPmo(m[1]); });
        const ignoredRows = totalRows - j.ex.highLevel.length;
        if (ignoredRows) j.ex.warnings.push(ignoredRows + ' baris proyek di luar bagian Asyst Project Detail Overview diabaikan otomatis.');
        if (!j.ex.highLevel.length) j.ex.warnings.push('Tidak ada proyek internal ASYST yang cocok pada tabel High Level laporan ini; tidak ada snapshot proyek yang dapat disimpan.');
        const fromName = P.detectPeriod('', file.name), fromCover = j.ex.period;
        const per = fromName || fromCover;
        if (fromName && fromCover && fromName.id !== fromCover.id) j.periodNote = 'Nama file menunjukkan ' + fromName.label + ', sedangkan sampul PDF bertuliskan ' + fromCover.label + '. Dipakai: ' + fromName.label + ' — ubah bila perlu.';
        if (!per) j.periodNote = 'Periode tidak terdeteksi. Pilih periode yang benar.';
        j.periodId = per ? per.id : nextPeriodId();
        j.periodLabel = root.AsystImporter.periodLabel(j.periodId);
        j.status = 'done';
      } catch (e) { j.status = 'error'; j.error = e.message; console.error(e); }
      render(el);
    }
  }
  function nextPeriodId() {
    const [year, month, week] = state.model.periods.at(-1).id.split('-');
    const number = Number(week.slice(1));
    if (number < 5) return year + '-' + month + '-W' + (number + 1);
    const next = new Date(Date.UTC(Number(year), Number(month), 1));
    return next.toISOString().slice(0, 7) + '-W1';
  }

  async function save(j, el) {
    if (!allowed('report:create', el)) return;
    const base = state.datasets.reportBase;
    const session = root.ASYST_AUTH.currentUser;
    const rec = P.toRecords(j.ex, j.periodId, state.model.projects, { includeDetails: j.includeDetails });
    rec.projects.forEach(p => { p.group = 'ASYST Internal'; p.pms = root.asystCanonicalPMs(p.pm); p.pm = p.pms.join(' & ') || null; });
    // Proyek yang sudah dikenal dari laporan tersimpan lain (bukan dataset dasar) tidak diulang oleh
    // toRecords. Sertakan definisinya agar record ini berdiri sendiri dan lolos validasi.
    const have = new Set(base.projects.map(p => p.id).concat(rec.projects.map(p => p.id)));
    const refs = new Set([].concat(rec.snapshots, rec.milestones, rec.notes).map(x => x.projectId));
    refs.forEach(pid => {
      if (have.has(pid)) return;
      const known = state.model.projectById.get(pid);
      if (known) { rec.projects.push(Object.assign({}, known, { group: 'ASYST Internal' })); have.add(pid); }
    });
    const record = Object.assign({ id: j.periodId, period: { id: j.periodId, label: j.periodLabel, sourceFile: j.ex.sourceFile }, replacesBase: base.periods.some(p => p.id === j.periodId), addedAt: Date.now() }, rec);
    try {
      // validasi sebelum simpan, bersama laporan tambahan lain yang sudah tersimpan
      root.AsystModel.build(S.merge(base, saved.filter(r => r.id !== record.id).concat(record)));
      const prior = saved.find(r => r.id === record.id);
      if ((prior || record.replacesBase) && (!j.confirmReplace || prior?.storagePath !== j.confirmedPath)) {
        throw new Error('Periksa dan konfirmasi penggantian periode ini terlebih dahulu.');
      }
      await S.put(record, j.file, prior);
    } catch (e) { msg = { ok: false, html: 'Gagal menyimpan: ' + esc(e.details ? e.details.slice(0, 3).join('; ') : e.message) }; return; }
    if (session !== root.ASYST_AUTH.currentUser) return;
    j.status = 'saved';

    msg = { ok: true, html: '<strong>Laporan ' + esc(j.periodLabel) + ' tersimpan.</strong> ' + rec.snapshots.length + ' proyek, ' + rec.milestones.length + ' milestone, ' + rec.notes.length + ' catatan. <a href="#/overview">Lihat Overview</a>' };
    jobs = jobs.filter(x => x.status !== 'saved');
    try {
      await root.AsystApp.reloadReport(record.id);
    } catch {
      U.toast('Laporan tersimpan. Muat ulang untuk menampilkan data terbaru.', 'warn');
    }
  }

  function currentReportDataset() { return S.merge(state.datasets.reportBase, saved); }
  function downloadDataJs() {
    if (!allowed('data:export')) return;
    const ds = currentReportDataset();
    U.download('asyst-data.js', '/* Data dashboard ASYST — diekspor ' + new Date().toISOString() + ' (rahasia perusahaan) */\nwindow.ASYST_DATA = ' + JSON.stringify(ds) + ';\n', 'text/javascript;charset=utf-8');
  }
  function downloadXlsx() {
    if (!allowed('data:export')) return;
    if (!root.XLSX) { U.toast('Pustaka Excel tidak termuat. Muat ulang halaman.', 'error'); return; }
    const ds = currentReportDataset(), I = root.AsystImporter;
    const wb = root.XLSX.utils.book_new();
    const sets = { periods: ds.periods, projects: ds.projects, weekly_snapshots: ds.snapshots, milestones: ds.milestones, notes: ds.notes };
    Object.keys(sets).forEach(k => root.XLSX.utils.book_append_sheet(wb, root.XLSX.utils.json_to_sheet(sets[k].map(r => { const o = {}; I.SPEC[k].cols.forEach(c => { o[c] = r[c] == null ? '' : r[c]; }); return o; }), { header: I.SPEC[k].cols }), k));
    root.XLSX.writeFile(wb, 'asyst-data-' + ds.periods[ds.periods.length - 1].id + '.xlsx');
  }
  function downloadHtml() {
    if (!allowed('data:export')) return;
    const src = root.__ASYST_SOURCE_HTML;
    const ds = currentReportDataset();
    const startTag = '<script>/* data/asyst-data.js */';
    const i = src.indexOf(startTag), k = src.indexOf('</script>', i);
    if (i < 0 || k < 0) { downloadDataJs(); return; }
    const html = '<!DOCTYPE html>\n' + src.slice(0, i) + startTag + '\nwindow.ASYST_DATA = ' + JSON.stringify(ds).replace(/<\/script/gi, '<\\/script') + ';\n' + src.slice(k);
    U.download('asyst-dashboard-' + ds.periods[ds.periods.length - 1].id + '.html', html, 'text/html;charset=utf-8');
  }

  root.AsystPages = root.AsystPages || {};
  let seq = 0; // mencegah hasil pemuatan lama menimpa halaman lain bila pengguna sudah berpindah halaman
  root.AsystPages.add = {
    title: 'Tambah Laporan Mingguan', sub: 'Unggah PDF Weekly Report — dibaca otomatis',
    render: (el) => {
      if (!root.ASYST_AUTH.can('report:create')) { el.innerHTML = ''; return; }
      const my = ++seq;
      el.innerHTML = '<div class="empty">Memuat…</div>';
      refreshSaved().then(() => { if (my === seq && el.isConnected && /^#\/add/.test(location.hash)) render(el); }).catch(e => {
        if (my === seq && el.isConnected) el.innerHTML = '<div class="banner warn">' + esc(e.message) + '</div>';
      });
    },
    reset: () => { jobs = []; saved = []; msg = null; seq++; },
  };
})(window);
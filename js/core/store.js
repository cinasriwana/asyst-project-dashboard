/* Data bersama di Supabase. IndexedDB hanya untuk laporan versi lama. */
(function (root) {
  'use strict';
  const DB = 'asyst-dashboard', STORE = 'periods', VER = 1;
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      if (!root.indexedDB) return reject(new Error('Browser tidak mendukung penyimpanan IndexedDB.'));
      let req;
      try { req = root.indexedDB.open(DB, VER); } catch (e) { return reject(e); }
      req.onupgradeneeded = () => { const db = req.result; if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Gagal membuka penyimpanan browser.'));
    });
    return dbp;
  }
  function tx(mode, fn) {
    return open().then(db => new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode); const st = t.objectStore(STORE);
      let out; const r = fn(st); if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => resolve(out); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error || new Error('Transaksi dibatalkan (kapasitas penuh?).'));
    }));
  }
  /* rec: { id: periodId, period:{id,label,sourceFile}, replacesBase:bool, addedAt, projects[], snapshots[], milestones[], notes[], dataQuality[] } */
  const allowedPmos = new Set((root.ASYST_CONFIG && root.ASYST_CONFIG.ASYST_CUSTOMER_PMO_IDS || []).map(v => digits(v)).filter(Boolean));
  function digits(value) { return String(value || '').replace(/\D/g, '').replace(/^0+/, ''); }
  function allowedProjectId(value) { return allowedPmos.has(digits(value)); }
  function isAllowedPeriodId(id) {
    const match = /^(\d{4})-(\d{2})-W([1-5])$/.exec(
      String(id || '')
    );

    if (!match) return false;

    const year = Number(match[1]);
    const month = Number(match[2]);

    if (month < 1 || month > 12) return false;

    // Periode awal dashboard: Agustus 2026.
    if (year < 2026) return false;

    if (year === 2026 && month < 8) {
      return false;
    }

    return true;
  }

  /* Migrasi defensif: versi dashboard lama memakai database browser yang sama dan dapat
   * meninggalkan snapshot Garuda/Non-Garuda. Hanya baris dengan PMO pada master Customer=ASYST
   * yang boleh ikut dimuat; baris lama lain dibuang sebelum validasi dashboard. */
  function sanitizeRecord(rec) {
    if (
      !rec ||
      !rec.id ||
      !rec.period ||
      !isAllowedPeriodId(rec.id) ||
      rec.period.id !== rec.id
    ) {
      return null;
    }
    // Record dari importer baru sudah disaring per bagian "Asyst Project Detail Overview" → tidak perlu daftar manual.
    const trusted = rec.sectionFiltered === true;
    const projects = (rec.projects || []).filter(p => trusted || allowedProjectId(p.pmo || p.id))
      .map(p => Object.assign({}, p, { group: 'ASYST Internal' }));
    // Snapshot boleh merujuk proyek yang sudah ada pada dataset dasar, meskipun record
    // periode tambahan tidak mengulang master proyeknya. Karena itu identitas PMO di-allowlist.
    const keepProject = id => trusted || allowedProjectId(id);
    const snapshots = (rec.snapshots || []).filter(s => keepProject(s.projectId));
    const milestones = (rec.milestones || []).filter(m => keepProject(m.projectId));
    const notes = (rec.notes || []).filter(n => keepProject(n.projectId));
    const planActual = (rec.planActual || []).filter(x => keepProject(x.projectId));
    const dataQuality = (rec.dataQuality || []).filter(x => !x.projectId || keepProject(x.projectId));
    // Abaikan record warisan yang seluruh isinya berasal dari customer non-ASYST.
    if (!snapshots.length && !milestones.length && !notes.length && !planActual.length) return null;
    return Object.assign({}, rec, {
      projects, snapshots, milestones, notes, planActual, dataQuality,
    });
  }

  const client = () => root.supabaseClient;
  const reports = () => client().from('weekly_reports');
  const pdfs = () => client().storage.from('weekly-reports');

  async function list() {
    const { data, error } = await reports().select('id, dashboard_data, storage_path')
      .not('dashboard_data', 'is', null).order('id');
    if (error) throw new Error('Laporan bersama tidak dapat dimuat. Periksa koneksi dan muat ulang.');
    const records = data.map(row => {
      const rec = sanitizeRecord(row.dashboard_data);
      if (!rec || rec.id !== row.id) throw new Error('Data laporan tidak valid: ' + row.id);
      return { ...rec, storagePath: row.storage_path };
    });
    // Laporan versi lama tetap lokal sampai PO mengunggah ulang PDF aslinya.
    if (root.ASYST_AUTH.can('report:create')) {
      const local = await tx('readonly', st => st.getAll()).catch(() => []);
      const shared = new Set(records.map(r => r.id));
      for (const row of local) {
        const rec = sanitizeRecord(row);
        if (rec && !shared.has(rec.id)) records.push({ ...rec, localOnly: true, storagePath: null });
      }
    }
    return records.sort((a, b) => a.id.localeCompare(b.id));
  }

  async function versions() {
    const { data, error } = await reports().select('id, storage_path')
      .not('dashboard_data', 'is', null).order('id');
    if (error) throw new Error('Sinkronisasi tertunda. Periksa koneksi.');
    return data.map(row => row.storage_path).join('|');
  }

  async function discardPdf(path) {
    if (!path) return;
    try {
      const { error } = await pdfs().remove([path]);
      if (error) throw error;
    } catch {
      root.AsystUI.toast('PDF lama masih tersimpan di ruang privat. Hubungi admin.', 'warn');
    }
  }

  async function put(rec, file, prior) {
    root.ASYST_AUTH.assert('report:create');
    const clean = sanitizeRecord(rec);
    if (!clean) throw new Error('Tidak ada data proyek ASYST yang valid.');
    if (!file || file.size > 10485760) throw new Error('Pilih PDF berukuran maksimal 10 MB.');
    const user = root.ASYST_AUTH.currentUser;
    const path = clean.id + '/' + crypto.randomUUID() + '.pdf';
    const upload = await pdfs().upload(path, file, { contentType: 'application/pdf', upsert: false });
    if (upload.error) throw new Error('PDF gagal diunggah. Periksa koneksi dan ukuran PDF.');
    if (root.ASYST_AUTH.currentUser !== user) throw new Error("Sesi berubah. Masuk kembali dan periksa laporan.");
    const row = {
      id: clean.id, label: clean.period.label, source_file: file.name,
      replaces_base: clean.replacesBase, added_at: new Date(clean.addedAt).toISOString(),
      uploaded_by: user.id, storage_path: path, dashboard_data: clean
    };
    // A path uniquely identifies the revision confirmed by the officer.
    const previous = prior && prior.storagePath;
    const query = previous
      ? reports().update(row).eq('id', row.id).eq('storage_path', previous)
      : reports().insert(row);
    const result = await query.select('id');
    if (result.error || !result.data.length) {
      // On a network timeout the server may already have committed the row.
      if (!result.error || (result.status >= 400 && result.status < 500)) await discardPdf(path);
      if (!result.error || result.error.code === '23505') {
        throw new Error('Periode berubah di perangkat lain. Muat ulang dan periksa kembali.');
      }
      throw new Error('Penyimpanan belum terkonfirmasi. Muat ulang sebelum mencoba lagi.');
    }
    if (prior && prior.localOnly) await tx('readwrite', st => st.delete(row.id)).catch(() => {});
    await discardPdf(previous);
  }

  async function remove(rec) {
    root.ASYST_AUTH.assert('report:delete');
    if (rec.localOnly) return tx('readwrite', st => st.delete(rec.id));
    const result = await reports().delete().eq('id', rec.id).eq('storage_path', rec.storagePath).select('id');
    if (result.error || !result.data.length) throw new Error('Gagal menghapus. Muat ulang untuk memeriksa versi terbaru.');
    await discardPdf(rec.storagePath);
  }

  async function download(rec) {
    root.ASYST_AUTH.assert('report:create');
    const { data, error } = await pdfs().download(rec.storagePath);
    if (error) throw new Error('PDF tidak dapat diunduh. Muat ulang dan coba lagi.');
    root.AsystUI.download(rec.period.sourceFile, data, 'application/pdf');
  }

  /* Gabungkan dataset dasar dengan periode tambahan yang telah disaring. Record lama yang
   * tidak memiliki snapshot ASYST valid diabaikan dan tidak boleh mengosongkan periode dasar. */
  function merge(base, recs) {
    if (!recs || !recs.length) return base;
    const ds = JSON.parse(JSON.stringify(base));
    const clean = recs.map(sanitizeRecord).filter(Boolean);
    // Proyek baru otomatis dikenali: kumpulkan definisi proyek dari SEMUA laporan tambahan lebih dulu,
    // sehingga laporan yang hanya merujuk proyek tsb (tanpa mengulang definisinya) tetap valid.
    const pool = new Map();
    clean.forEach(r => (r.projects || []).forEach(p => { if (!pool.has(p.id)) pool.set(p.id, p); }));
    clean.forEach(rec => {
      const pid = rec.id;
      const recRows = [...(rec.snapshots || []), ...(rec.milestones || []), ...(rec.notes || []), ...(rec.planActual || [])];
      if (!recRows.length) return;
      ds.snapshots = ds.snapshots.filter(s => s.period !== pid);
      ds.milestones = (ds.milestones || []).filter(s => s.period !== pid);
      ds.notes = (ds.notes || []).filter(s => s.period !== pid);
      ds.planActual = (ds.planActual || []).filter(s => s.period !== pid);
      ds.periods = ds.periods.filter(p => p.id !== pid);
      ds.periods.push({ id: pid, label: rec.period.label, sourceFile: rec.period.sourceFile, auto: true, addedAt: rec.addedAt });
      const known = new Set(ds.projects.map(p => p.id));
      (rec.projects || []).forEach(p => {
        if (!known.has(p.id)) { ds.projects.push(Object.assign({}, p, { group: 'ASYST Internal' })); known.add(p.id); }
      });
      ds.snapshots = ds.snapshots.concat(rec.snapshots || []);
      ds.milestones = ds.milestones.concat(rec.milestones || []);
      ds.notes = ds.notes.concat(rec.notes || []);
      ds.planActual = ds.planActual.concat(rec.planActual || []);
      ds.dataQuality = (ds.dataQuality || []).concat(rec.dataQuality || []);
    });
    // Jaring pengaman: rujukan proyek yang belum punya definisi dilengkapi dari pool, atau dibuat otomatis.
    const have = new Set(ds.projects.map(p => p.id));
    [].concat(ds.snapshots, ds.milestones || [], ds.notes || []).forEach(x => {
      if (!x || have.has(x.projectId)) return;
      const d = pool.get(x.projectId) || { id: x.projectId, pmo: String(x.projectId).replace(/^PMO-?/i, 'PMO '), shortName: x.projectId, title: x.projectId, pm: null, auto: true };
      ds.projects.push(Object.assign({}, d, { group: 'ASYST Internal' })); have.add(x.projectId);
    });
    ds.periods.sort((a, b) => a.id.localeCompare(b.id));
    ds.periods.forEach((p, i) => { p.order = i + 1; });
    ds.meta = Object.assign({}, ds.meta, { addedPeriods: ds.periods.filter(p => p.auto).map(p => p.id) });
    return ds;
  }

  root.AsystStore = Object.freeze({ list, versions, put, remove, download, merge });
})(window);

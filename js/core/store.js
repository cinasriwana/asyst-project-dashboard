/* Penyimpanan laporan tambahan di browser (IndexedDB).
 * Data laporan bawaan (data/asyst-data.js) tidak diubah; periode yang ditambahkan lewat "Tambah Laporan"
 * disimpan terpisah per periode lalu digabungkan saat dashboard dibuka.
 * Catatan: tersimpan hanya di browser & perangkat ini. Untuk dibagikan, gunakan tombol unduh di halaman Tambah Laporan.
 */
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

  /* Pemeriksaan hak akses untuk operasi tulis. ASYST_AUTH dibekukan (tidak dapat diganti dari luar).
   * Catatan: ini lapisan frontend; data di IndexedDB hanya ada di browser ini. Batas keamanan data bersama
   * adalah RLS Supabase (Tahap 3, saat data dipindah ke database). */
  function requirePerm(perm) {
    const auth = root.ASYST_AUTH;
    if (!auth) return Promise.reject(new Error('Modul autentikasi tidak termuat.'));
    try { auth.assert(perm); } catch (e) { return Promise.reject(e); }
    return null;
  }

  /* list(): untuk Project Officer sekaligus membersihkan record lawas di IndexedDB.
   * Untuk Viewer hanya membaca (readonly) — Viewer tidak pernah mengubah penyimpanan. */
  function list() {
    const canWrite = !!(root.ASYST_AUTH && root.ASYST_AUTH.can('report:create'));
    return open().then(db => new Promise((resolve, reject) => {
      const t = db.transaction(STORE, canWrite ? 'readwrite' : 'readonly');
      const st = t.objectStore(STORE);
      const req = st.getAll();
      let out = [];
      req.onsuccess = () => {
        out = (req.result || []).map(sanitizeRecord).filter(Boolean)
          .sort((a, b) => a.id.localeCompare(b.id));
        if (canWrite) { st.clear(); out.forEach(rec => st.put(rec)); }
      };
      req.onerror = () => reject(req.error || new Error('Gagal membaca laporan tersimpan.'));
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error || new Error('Gagal membersihkan laporan tersimpan.'));
      t.onabort = () => reject(t.error || new Error('Pembersihan penyimpanan dibatalkan.'));
    })).catch(() => []);
  }
  const put = rec => {
    const denied = requirePerm('report:create'); if (denied) return denied;
    const clean = sanitizeRecord(rec);
    if (!clean) return Promise.reject(new Error('Tidak ada data proyek Customer=ASYST yang valid untuk disimpan.'));
    return tx('readwrite', st => st.put(clean));
  };
  const remove = id => { const denied = requirePerm('report:delete'); return denied || tx('readwrite', st => st.delete(id)); };
  const clear = () => { const denied = requirePerm('report:delete'); return denied || tx('readwrite', st => st.clear()); };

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

  root.AsystStore = Object.freeze({ list, put, remove, clear, merge });
})(window);

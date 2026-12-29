/* Impor data CSV / Excel dengan validasi format.
 * Struktur tabel (nama file CSV atau nama sheet Excel):
 *   periods.csv           id, label, order                       (opsional; diturunkan dari snapshot bila tidak ada)
 *   projects.csv          id, pmo, shortName, title, group, pm, startDate, endDate, testTarget, goLiveTarget
 *   weekly_snapshots.csv  period, projectId, backlog, inProgress, done, statusReport, uatDate, planRelease, sourcePage
 *   milestones.csv        period, projectId, seq, group, name, progress, statusReport, dueText, actualText, actualSource, pic, note
 *   notes.csv             period, projectId, type(note|risk|issue|next), text, pic, targetText
 * Data hasil impor hanya disimpan di memori tab browser (hilang saat halaman dimuat ulang).
 */
(function (root) {
  'use strict';
  const SPEC = {
    periods: { required: ['id'], cols: ['id', 'label', 'order'], num: ['order'] },
    projects: { required: ['id', 'pmo', 'shortName'], cols: ['id', 'pmo', 'shortName', 'title', 'group', 'pm', 'startDate', 'endDate', 'testTarget', 'goLiveTarget'], num: [] },
    weekly_snapshots: { required: ['period', 'projectId'], cols: ['period', 'projectId', 'backlog', 'inProgress', 'done', 'statusReport', 'uatDate', 'planRelease', 'sourcePage'], num: ['backlog', 'inProgress', 'done', 'sourcePage'] },
    milestones: { required: ['period', 'projectId', 'name'], cols: ['period', 'projectId', 'seq', 'group', 'name', 'progress', 'statusReport', 'dueText', 'actualText', 'actualSource', 'pic', 'note'], num: ['seq', 'progress'] },
    notes: { required: ['period', 'projectId', 'type', 'text'], cols: ['period', 'projectId', 'type', 'text', 'pic', 'targetText'], num: [] },
  };
  const ALIASES = { snapshots: 'weekly_snapshots', weekly: 'weekly_snapshots', snapshot: 'weekly_snapshots', milestone: 'milestones', note: 'notes', project: 'projects', period: 'periods' };
  const PERIOD_RE = /^\d{4}-\d{2}-W\d$/;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  function tableName(fileOrSheet) {
    const base = String(fileOrSheet).toLowerCase().replace(/\.(csv|txt)$/, '').replace(/[^a-z_]/g, '');
    if (SPEC[base]) return base;
    return ALIASES[base] || null;
  }

  // CSV parser (RFC 4180: tanda kutip, koma/semicolon dalam kutip, baris baru dalam kutip)
  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const firstLine = text.split(/\r?\n/)[0] || '';
    const delim = (firstLine.split(';').length > firstLine.split(',').length) ? ';' : ',';
    const rows = []; let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
        else f += c;
      } else if (c === '"') q = true;
      else if (c === delim) { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    const nonEmpty = rows.filter(r => r.some(x => String(x).trim() !== ''));
    if (!nonEmpty.length) return [];
    const head = nonEmpty[0].map(h => h.trim());
    return nonEmpty.slice(1).map(r => { const o = {}; head.forEach((h, i) => { o[h] = r[i] == null ? '' : String(r[i]).trim(); }); return o; });
  }

  function coerce(table, rows, errors) {
    const spec = SPEC[table];
    if (!rows.length) { errors.push(table + ': tabel kosong.'); return []; }
    const cols = Object.keys(rows[0]);
    spec.required.forEach(c => { if (!cols.includes(c)) errors.push(table + ': kolom wajib "' + c + '" tidak ditemukan.'); });
    const unknown = cols.filter(c => !spec.cols.includes(c));
    if (unknown.length) errors.push(table + ': kolom tidak dikenal diabaikan → ' + unknown.join(', ') + ' (peringatan)');
    return rows.map((r, i) => {
      const o = {};
      spec.cols.forEach(c => {
        let v = r[c];
        if (v === undefined || v === null || String(v).trim() === '') { o[c] = null; return; }
        v = String(v).trim();
        if (spec.num.includes(c)) {
          const n = Number(v.replace('%', '').replace(',', '.'));
          if (Number.isNaN(n)) { errors.push(table + ' baris ' + (i + 2) + ': "' + c + '" bukan angka ("' + v + '").'); o[c] = null; }
          else o[c] = n;
        } else o[c] = v;
      });
      spec.required.forEach(c => { if (o[c] == null) errors.push(table + ' baris ' + (i + 2) + ': kolom wajib "' + c + '" kosong.'); });
      if (o.period && !PERIOD_RE.test(o.period)) errors.push(table + ' baris ' + (i + 2) + ': format periode harus YYYY-MM-Wn (contoh 2026-10-W3), ditemukan "' + o.period + '".');
      if (table === 'periods' && o.id && !PERIOD_RE.test(o.id)) errors.push('periods baris ' + (i + 2) + ': id periode harus YYYY-MM-Wn.');
      if (table === 'notes' && o.type && !['note', 'risk', 'issue', 'next'].includes(o.type)) errors.push('notes baris ' + (i + 2) + ': type harus note/risk/issue/next.');
      ['backlog', 'inProgress', 'done', 'progress'].forEach(c => { if (o[c] != null && (o[c] < 0 || o[c] > 100)) errors.push(table + ' baris ' + (i + 2) + ': "' + c + '" harus 0–100.'); });
      return o;
    });
  }

  function periodLabel(id) { const m = /^(\d{4})-(\d{2})-W(\d)$/.exec(id); return m ? 'W' + m[3] + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : id; }

  /* tables: { tableName: rows[] } ; base: dataset aktif ; mode: 'merge' | 'replace' */
  function assemble(tables, base, mode) {
    const errors = [], warnings = [];
    const t = {};
    Object.keys(tables).forEach(k => {
      const errs = [];
      t[k] = coerce(k, tables[k], errs);
      errs.forEach(e => (/\(peringatan\)$/.test(e) ? warnings : errors).push(e));
    });
    if (!t.weekly_snapshots && !t.milestones && !t.notes && !t.projects) errors.push('Tidak ada tabel yang dikenali. Gunakan nama file/sheet: projects, weekly_snapshots, milestones, notes, periods.');
    const ds = mode === 'merge' && base ? JSON.parse(JSON.stringify(base)) : { meta: {}, periods: [], projects: [], snapshots: [], milestones: [], notes: [], planActual: [], dataQuality: [] };
    ds.meta = Object.assign({}, ds.meta, { kind: 'import', dataset: (mode === 'merge' ? (ds.meta.dataset || 'Dataset') + ' + impor' : 'Data impor'), importedAt: new Date().toISOString() });
    const asystPmos = new Set((root.ASYST_CONFIG && root.ASYST_CONFIG.ASYST_CUSTOMER_PMO_IDS || []).map(v => String(v).replace(/^0+/, '')));
    const isAsystPmo = value => asystPmos.has(String(value || '').replace(/\D/g, '').replace(/^0+/, ''));
    const incomingProjects = (t.projects || []).filter(p => isAsystPmo(p.pmo));
    const ignoredProjects = (t.projects || []).length - incomingProjects.length;
    if (ignoredProjects) warnings.push(ignoredProjects + ' proyek non-ASYST diabaikan; hanya Customer=ASYST pada master PMO yang diterima.');
    t.projects = incomingProjects;
    // Dataset utama dan semua proyek yang diimpor hanya menggunakan satu kelompok.
    ds.projects.forEach(p => { p.group = 'ASYST Internal'; });
    const projIds = new Set(ds.projects.map(p => p.id));
    (t.projects || []).forEach(p => {
      const cleanProject = Object.assign({ title: p.pmo + ' – ' + p.shortName }, strip(p), { group: 'ASYST Internal' });
      if (projIds.has(p.id)) { const i = ds.projects.findIndex(x => x.id === p.id); ds.projects[i] = Object.assign({}, ds.projects[i], cleanProject, { group: 'ASYST Internal' }); }
      else { ds.projects.push(cleanProject); projIds.add(p.id); }
    });
    // Lepas baris yang tidak menunjuk ke master proyek ASYST sebelum menambah periode;
    // periode kosong akibat seluruh baris non-ASYST tidak perlu ikut masuk dashboard.
    ['weekly_snapshots', 'milestones', 'notes'].forEach(k => {
      const before = t[k] || [];
      t[k] = before.filter(r => projIds.has(r.projectId));
      if (before.length > t[k].length) warnings.push((before.length - t[k].length) + ' baris ' + k + ' dilewati karena proyek bukan Customer=ASYST.');
    });
    const perIds = new Set(ds.periods.map(p => p.id));
    const addPeriod = (id, label, order) => {
      if (perIds.has(id)) return;
      ds.periods.push({ id, label: label || periodLabel(id), order: order != null ? order : null }); perIds.add(id);
    };
    const eligiblePeriods = new Set();
    ['weekly_snapshots', 'milestones', 'notes'].forEach(k => (t[k] || []).forEach(r => { if (r.period) eligiblePeriods.add(r.period); }));
    (t.periods || []).forEach(p => { if (eligiblePeriods.has(p.id)) addPeriod(p.id, p.label, p.order); });
    ['weekly_snapshots', 'milestones', 'notes'].forEach(k => (t[k] || []).forEach(r => r.period && addPeriod(r.period)));
    ds.periods.sort((a, b) => a.id.localeCompare(b.id));
    ds.periods.forEach((p, i) => { p.order = i + 1; });
    const existingSnap = new Set(ds.snapshots.map(s => s.projectId + '|' + s.period));
    (t.weekly_snapshots || []).forEach((s, i) => {
      if (!projIds.has(s.projectId)) { warnings.push('weekly_snapshots baris ' + (i + 2) + ' dilewati: proyek tidak terdaftar sebagai Customer=ASYST.'); return; }
      const k = s.projectId + '|' + s.period;
      if (existingSnap.has(k)) { errors.push('weekly_snapshots baris ' + (i + 2) + ': snapshot ' + k + ' sudah ada. Riwayat tidak ditimpa — gunakan periode baru atau mode "Ganti dataset".'); return; }
      existingSnap.add(k);
      ds.snapshots.push(s);
      const sum = (s.backlog || 0) + (s.inProgress || 0) + (s.done || 0);
      if (Math.abs(sum - 100) > 1.5) warnings.push('weekly_snapshots baris ' + (i + 2) + ': Backlog+In Progress+Done = ' + sum + '% (bukan 100%).');
    });
    ['milestones', 'notes'].forEach(k => (t[k] || []).forEach((r, i) => {
      if (!projIds.has(r.projectId)) { warnings.push(k + ' baris ' + (i + 2) + ' dilewati: proyek tidak terdaftar sebagai Customer=ASYST.'); return; }
      ds[k].push(r);
    }));
    // milestone/notes untuk periode yang sudah ada di dataset dasar: tolak agar riwayat tidak ditimpa
    if (mode === 'merge' && base) {
      const baseKeys = new Set((base.milestones || []).map(m => m.projectId + '|' + m.period).concat((base.notes || []).map(n => n.projectId + '|' + n.period)));
      ['milestones', 'notes'].forEach(k => (t[k] || []).forEach((r, i) => {
        if (baseKeys.has(r.projectId + '|' + r.period)) errors.push(k + ' baris ' + (i + 2) + ': detail ' + r.projectId + ' periode ' + r.period + ' sudah ada di dataset; riwayat tidak ditimpa.');
      }));
    }
    if (!errors.length) {
      const verr = root.AsystModel.validate(ds);
      verr.forEach(e => errors.push(e));
    }
    return { dataset: ds, errors, warnings, counts: Object.fromEntries(Object.keys(t).map(k => [k, t[k].length])) };
  }
  function strip(o) { const r = {}; Object.keys(o).forEach(k => { if (o[k] != null) r[k] = o[k]; }); return r; }

  async function readFiles(fileList) {
    const tables = {}, unknown = [];
    for (const file of Array.from(fileList)) {
      if (/\.(xlsx|xls)$/i.test(file.name)) {
        if (!root.XLSX) throw new Error('Pustaka pembaca Excel tidak termuat.');
        const wb = root.XLSX.read(await file.arrayBuffer(), { type: 'array' });
        wb.SheetNames.forEach(sn => {
          const tn = tableName(sn);
          if (!tn) { unknown.push(file.name + ' › ' + sn); return; }
          const rows = root.XLSX.utils.sheet_to_json(wb.Sheets[sn], { defval: '', raw: false });
          tables[tn] = (tables[tn] || []).concat(rows.map(r => { const o = {}; Object.keys(r).forEach(k => { o[k.trim()] = String(r[k]).trim(); }); return o; }));
        });
      } else {
        const tn = tableName(file.name);
        if (!tn) { unknown.push(file.name); continue; }
        tables[tn] = (tables[tn] || []).concat(parseCSV(await file.text()));
      }
    }
    return { tables, unknown };
  }

  function toCSV(rows, cols) {
    const esc = v => { if (v == null) return ''; const s = String(v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return '﻿' + cols.join(',') + '\n' + rows.map(r => cols.map(c => esc(r[c])).join(',')).join('\n') + '\n';
  }

  root.AsystImporter = { SPEC, parseCSV, assemble, readFiles, toCSV, tableName, periodLabel };
})(typeof window !== 'undefined' ? window : globalThis);

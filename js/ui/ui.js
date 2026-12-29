/* Komponen tampilan & state bersama. Tidak berisi logika analisis (lihat js/core/analysis.js). */
(function (root) {
  'use strict';
  const D = root.AsystDates, M = root.AsystModel, A = root.AsystAnalysis;

  const esc = s => s == null ? '' : String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));

  /* ---------- State ---------- */
  function initialState() {
    return {
      datasetKey: 'report', datasets: {}, model: null,
      period: null, filters: { group: '', pm: '', status: '', risk: '' },
      trendFrom: null, trendTo: null,
      refDate: null, stagnantN: 3, uatDays: 30,
      linesSelected: null,
      listQuery: '', listSort: { key: 'pmo', dir: 1 }, listPage: 1, listPageSize: 15,
      manualChecks: {},
    };
  }
  const state = initialState();
  /* Kembalikan state ke kondisi awal tanpa mengganti objeknya (halaman memegang referensi `state`).
   * Dipanggil saat logout agar pengguna berikutnya mulai dari state bersih. */
  function resetState() {
    Object.keys(state).forEach(k => { delete state[k]; });
    Object.assign(state, initialState());
    pmIndex = { names: [], ofProject: new Map() };
  }
  const listeners = new Set();
  function onChange(fn) { listeners.add(fn); }
  function emit() { listeners.forEach(fn => fn()); }

  function todayISO() { const n = new Date(); return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())).toISOString().slice(0, 10); }
  function ref() { return D.fromISO(state.refDate) || D.fromISO(todayISO()); }

  function loadDataset(key) {
    const ds = state.datasets[key];
    state.datasetKey = key;
    state.model = M.build(ds);
    const per = state.model.periods;
    state.period = per[per.length - 1].id;
    state.trendFrom = per[0].id; state.trendTo = per[per.length - 1].id;
    state.filters = { group: '', pm: '', status: '', risk: '' };
    state.linesSelected = null; state.listPage = 1;
    buildPmIndex();
  }

  /* ---------- PM: satukan variasi penulisan nama (mis. "Rista" & "Rista Anggara Ardana") ---------- */
  let pmIndex = { names: [], ofProject: new Map() };
  function buildPmIndex() {
    const dir = (root.ASYST_CONFIG && root.ASYST_CONFIG.PM_DIRECTORY || []).map(d => d.name);
    const names = new Set(), ofProject = new Map();
    state.model.projects.forEach(p => { const l = p.pms || []; ofProject.set(p.id, l); l.forEach(n => names.add(n)); });
    const ordered = dir.filter(n => names.has(n)).concat(Array.from(names).filter(n => !dir.includes(n)).sort());
    pmIndex = { names: ordered, ofProject };
  }
  function pmNames() { return pmIndex.names; }
  function projectPMs(pid) { return pmIndex.ofProject.get(pid) || []; }

  /* ---------- Filter ---------- */
  function filteredIds(period, opts) {
    const m = state.model, f = (opts && opts.filters) || state.filters;
    const per = period || state.period;
    const ignore = (opts && opts.ignore) || [];
    return m.projects.filter(p => {
      const s = m.snap(p.id, per);
      if (!s) return false;
      if (f.group && !ignore.includes('group') && p.group !== f.group) return false;
      if (f.pm && !ignore.includes('pm') && !projectPMs(p.id).includes(f.pm)) return false;
      if (f.status && !ignore.includes('status') && s.lifecycle !== f.status) return false;
      if (f.risk && !ignore.includes('risk') && (f.risk === 'any' ? s.risk === 'none' : s.risk !== f.risk)) return false;
      return true;
    }).map(p => p.id);
  }
  /* Untuk analisis lintas periode: proyek yang lolos filter grup/PM (status & risk dinilai pada periode terpilih). */
  function scopeIds() {
    const m = state.model, f = state.filters;
    return m.projects.filter(p => {
      if (f.group && p.group !== f.group) return false;
      if (f.pm && !projectPMs(p.id).includes(f.pm)) return false;
      if (f.status || f.risk) {
        const s = m.snap(p.id, state.period);
        if (!s) return false;
        if (f.status && s.lifecycle !== f.status) return false;
        if (f.risk && (f.risk === 'any' ? s.risk === 'none' : s.risk !== f.risk)) return false;
      }
      return true;
    }).map(p => p.id);
  }
  function filterSummary() {
    const f = state.filters, parts = [];
    if (f.group) parts.push('Grup: ' + f.group);
    if (f.pm) parts.push('PM: ' + f.pm);
    if (f.status) parts.push('Status: ' + f.status);
    if (f.risk) parts.push('Risk: ' + (f.risk === 'any' ? 'ada risk tercatat' : riskMeta(f.risk).short));
    return parts.length ? parts.join(' · ') : 'Semua proyek';
  }

  /* ---------- Badges & small components ---------- */
  function lifecycleBadge(l) {
    if (!l) return '<span class="na">Tidak tersedia</span>';
    const cls = l === 'Done' ? 'b-done' : l === 'On Progress' ? 'b-prog' : l === 'Hold' ? 'b-yellow' : 'b-backlog';
    return '<span class="badge ' + cls + '">' + esc(l) + '</span>';
  }
  function riskMeta(id) { return M.RISK_LEVELS.find(r => r.id === id) || M.RISK_LEVELS[3]; }
  function riskBadge(id) {
    const r = riskMeta(id);
    const cls = { red: 'b-red', yellow: 'b-yellow', amber: 'b-amber', neutral: 'b-neutral' }[r.tone];
    return '<span class="badge ' + cls + '" title="' + esc(r.label) + '">' + esc(r.short) + '</span>';
  }
  function toneBadge(tone, text, title) {
    const cls = { red: 'b-red', yellow: 'b-yellow', amber: 'b-amber', neutral: 'b-neutral', blue: 'b-blue', green: 'b-green', analysis: 'b-analysis' }[tone] || 'b-neutral';
    return '<span class="badge ' + cls + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(text) + '</span>';
  }
  function reportStatusBadge(st) {
    if (!st) return '<span class="na">Tidak tercantum</span>';
    const s = st.toLowerCase();
    const cls = /risk/.test(s) ? 'b-red' : /hold/.test(s) ? 'b-yellow' : /done/.test(s) ? 'b-done' : 'b-outline';
    return '<span class="badge plain ' + cls + '" title="Status sebagaimana tertulis di laporan">' + esc(st) + '</span>';
  }
  function na(text) { return '<span class="na">' + esc(text || 'Belum tersedia') + '</span>'; }
  function pct(v) { return A.fmtPct(v); }
  function pbar(s) {
    if (!s) return na('Tidak ada data');
    const d = s.done || 0, ip = s.inProgress || 0, bl = s.backlog || 0;
    return '<div class="pbar" title="Done ' + pct(d) + ' · In Progress ' + pct(ip) + ' · Backlog ' + pct(bl) + '">' +
      '<div class="track"><span class="seg-done" style="width:' + d + '%"></span><span class="seg-ip" style="width:' + ip + '%"></span></div>' +
      '<span class="val">' + pct(d) + '</span></div>' +
      '<div class="comp">IP ' + pct(ip) + ' · Backlog ' + pct(bl) + (Math.abs((s.sum || 0) - 100) > 1.5 ? ' · <span title="Jumlah komponen di slide bukan 100%">Σ ' + pct(s.sum) + '</span>' : '') + '</div>';
  }
  function miniBar(v) {
    if (v == null) return na('–');
    const cls = v >= 100 ? 'done' : v <= 0 ? 'zero' : '';
    return '<div class="pbar simple"><div class="track"><span class="fill ' + cls + '" style="width:' + Math.max(0, Math.min(100, v)) + '%"></span></div><span class="val">' + pct(v) + '</span></div>';
  }
  function deltaCell(d) {
    if (d == null) return '<span class="na">–</span>';
    const cls = d > 0 ? 'pos' : d < 0 ? 'negv' : 'zero';
    return '<span class="' + cls + '">' + A.fmtPP(d) + '</span>';
  }
  function projLink(pid, withName) {
    const p = state.model.projectById.get(pid);
    if (!p) return esc(pid);
    return '<a href="#/project/' + encodeURIComponent(pid) + '"><span class="proj-pmo">' + esc(p.pmo) + '</span>' + (withName !== false ? ' <span class="proj-name">' + esc(p.shortName) + '</span>' : '') + '</a>';
  }
  function icon(name) {
    const P = {
      overview: '<path d="M3 13h8V3H3zm0 8h8v-6H3zm10 0h8V11h-8zm0-18v6h8V3z"/>',
      list: '<path d="M4 6h16M4 12h16M4 18h10" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
      detail: '<path d="M6 2h9l5 5v15H6z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 12h6M9 16h6" stroke="currentColor" stroke-width="2"/>',
      calendar: '<rect x="3" y="5" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" stroke-width="2"/>',
      analysis: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
      data: '<ellipse cx="12" cy="5" rx="8" ry="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" fill="none" stroke="currentColor" stroke-width="2"/>',
      check: '<path d="M4 12l5 5L20 6" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      info: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v6M12 7.5v.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
      warn: '<path d="M12 3l10 18H2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10v5M12 18v.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
      menu: '<path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
      upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      download: '<path d="M12 4v12M7 11l5 5 5-5M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      collapse: '<path d="M15 6l-6 6 6 6" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      filter: '<path d="M4 5h16l-6 8v5l-4 2v-7z" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/>',
      trend: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      clock: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3 2" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
      user: '<circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
      logout: '<path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 17l-5-5 5-5M5 12h11" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      'chevron-left': '<path d="M15 6l-6 6 6 6" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      'chevron-right': '<path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      'arrow-right': '<path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      'sort': '<path d="M8 10l4-4 4 4M8 14l4 4 4-4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      'sort-asc': '<path d="M7 14l5-5 5 5" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      'sort-desc': '<path d="M7 10l5 5 5-5" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      search: '<circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-3.8-3.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
      bell: '<path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15zM10 21h4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      pause: '<path d="M9 6v12M15 6v12" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
      rocket: '<path d="M5 19l3-7a14 14 0 0111-8 14 14 0 01-8 11zM8 12l4 4M14.5 9.5v.01" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      lock: '<rect x="5" y="11" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 11V8a4 4 0 018 0v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
      close: '<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/>',
      trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    };
    let body = P[name];
    if (!body) { console.warn('[ASYST] Ikon tidak dikenal:', name); body = P.info; } // jangan pernah tampil sebagai kotak kosong
    return '<svg class="ic-svg" viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true" focusable="false">' + body + '</svg>';
  }
  function datasetChip() {
    const k = state.datasetKey;
    const ps = state.model.periods; const label = k === 'report' ? 'Data laporan ' + ps[0].label + ' – ' + ps[ps.length - 1].label : k === 'demo' ? 'Data ilustrasi (fiktif)' : 'Data impor (sesi ini)';
    return '<span class="dataset-chip ' + (k === 'report' ? '' : k) + '">' + esc(label) + '</span>';
  }
  function datasetBanner() {
    if (state.datasetKey === 'demo') return '<div class="banner demo">' + icon('warn') + '<div><strong>Data ilustrasi.</strong> Seluruh proyek, PM, dan angka pada tampilan ini fiktif — bukan data asli PT Aero Systems Indonesia. Gunakan untuk demonstrasi fitur.</div></div>';
    if (state.datasetKey === 'import') return '<div class="banner info">' + icon('info') + '<div><strong>Data impor.</strong> Data hasil impor hanya tersimpan di memori tab ini dan akan hilang saat halaman dimuat ulang (prototype belum memiliki penyimpanan permanen/backend).</div></div>';
    return '';
  }

  /* ---------- Table helper: sort + paginate ---------- */
  function sortRows(rows, key, dir, getters) {
    const g = getters[key];
    return rows.slice().sort((a, b) => {
      const va = g(a), vb = g(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va).localeCompare(String(vb), 'id', { numeric: true }) * dir;
    });
  }
  function th(label, key, sort, extraCls) {
    if (!key) return '<th class="' + (extraCls || '') + '">' + label + '</th>';
    const on = sort && sort.key === key;
    return '<th class="sortable ' + (on ? 'sorted ' : '') + (extraCls || '') + '" data-sort="' + key + '" aria-sort="' + (on ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none') + '" tabindex="0">' + label + '<span class="arr">' + icon(on ? (sort.dir > 0 ? 'sort-asc' : 'sort-desc') : 'sort') + '</span></th>';
  }
  function bindSort(container, sortState, rerender) {
    $$('th[data-sort]', container).forEach(el => {
      const go = () => { const k = el.dataset.sort; if (sortState.key === k) sortState.dir *= -1; else { sortState.key = k; sortState.dir = 1; } rerender(); };
      el.addEventListener('click', go);
      el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });
  }
  function download(name, text, type) {
    const blob = new Blob([text], { type: type || 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ---------- Toast notifikasi singkat: toast(text, tone='info'|'success'|'warn'|'error') ---------- */
  function toast(text, tone) {
    let host = document.getElementById('toast-host');
    if (!host) { host = document.createElement('div'); host.id = 'toast-host'; host.className = 'toast-host'; host.setAttribute('aria-live', 'polite'); document.body.appendChild(host); }
    const t = tone || 'info';
    const ic = { success: 'check', warn: 'warn', error: 'warn', info: 'info' }[t] || 'info';
    const el = document.createElement('div');
    el.className = 'toast ' + t;
    el.setAttribute('role', t === 'error' ? 'alert' : 'status');
    el.innerHTML = icon(ic) + '<span>' + esc(text) + '</span><button type="button" class="toast-x" aria-label="Tutup">' + icon('close') + '</button>';
    const remove = () => { el.classList.add('out'); setTimeout(() => el.remove(), 180); };
    el.querySelector('.toast-x').addEventListener('click', remove);
    host.appendChild(el);
    setTimeout(remove, t === 'error' ? 9000 : 5000);
  }
  function clearOverlays() {
    $$('.modal-backdrop').forEach(n => (n._close ? n._close(false) : n.remove()));
    const h = document.getElementById('toast-host'); if (h) h.innerHTML = '';
  }

  /* ---------- Modal konfirmasi (pengganti window.confirm, gaya konsisten dengan dashboard) ----------
   * confirmDialog({ title, message, confirmText, cancelText, tone:'danger'|'default', icon }) → Promise<boolean> */
  function confirmDialog(opts) {
    const o = Object.assign({ title: 'Konfirmasi', message: '', confirmText: 'Lanjutkan', cancelText: 'Batal', tone: 'default', icon: 'info' }, opts || {});
    return new Promise(resolve => {
      const prevFocus = document.activeElement;
      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop';
      wrap.innerHTML = '<div class="modal' + (o.tone === 'danger' ? ' danger' : '') + '" role="alertdialog" aria-modal="true" aria-labelledby="modal-t" aria-describedby="modal-d">' +
        '<div class="modal-body"><span class="modal-ic">' + icon(o.icon) + '</span><div><h3 id="modal-t">' + esc(o.title) + '</h3>' + (o.message ? '<p id="modal-d">' + esc(o.message) + '</p>' : '') + '</div></div>' +
        '<div class="modal-foot"><button type="button" class="btn" data-r="0">' + esc(o.cancelText) + '</button>' +
        '<button type="button" class="btn ' + (o.tone === 'danger' ? 'danger-solid' : 'primary') + '" data-r="1">' + esc(o.confirmText) + '</button></div></div>';
      const close = val => { document.removeEventListener('keydown', onKey, true); wrap.remove(); if (prevFocus && prevFocus.focus) prevFocus.focus(); resolve(val); };
      const onKey = e => {
        if (e.key === 'Escape') { e.preventDefault(); close(false); }
        else if (e.key === 'Tab') { const b = $$('button', wrap); const i = b.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); b[b.length - 1].focus(); } else if (!e.shiftKey && i === b.length - 1) { e.preventDefault(); b[0].focus(); } }
      };
      wrap._close = close;
      wrap.addEventListener('click', e => { if (e.target === wrap) close(false); const b = e.target.closest('[data-r]'); if (b) close(b.dataset.r === '1'); });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(wrap);
      $('[data-r="1"]', wrap).focus();
    });
  }

  root.AsystUI = { state, onChange, emit, ref, todayISO, loadDataset, filteredIds, scopeIds, filterSummary, pmNames, projectPMs,
    esc, $, $$, lifecycleBadge, riskBadge, riskMeta, toneBadge, reportStatusBadge, na, pct, pbar, miniBar, deltaCell, projLink, icon,
    datasetChip, datasetBanner, sortRows, th, bindSort, download, confirmDialog, toast, clearOverlays, resetState };
})(window);

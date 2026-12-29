/* Model data: memvalidasi bentuk dataset, membangun indeks, dan menurunkan atribut
 * (status siklus proyek, kategori risiko tercatat, tahap milestone) dengan aturan yang terdokumentasi.
 * Tidak ada nilai sumber yang diubah; atribut turunan selalu disimpan di field terpisah.
 */
(function (root) {
  'use strict';
  const D = root.AsystDates;

  const LIFECYCLE = ['On Progress', 'Hold', 'Done'];
  const RISK_LEVELS = [
    { id: 'high', label: 'At Risk (tercatat)', short: 'At Risk', tone: 'red' },
    { id: 'note', label: 'Risk di catatan detail', short: 'Catatan risk', tone: 'amber' },
    { id: 'none', label: 'Tidak ada risk tercatat', short: 'Tidak ada risk', tone: 'neutral' },
  ];

  /* Penulisan STATUS laporan diseragamkan: Hold / On Track / At Risk (teks asli disimpan di statusRaw). */
  function normalizeStatus(raw) {
    if (raw == null) return null;
    const t = String(raw).trim();
    if (!t) return null;
    const l = t.toLowerCase();
    if (/hold/.test(l)) return 'Hold';
    if (/\brisk\b/.test(l)) return 'At Risk';
    if (/^(on\s*)?track$|^ontrack$/.test(l)) return 'On Track';
    if (/^done$/.test(l) || /^done\s*go\s*-?\s*live/.test(l)) return 'Done';
    if (/^in\s*progress$/.test(l)) return 'In Progress';
    if (/^internal\s*test$/.test(l)) return 'Internal Test';
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  /* Status proyek (dari snapshot High Level):
   *  Done        : Done >= 100%  ATAU STATUS "Done" / "Done golive ..."
   *  Hold        : STATUS laporan "Hold"
   *  On Progress : selain itu
   * (Backlog hanya dipakai untuk status milestone/deliverable.) */
  function lifecycleOf(s) {
    const st = (s.statusRaw != null ? s.statusRaw : s.statusReport || '').trim();
    if ((s.done || 0) >= 100 || /^done$/i.test(st) || /done\s*go\s*-?\s*live/i.test(st)) return 'Done';
    if (/hold/i.test(st)) return 'Hold';
    return 'On Progress';
  }

  /* Risk TERCATAT (bukan hasil analisis):
   *  high : STATUS laporan "At Risk" / "Risk"
   *  note : STATUS lain, tetapi slide detail periode yang sama memiliki bagian "Risk"
   *  none : tidak ada */
  function riskOf(s, hasRiskNote) {
    const st = (s.statusRaw != null ? s.statusRaw : s.statusReport || '').toLowerCase();
    if (/\brisk\b/.test(st)) return 'high';
    if (hasRiskNote) return 'note';
    return 'none';
  }

  /* Tahap milestone, diturunkan dari nama (untuk pengelompokan tampilan). Kelompok asli laporan tetap di field group. */
  const STAGES = ['Preparation', 'Analisis & Desain', 'Development', 'Testing', 'UAT', 'CAB', 'Go Live', 'Pasca Go Live', 'Lainnya'];
  function stageOf(m) {
    const n = (m.name + ' ' + (m.group || '')).toLowerCase();
    const name = m.name.toLowerCase();
    if (/\bcab\b/.test(name)) return 'CAB';
    if (/go[\s-]?live|golive|deploy|release|production deployment/.test(name) && !/deploy to dev|server dev/.test(name)) return 'Go Live';
    if (/\buat\b|re-?uat/.test(name) && !/bug fixing multi/.test(name)) return 'UAT';
    if (/handover|bast|pir|babysitting|training|sharing knowledge|warranty|documentation & kt|hyper/.test(name)) return 'Pasca Go Live';
    if (/test|retest|re-test|verification|final report|final result/.test(name)) return 'Testing';
    if (/kick ?off|initiation|project brief|preparation|persiapan|koordinasi|internal meeting|requirement|infra readiness|pre-requisites/.test(name)) return 'Preparation';
    if (/analis|analyst|design|desain|ui\/ux|mockup|crs|fsd|figma|workshop|mapping|assessment/.test(n) && !/^development/.test(name)) return 'Analisis & Desain';
    if (/develop|dev |\bbe\b|\bfe\b|api|parser|integrasi|integration|enhancement|setup|install|config|remediasi|fixing|migration|create|cms|input/.test(n)) return 'Development';
    return 'Lainnya';
  }

  /* Status milestone: pakai kolom Status laporan bila ada; bila tidak, turunkan dari progres. */
  function milestoneStatus(m) {
    if (m.statusReport) {
      const s = m.statusReport.toLowerCase();
      let norm = 'On Progress';
      if (/done|completed/.test(s)) norm = 'Done';
      else if (/backlog|not started/.test(s)) norm = 'Backlog';
      else if (/delay/.test(s)) norm = 'On Progress';
      return { status: norm, source: 'report', raw: m.statusReport };
    }
    if (m.progress == null) return { status: null, source: 'none', raw: null };
    const st = m.progress >= 100 ? 'Done' : m.progress <= 0 ? 'Backlog' : 'On Progress';
    return { status: st, source: 'derived', raw: null };
  }

  function validate(ds) {
    const errors = [];
    ['periods', 'projects', 'snapshots'].forEach(k => { if (!Array.isArray(ds[k])) errors.push('Bagian "' + k + '" wajib berupa daftar.'); });
    if (errors.length) return errors;
    const pids = new Set(ds.projects.map(p => p.id));
    const per = new Set(ds.periods.map(p => p.id));
    const seen = new Set();
    ds.snapshots.forEach((s, i) => {
      if (!pids.has(s.projectId)) errors.push('Snapshot #' + (i + 1) + ': projectId "' + s.projectId + '" tidak ada di daftar proyek.');
      if (!per.has(s.period)) errors.push('Snapshot #' + (i + 1) + ': periode "' + s.period + '" tidak terdaftar.');
      const k = s.projectId + '|' + s.period;
      if (seen.has(k)) errors.push('Snapshot ganda untuk ' + k + '.');
      seen.add(k);
      ['backlog', 'inProgress', 'done'].forEach(f => {
        if (s[f] != null && (typeof s[f] !== 'number' || s[f] < 0 || s[f] > 100)) errors.push('Snapshot ' + k + ': ' + f + ' harus angka 0–100.');
      });
    });
    (ds.milestones || []).forEach((m, i) => { if (!pids.has(m.projectId)) errors.push('Milestone #' + (i + 1) + ': projectId tidak dikenal (' + m.projectId + ').'); });
    (ds.notes || []).forEach((n, i) => {
      if (!pids.has(n.projectId)) errors.push('Catatan #' + (i + 1) + ': projectId tidak dikenal (' + n.projectId + ').');
      if (!['note', 'risk', 'issue', 'next'].includes(n.type)) errors.push('Catatan #' + (i + 1) + ': type harus note/risk/issue/next.');
    });
    return errors;
  }

  function build(ds) {
    const errors = validate(ds);
    if (errors.length) { const e = new Error('Dataset tidak valid'); e.details = errors; throw e; }
    const periods = ds.periods.slice().sort((a, b) => (a.order || 0) - (b.order || 0) || a.id.localeCompare(b.id));
    const periodIndex = new Map(periods.map((p, i) => [p.id, i]));
    const projects = ds.projects.map(p => Object.assign({}, p));
    const projectById = new Map(projects.map(p => [p.id, p]));
    const notes = (ds.notes || []).map(n => Object.assign({}, n, n.type === 'issue' ? { type: 'risk' } : null)); // Dampak/kendala termasuk Risk Project
    const notesBy = new Map();
    notes.forEach(n => { const k = n.projectId + '|' + n.period; if (!notesBy.has(k)) notesBy.set(k, []); notesBy.get(k).push(n); });
    const fallbackYear = (p) => parseInt(String(p).slice(0, 4), 10) || 2026;

    const snapshots = ds.snapshots.map(s => {
      const k = s.projectId + '|' + s.period;
      const hasRisk = (notesBy.get(k) || []).some(n => n.type === 'risk');
      const o = Object.assign({}, s);
      o.statusRaw = s.statusRaw != null ? s.statusRaw : s.statusReport;
      o.statusReport = normalizeStatus(o.statusRaw);
      o.lifecycle = lifecycleOf(o);
      o.risk = riskOf(o, hasRisk);
      o.uatParsed = D.parse(s.uatDate, { fallbackYear: fallbackYear(s.period) });
      o.releaseParsed = D.parse(s.planRelease, { fallbackYear: fallbackYear(s.period) });
      o.sum = ['backlog', 'inProgress', 'done'].reduce((a, f) => a + (s[f] || 0), 0);
      return o;
    });
    const snapBy = new Map(snapshots.map(s => [s.projectId + '|' + s.period, s]));
    const milestones = (ds.milestones || []).map(m => {
      const o = Object.assign({}, m);
      const st = milestoneStatus(m);
      o.status = st.status; o.statusSource = st.source;
      o.stage = stageOf(m);
      o.dueParsed = D.parse(m.dueText, { fallbackYear: fallbackYear(m.period) });
      o.actualParsed = D.parse(m.actualText, { fallbackYear: fallbackYear(m.period) });
      return o;
    });
    const msBy = new Map();
    milestones.forEach(m => { const k = m.projectId + '|' + m.period; if (!msBy.has(k)) msBy.set(k, []); msBy.get(k).push(m); });
    msBy.forEach(list => list.sort((a, b) => (a.seq || 0) - (b.seq || 0)));
    const planActual = (ds.planActual || []).slice();
    projects.forEach(p => { if (!Array.isArray(p.pms)) p.pms = root.asystCanonicalPMs ? root.asystCanonicalPMs(p.pm) : (p.pm ? [p.pm] : []); if (p.pms.length) p.pm = p.pms.join(' & '); });
    const detailPeriods = periods.filter(p => milestones.some(m => m.period === p.id) || notes.some(n => n.period === p.id)).map(p => p.id);
    const meta = Object.assign({}, ds.meta || {});
    if (detailPeriods.length) meta.detailPeriod = detailPeriods[detailPeriods.length - 1];
    const autoPeriods = new Set(periods.filter(p => p.auto).map(p => p.id));

    return {
      meta, detailPeriods, autoPeriods, periods, periodIndex, projects, projectById, snapshots, snapBy,
      milestones, msBy, notes, notesBy, planActual, dataQuality: ds.dataQuality || [],
      snap(pid, per) { return snapBy.get(pid + '|' + per) || null; },
      ms(pid, per) { return msBy.get(pid + '|' + per) || []; },
      notesOf(pid, per, type) { return (notesBy.get(pid + '|' + per) || []).filter(n => !type || n.type === type); },
      latestDetailPeriod(pid) {
        for (let i = periods.length - 1; i >= 0; i--) {
          const k = pid + '|' + periods[i].id;
          if (msBy.has(k) || notesBy.has(k)) return periods[i].id;
        }
        return null;
      },
      periodLabel(id) { const p = periods.find(x => x.id === id); return p ? p.label : id; },
    };
  }

  root.AsystModel = { build, validate, lifecycleOf, riskOf, normalizeStatus, stageOf, milestoneStatus, LIFECYCLE, RISK_LEVELS, STAGES };
})(typeof window !== 'undefined' ? window : globalThis);

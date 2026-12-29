/* Logika analisis — fungsi murni di atas model (AsystModel.build).
 * Prinsip: setiap hasil membawa data pendukungnya (periode, nilai sumber) dan tidak menyimpulkan
 * "terlambat"/"bermasalah" tanpa bukti tercatat. Indikator analisis selalu dibedakan dari risiko tercatat.
 */
(function (root) {
  'use strict';
  const D = root.AsystDates;
  const round1 = v => v == null ? null : Math.round(v * 10) / 10;
  const fmtPct = v => v == null ? '—' : (Math.round(v * 10) / 10).toLocaleString('id-ID') + '%';
  const fmtPP = v => v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(Math.round(v * 10) / 10).toLocaleString('id-ID') + ' pp';

  function periodRange(model, fromId, toId) {
    const a = model.periodIndex.get(fromId), b = model.periodIndex.get(toId);
    const lo = Math.min(a, b), hi = Math.max(a, b);
    return model.periods.slice(lo, hi + 1);
  }

  /* 1. Perubahan progres antar-periode (poin persentase) */
  function progressChange(model, pid, perA, perB) {
    const a = model.snap(pid, perA), b = model.snap(pid, perB);
    const prev = a ? a.done : null, cur = b ? b.done : null;
    const prevV = a ? (a.done || 0) : null, curV = b ? (b.done || 0) : null;
    return {
      projectId: pid, from: perA, to: perB, prev: prevV, cur: curV,
      delta: (a && b) ? round1(curV - prevV) : null,
      prevLifecycle: a ? a.lifecycle : null, curLifecycle: b ? b.lifecycle : null,
      prevStatus: a ? a.statusReport : null, curStatus: b ? b.statusReport : null,
      rawPrev: prev, rawCur: cur,
      missing: !a ? 'from' : !b ? 'to' : null,
    };
  }

  /* Riwayat per proyek: baris untuk setiap periode, dibandingkan dengan periode sebelumnya yang tersedia. */
  function history(model, pid) {
    const rows = [];
    let prevSnap = null, prevPer = null;
    model.periods.forEach(p => {
      const s = model.snap(pid, p.id);
      if (!s) { rows.push({ period: p.id, missing: true }); return; }
      const row = {
        period: p.id, prevPeriod: prevPer, prev: prevSnap ? (prevSnap.done || 0) : null, cur: s.done || 0,
        delta: prevSnap ? round1((s.done || 0) - (prevSnap.done || 0)) : null,
        inProgress: s.inProgress, backlog: s.backlog,
        lifecycle: s.lifecycle, prevLifecycle: prevSnap ? prevSnap.lifecycle : null,
        statusReport: s.statusReport, prevStatusReport: prevSnap ? prevSnap.statusReport : null,
        uatDate: s.uatDate, planRelease: s.planRelease, sourcePage: s.sourcePage,
        explain: [],
      };
      if (prevSnap) {
        if (prevSnap.lifecycle !== s.lifecycle) row.explain.push('Status siklus: ' + prevSnap.lifecycle + ' → ' + s.lifecycle);
        if ((prevSnap.statusReport || '') !== (s.statusReport || '')) row.explain.push('Status laporan: ' + (prevSnap.statusReport || '—') + ' → ' + (s.statusReport || '—'));
        if ((prevSnap.uatDate || '') !== (s.uatDate || '')) row.explain.push('UAT DATE: ' + (prevSnap.uatDate || '—') + ' → ' + (s.uatDate || '—'));
        if ((prevSnap.planRelease || '') !== (s.planRelease || '')) row.explain.push('PLAN RELEASE: ' + (prevSnap.planRelease || '—') + ' → ' + (s.planRelease || '—'));
        if ((prevSnap.inProgress || 0) !== (s.inProgress || 0) || (prevSnap.backlog || 0) !== (s.backlog || 0))
          row.explain.push('Komposisi: Backlog ' + fmtPct(prevSnap.backlog || 0) + '→' + fmtPct(s.backlog || 0) + ', In Progress ' + fmtPct(prevSnap.inProgress || 0) + '→' + fmtPct(s.inProgress || 0));
      }
      if (prevPer && model.periodIndex.get(p.id) - model.periodIndex.get(prevPer) > 1) row.gap = true;
      rows.push(row);
      prevSnap = s; prevPer = p.id;
    });
    return rows;
  }

  /* 2. Kestabilan progres: Done% identik pada n periode laporan berurutan yang berakhir di endPer.
   * Proyek berstatus Done dikecualikan (nilai tetap 100% memang diharapkan). */
  function stagnation(model, pids, endPer, n) {
    const endIdx = model.periodIndex.get(endPer);
    if (endIdx == null || n < 2 || endIdx - n + 1 < 0) return { periods: [], items: [], insufficient: true };
    const pers = model.periods.slice(endIdx - n + 1, endIdx + 1).map(p => p.id);
    const items = [];
    pids.forEach(pid => {
      const snaps = pers.map(p => model.snap(pid, p));
      if (snaps.some(s => !s)) return;
      const vals = snaps.map(s => s.done || 0);
      const last = snaps[snaps.length - 1];
      if (last.lifecycle === 'Done') return;
      if (vals.every(v => v === vals[0])) {
        // hitung panjang total runtun (bisa lebih panjang dari n)
        let run = 0;
        for (let i = endIdx; i >= 0; i--) { const s = model.snap(pid, model.periods[i].id); if (!s || (s.done || 0) !== vals[0]) break; run++; }
        items.push({ projectId: pid, value: vals[0], periods: pers, run, statusReport: last.statusReport, lifecycle: last.lifecycle, risk: last.risk,
          ipChanged: snaps.some(s => (s.inProgress || 0) !== (snaps[0].inProgress || 0)) });
      }
    });
    items.sort((a, b) => b.run - a.run);
    return { periods: pers, items, insufficient: false };
  }

  /* 3. Perubahan status antarperiode */
  function statusTransitions(model, pids, perA, perB) {
    const L = root.AsystModel.LIFECYCLE;
    const matrix = {}; L.concat(['(tidak ada)']).forEach(a => { matrix[a] = {}; L.concat(['(tidak ada)']).forEach(b => { matrix[a][b] = []; }); });
    const reportChanges = [];
    pids.forEach(pid => {
      const a = model.snap(pid, perA), b = model.snap(pid, perB);
      if (!a && !b) return;
      const la = a ? a.lifecycle : '(tidak ada)', lb = b ? b.lifecycle : '(tidak ada)';
      matrix[la][lb].push(pid);
      if (a && b && (a.statusReport || '') !== (b.statusReport || '')) reportChanges.push({ projectId: pid, from: a.statusReport, to: b.statusReport });
      if (a && b && a.risk !== b.risk) reportChanges.push({ projectId: pid, riskFrom: a.risk, riskTo: b.risk });
    });
    return { matrix, reportChanges, from: perA, to: perB };
  }

  /* Tren rata-rata Done% per periode. cohort=true -> hanya proyek yang punya data di semua periode rentang. */
  function averageTrend(model, pids, fromPer, toPer, cohort) {
    const pers = periodRange(model, fromPer, toPer);
    let set = pids;
    if (cohort) set = pids.filter(pid => pers.every(p => model.snap(pid, p.id)));
    const rows = pers.map(p => {
      const vals = set.map(pid => model.snap(pid, p.id)).filter(Boolean).map(s => s.done || 0);
      const n = vals.length;
      const mean = n ? vals.reduce((a, b) => a + b, 0) / n : null;
      const sorted = vals.slice().sort((a, b) => a - b);
      const median = n ? (n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2) : null;
      return { period: p.id, n, mean: round1(mean), median: round1(median), min: n ? sorted[0] : null, max: n ? sorted[n - 1] : null };
    });
    return { rows, projectIds: set, cohort };
  }

  /* Indikator jadwal untuk satu milestone (hasil analisis dashboard, bukan status laporan). */
  function scheduleIndicator(m, ref, soonDays) {
    soonDays = soonDays == null ? 14 : soonDays;
    const due = m.dueParsed, act = m.actualParsed;
    const done = m.status === 'Done';
    if (act && act.start) {
      if (due && due.start) {
        const v = variance(due, act);
        if (v.days === 0) return { code: 'ontime', tone: 'green', label: 'Realisasi dalam rentang target', detail: v.text };
        if (v.days < 0) return { code: 'early', tone: 'green', label: 'Realisasi lebih awal ' + Math.abs(v.days) + ' hari', detail: v.text };
        return { code: 'after', tone: 'amber', label: 'Realisasi ' + v.days + ' hari setelah target', detail: v.text };
      }
      return { code: 'actual', tone: 'green', label: 'Realisasi tercatat', detail: 'Target tidak berupa tanggal (' + (m.dueText || '—') + ')' };
    }
    if (done) return { code: 'done-noactual', tone: 'green', label: 'Selesai — tanggal realisasi tidak tercatat', detail: 'Selisih target–realisasi tidak dapat dihitung' };
    if (!due || !due.start) return { code: 'nodate', tone: 'neutral', label: 'Target belum berupa tanggal', detail: 'Due date: ' + (m.dueText || '—') };
    const daysToEnd = D.diffDays(due.end, ref);
    if (daysToEnd < 0) return { code: 'passed', tone: 'amber', label: 'Melewati target, realisasi belum tercatat', detail: 'Batas target ' + D.fmt(due.end) + ' (' + Math.abs(daysToEnd) + ' hari sebelum tanggal acuan). Perlu konfirmasi PM; belum tentu terlambat.' };
    if (daysToEnd <= soonDays) return { code: 'soon', tone: 'blue', label: 'Jatuh tempo ≤ ' + soonDays + ' hari', detail: 'Batas target ' + D.fmt(due.end) };
    return { code: 'future', tone: 'neutral', label: 'Belum jatuh tempo', detail: 'Batas target ' + D.fmt(due.end) };
  }

  /* Selisih target vs realisasi. Target berpresisi minggu/bulan dianggap rentang: realisasi di dalam rentang = 0 hari. */
  function variance(due, act) {
    const a = act.start;
    if (due.precision === 'day') {
      const d = D.diffDays(a, due.start);
      return { days: d, text: 'Realisasi ' + D.fmt(a) + ' vs target ' + D.fmt(due.start) + ' → ' + (d > 0 ? '+' : '') + d + ' hari' };
    }
    if (a >= due.start && a <= due.end) return { days: 0, text: 'Realisasi ' + D.fmt(a) + ' berada dalam rentang target ' + D.fmtParsed(due) };
    if (a > due.end) { const d = D.diffDays(a, due.end); return { days: d, text: 'Realisasi ' + D.fmt(a) + ' setelah batas akhir target ' + D.fmt(due.end) + ' → +' + d + ' hari' }; }
    const d = D.diffDays(a, due.start);
    return { days: d, text: 'Realisasi ' + D.fmt(a) + ' sebelum awal rentang target ' + D.fmt(due.start) + ' → ' + d + ' hari' };
  }

  /* 4. Target vs realisasi: milestone yang punya keduanya + kurva rencana/aktual dari laporan. */
  function targetVsActual(model, pids, per) {
    const set = new Set(pids);
    const rows = [];
    model.milestones.forEach(m => {
      if (!set.has(m.projectId) || (per && m.period !== per)) return;
      if (m.actualParsed && m.actualParsed.start && m.dueParsed && m.dueParsed.start) {
        const v = variance(m.dueParsed, m.actualParsed);
        rows.push({ projectId: m.projectId, milestone: m, days: v.days, text: v.text });
      }
    });
    const curves = model.planActual.filter(p => set.has(p.projectId) && (!per || p.period === per));
    const delays = model.milestones.filter(m => set.has(m.projectId) && (!per || m.period === per) && /delay/i.test(m.statusReport || ''));
    const withActual = rows.length;
    const doneNoActual = model.milestones.filter(m => set.has(m.projectId) && (!per || m.period === per) && m.status === 'Done' && !(m.actualParsed && m.actualParsed.start)).length;
    return { rows, curves, delays, withActual, doneNoActual };
  }

  /* 5. Ringkasan milestone */
  function milestoneSummary(model, pids, per) {
    const set = new Set(pids);
    const list = model.milestones.filter(m => set.has(m.projectId) && (!per || m.period === per));
    const count = { Done: 0, 'On Progress': 0, Backlog: 0, unknown: 0 };
    const byProject = new Map();
    const byStage = new Map();
    list.forEach(m => {
      const k = m.status || 'unknown';
      count[k] = (count[k] || 0) + 1;
      if (!byProject.has(m.projectId)) byProject.set(m.projectId, { Done: 0, 'On Progress': 0, Backlog: 0, unknown: 0, total: 0, derived: 0 });
      const b = byProject.get(m.projectId); b[k]++; b.total++; if (m.statusSource === 'derived') b.derived++;
      if (!byStage.has(m.stage)) byStage.set(m.stage, { Done: 0, 'On Progress': 0, Backlog: 0, unknown: 0, total: 0 });
      const s = byStage.get(m.stage); s[k]++; s.total++;
    });
    const total = list.length;
    const pct = k => total ? round1(count[k] / total * 100) : null;
    return { total, count, pct: { Done: pct('Done'), 'On Progress': pct('On Progress'), Backlog: pct('Backlog'), unknown: pct('unknown') },
      byProject, byStage, derivedCount: list.filter(m => m.statusSource === 'derived').length };
  }

  /* 6. Jadwal UAT / CAB / Go Live */
  function scheduleEvents(model, pids, per, ref, soonDays) {
    soonDays = soonDays == null ? 30 : soonDays;
    const set = new Set(pids);
    const ev = [];
    model.milestones.forEach(m => {
      if (!set.has(m.projectId) || m.period !== per) return;
      if (!['UAT', 'CAB', 'Go Live'].includes(m.stage)) return;
      ev.push(eventFromMilestone(m, ref, soonDays));
    });
    // UAT DATE dari tabel High Level (bila tidak ada milestone UAT pada proyek & periode tsb)
    pids.forEach(pid => {
      const s = model.snap(pid, per);
      if (!s) return;
      const hasMsUat = model.ms(pid, per).some(m => m.stage === 'UAT');
      // UAT DATE kosong tidak boleh membuat PLAN RELEASE di bawah ikut terlewati.
      if (s.uatDate && !/^[—-]$/.test(s.uatDate.trim())) ev.push({
        projectId: pid, kind: 'UAT', name: 'UAT DATE (tabel High Level)', source: 'high-level', target: s.uatParsed, targetText: s.uatDate,
        actual: null, progress: null, statusRaw: s.statusReport, duplicateOfMilestone: hasMsUat,
        state: highLevelUatState(s, ref, soonDays),
      });
      const rel = s.releaseParsed;
      if (rel && rel.start) {
        ev.push({ projectId: pid, kind: 'Go Live', name: 'PLAN RELEASE (tabel High Level)', source: 'high-level', target: rel, targetText: s.planRelease,
          actual: null, progress: null, statusRaw: s.statusReport, state: highLevelReleaseState(s, ref, soonDays) });
      }
    });
    pids.forEach(pid => {
      const s = model.snap(pid, per);
      const s2 = s && s.releaseParsed;
      if (s && (!s2 || !s2.start) && s.planRelease && !/single platform/i.test(s.planRelease) && !/^[—-]$/.test(s.planRelease)) {
        ev.push({ projectId: pid, kind: 'Go Live', name: 'PLAN RELEASE (tabel High Level)', source: 'high-level', target: s.releaseParsed, targetText: s.planRelease,
          actual: null, progress: null, statusRaw: s.statusReport, state: { code: 'nodate', label: 'Bukan tanggal: "' + s.planRelease + '"', tone: 'neutral' } });
      }
    });
    return ev;
  }

  function eventFromMilestone(m, ref, soonDays) {
    let state;
    const act = m.actualParsed && m.actualParsed.start;
    const due = m.dueParsed;
    if (act) state = { code: 'done-actual', tone: 'green', label: 'Terlaksana — realisasi tercatat ' + D.fmt(m.actualParsed.start) };
    else if (m.status === 'Done') state = { code: 'done', tone: 'green', label: 'Selesai (progres 100%) — tanggal realisasi tidak tercatat' };
    else if (!due || !due.start) state = { code: 'nodate', tone: 'neutral', label: 'Target belum ditetapkan (' + (m.dueText || '—') + ')' };
    else {
      const dEnd = D.diffDays(due.end, ref), dStart = D.diffDays(due.start, ref);
      if (dEnd < 0) state = { code: 'passed', tone: 'amber', label: 'Target terlewati, realisasi belum tercatat — perlu konfirmasi' };
      else if (dStart <= soonDays) state = { code: 'upcoming', tone: 'blue', label: (dStart <= 0 ? 'Dalam rentang target' : 'Akan datang (' + dStart + ' hari)') };
      else state = { code: 'future', tone: 'neutral', label: 'Terjadwal' };
      if (m.progress > 0 && m.progress < 100) state.label += ' · progres ' + m.progress + '%';
    }
    if (/delay/i.test(m.statusReport || '')) state = Object.assign({}, state, { tone: 'red', label: 'Status laporan: Delay · ' + state.label, reportedDelay: true });
    return { projectId: m.projectId, kind: m.stage, name: m.name, group: m.group, source: 'milestone', target: due, targetText: m.dueText,
      actual: m.actualParsed, actualText: m.actualText, actualSource: m.actualSource, progress: m.progress, statusRaw: m.statusReport, statusSource: m.statusSource, state };
  }
  function highLevelUatState(s, ref, soonDays) {
    const t = s.uatParsed;
    if (!t || !t.start) return { code: 'nodate', tone: 'neutral', label: 'Bukan tanggal: "' + s.uatDate + '"' };
    if (s.lifecycle === 'Done') return { code: 'done', tone: 'green', label: 'Proyek berstatus Done; tanggal realisasi UAT tidak tercatat di High Level' };
    const dEnd = D.diffDays(t.end, ref), dStart = D.diffDays(t.start, ref);
    if (dEnd < 0) return { code: 'passed', tone: 'amber', label: 'Tanggal di kolom UAT DATE sudah lewat; kolom ini tidak mencatat status UAT — lihat milestone/catatan' };
    if (dStart <= soonDays) return { code: 'upcoming', tone: 'blue', label: dStart <= 0 ? 'Dalam rentang target' : 'Akan datang (' + dStart + ' hari)' };
    return { code: 'future', tone: 'neutral', label: 'Terjadwal' };
  }
  function highLevelReleaseState(s, ref, soonDays) {
    const t = s.releaseParsed;
    if (s.lifecycle === 'Done') return { code: 'done', tone: 'green', label: 'Proyek berstatus Done' };
    const dEnd = D.diffDays(t.end, ref), dStart = D.diffDays(t.start, ref);
    if (dEnd < 0) return { code: 'passed', tone: 'amber', label: 'Tanggal rencana rilis sudah lewat; realisasi rilis tidak tercatat di High Level — perlu konfirmasi' };
    if (dStart <= soonDays) return { code: 'upcoming', tone: 'blue', label: dStart <= 0 ? 'Dalam rentang target' : 'Akan datang (' + dStart + ' hari)' };
    return { code: 'future', tone: 'neutral', label: 'Terjadwal' };
  }

  /* Perubahan teks jadwal (UAT DATE / PLAN RELEASE) antarperiode dari tabel High Level */
  function scheduleTextChanges(model, pids, fromPer, toPer) {
    const pers = periodRange(model, fromPer, toPer).map(p => p.id);
    const out = [];
    pids.forEach(pid => {
      let prev = null;
      pers.forEach(per => {
        const s = model.snap(pid, per);
        if (!s) return;
        if (prev) {
          ['uatDate', 'planRelease'].forEach(f => {
            if ((prev.s[f] || '') !== (s[f] || '')) out.push({ projectId: pid, field: f === 'uatDate' ? 'UAT DATE' : 'PLAN RELEASE', from: prev.s[f], to: s[f], fromPer: prev.per, toPer: per });
          });
        }
        prev = { s, per };
      });
    });
    return out;
  }

  /* Ekstrak tanggal dari teks Next Action, mis. "[8 Oct 26]" atau "per 8 oct 26" */
  function dateInText(text, year) {
    const re = /(\d{1,2}\s?(?:jan|feb|mar|apr|mei|may|jun|jul|agu|aug|sep|okt|oct|nov|des|dec)[a-z]*\.?\s?\d{2,4})|(W\d\s(?:jan|feb|mar|apr|mei|may|jun|jul|agu|aug|sep|okt|oct|nov|des|dec)[a-z]*\s?\d{2,4})/ig;
    const m = text.match(re);
    if (!m) return null;
    const p = D.parse(m[m.length - 1], { fallbackYear: year });
    return p.start ? p : null;
  }

  /* Bagian "Perlu diperhatikan": setiap item membawa alasan & bukti. */
  function attention(model, pids, per, ref, opts) {
    opts = Object.assign({ stagnantN: 3, uatDays: 30 }, opts || {});
    const items = new Map();
    const add = (pid, cat, reason, evidence) => {
      if (!items.has(pid)) items.set(pid, { projectId: pid, reasons: [] });
      items.get(pid).reasons.push({ cat, reason, evidence });
    };
    const st = stagnation(model, pids, per, opts.stagnantN);
    st.items.forEach(it => add(it.projectId, 'stagnant', 'Progres Done tidak berubah (' + fmtPct(it.value) + ') selama ' + it.run + ' periode laporan berurutan',
      'Periode: ' + it.periods.map(p => model.periodLabel(p)).join(', ') + (it.ipChanged ? ' · porsi In Progress berubah' : '') + '. Perlu ditinjau bersama catatan proyek untuk konteksnya.'));
    scheduleEvents(model, pids, per, ref, opts.uatDays).forEach(e => {
      if (e.kind === 'UAT' && e.state.code === 'upcoming' && !e.duplicateOfMilestone)
        add(e.projectId, 'uat', 'UAT mendekat: ' + D.fmtParsed(e.target), 'Sumber: ' + (e.source === 'milestone' ? 'milestone "' + e.name + '" (due ' + e.targetText + ')' : 'kolom UAT DATE "' + e.targetText + '"'));
    });
    const tva = targetVsActual(model, pids, per);
    tva.rows.filter(r => r.days !== 0).forEach(r => add(r.projectId, 'variance', 'Realisasi berbeda dari target: ' + r.milestone.name, r.text));
    tva.curves.filter(c => c.deviation).forEach(c => add(c.projectId, 'variance', 'Rencana vs aktual berbeda ' + (c.deviation > 0 ? '+' : '') + c.deviation + ' pp (' + c.label + ')', 'Planned ' + c.planned + '% · Actual ' + c.actual + '% (dari laporan)'));
    tva.delays.forEach(m => add(m.projectId, 'variance', 'Milestone berstatus "Delay" di laporan: ' + m.name, 'Target ' + m.dueText));
    pids.forEach(pid => {
      const issues = model.notesOf(pid, per, 'risk');
      if (issues.length) add(pid, 'issue', issues.length + ' risk tercatat di catatan proyek', issues.map(n => n.text).join(' • '));
      model.notesOf(pid, per, 'next').forEach(n => {
        if (/\bdone\b/i.test(n.text)) return;
        const d = dateInText(n.text, parseInt(per, 10) || 2026);
        if (d && D.diffDays(d.end, ref) < 0) add(pid, 'nextaction', 'Next Action bertanggal ' + D.fmtParsed(d) + ' sudah lewat; status tindak lanjut tidak tercatat', n.text);
      });
      const passed = model.ms(pid, per).filter(m => scheduleIndicator(m, ref).code === 'passed');
      if (passed.length) add(pid, 'passed', passed.length + ' milestone melewati target tanpa realisasi tercatat', passed.slice(0, 3).map(m => m.name + ' (' + m.dueText + ')').join('; ') + (passed.length > 3 ? '; …' : '') + '. Belum tentu terlambat — status realisasi perlu dikonfirmasi.');
    });
    return Array.from(items.values());
  }

  /* Proyek yang rilisnya sudah tertulis selesai ("Done …") sejak pertama kali tercatat: tidak ikut dianalisis. */
  function releasedBefore(model, pid) {
    const first = model.periods.map(p => model.snap(pid, p.id)).find(Boolean);
    return !!first && /^\s*done\b/i.test(first.planRelease || '');
  }

  /* Ringkasan temuan: { type, text: kesimpulan, detail: penjelasan singkat, list: daftar proyek terkait }. */
  function findings(model, pids, fromPer, toPer, ref, opts) {
    opts = Object.assign({ stagnantN: 3 }, opts || {});
    const out = [];
    const L = p => model.periodLabel(p);
    const name = id => { const p = model.projectById.get(id); return p.shortName + ' (' + p.pmo + ')'; };
    const pts = v => Math.abs(v).toLocaleString('id-ID') + ' poin';
    const avg = averageTrend(model, pids, fromPer, toPer, true);
    const r0 = avg.rows[0], r1 = avg.rows[avg.rows.length - 1];
    if (r0 && r1 && r0.n) {
      const d = round1(r1.mean - r0.mean);
      out.push({ type: 'trend', text: d ? 'Rata-rata progres proyek ' + (d > 0 ? 'naik' : 'turun') + ' dari ' + fmtPct(r0.mean) + ' menjadi ' + fmtPct(r1.mean) + '.' : 'Rata-rata progres proyek tetap di ' + fmtPct(r1.mean) + '.',
        detail: 'Dihitung dari ' + r1.n + ' proyek yang selalu ada di laporan ' + L(fromPer) + ' sampai ' + L(toPer) + '.' });
    }
    const ch = pids.map(pid => progressChange(model, pid, fromPer, toPer)).filter(c => c.delta != null);
    const up = ch.filter(c => c.delta > 0).sort((a, b) => b.delta - a.delta), down = ch.filter(c => c.delta < 0).sort((a, b) => a.delta - b.delta), same = ch.filter(c => c.delta === 0);
    if (ch.length) out.push({ type: 'change', text: up.length ? up.length + ' dari ' + ch.length + ' proyek mengalami kenaikan progres.' : 'Belum ada proyek yang progresnya naik.',
      detail: same.length === ch.length ? 'Semuanya masih sama seperti di laporan ' + L(fromPer) + '.' : [same.length ? same.length + ' proyek masih sama seperti di laporan ' + L(fromPer) : '', down.length ? down.length + ' proyek turun' : ''].filter(Boolean).join(', ').replace(/.$/, '$&.') });
    up.slice(0, 3).forEach(c => out.push({ type: 'up', projectId: c.projectId, text: name(c.projectId) + ' naik ' + pts(c.delta) + ', dari ' + fmtPct(c.prev) + ' menjadi ' + fmtPct(c.cur) + '.' }));
    down.forEach(c => out.push({ type: 'down', projectId: c.projectId, text: name(c.projectId) + ' turun ' + pts(c.delta) + ', dari ' + fmtPct(c.prev) + ' menjadi ' + fmtPct(c.cur) + '.',
      detail: 'Penurunan bisa terjadi karena cakupan berubah atau laporan dikoreksi. Tanyakan ke PM untuk memastikan.' }));
    const st = stagnation(model, pids, toPer, opts.stagnantN);
    if (!st.insufficient) {
      out.push(st.items.length ? { type: 'stagnant', text: 'Progres ' + st.items.length + ' proyek belum bergerak dalam ' + opts.stagnantN + ' laporan terakhir.', list: st.items.map(i => name(i.projectId) + ', tetap ' + fmtPct(i.value) + ' selama ' + i.run + ' laporan') }
        : { type: 'stagnant', text: 'Tidak ada proyek yang progresnya berhenti dalam ' + opts.stagnantN + ' laporan terakhir.' });
    }
    const tr = statusTransitions(model, pids, fromPer, toPer), none = '(tidak ada)';
    let moved = false;
    Object.keys(tr.matrix).forEach(a => Object.keys(tr.matrix[a]).forEach(b => {
      const ids = tr.matrix[a][b]; if (a === b || !ids.length) return;
      moved = true;
      out.push({ type: 'status', text: ids.length + ' proyek ' + (b === none ? 'tidak ada lagi di laporan ' + L(toPer) + '.' : a === none ? 'baru masuk di laporan ' + L(toPer) + '.' : 'berubah status dari ' + a + ' menjadi ' + b + '.'),
        list: ids.map(id => name(id) + (b === none ? ', status terakhir ' + a : a === none ? ', status ' + b : '')) });
    }));
    if (!moved && ch.length) out.push({ type: 'status', text: 'Status semua proyek masih sama seperti di laporan ' + L(fromPer) + '.' });
    targetVsActual(model, pids, model.meta.detailPeriod).curves.forEach(c => out.push({ type: 'curve', projectId: c.projectId,
      text: name(c.projectId) + (c.deviation < 0 ? ' tertinggal ' + pts(c.deviation) + ' dari rencana.' : c.deviation > 0 ? ' lebih cepat ' + pts(c.deviation) + ' dari rencana.' : ' berjalan sesuai rencana.'),
      detail: c.label + ': rencana ' + fmtPct(c.planned) + ', realisasi ' + fmtPct(c.actual) + '.' }));
    return out;
  }

  root.AsystAnalysis = { progressChange, history, stagnation, statusTransitions, averageTrend, scheduleIndicator, variance, targetVsActual,
    milestoneSummary, scheduleEvents, scheduleTextChanges, attention, findings, releasedBefore, dateInText, periodRange, fmtPct, fmtPP, round1 };
})(typeof window !== 'undefined' ? window : globalThis);

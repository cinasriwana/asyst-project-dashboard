/* Halaman 2 — Daftar Proyek */
(function (root) {
  'use strict';
  const U = root.AsystUI, A = root.AsystAnalysis, D = root.AsystDates;
  const { esc, state } = U;

  /* Informasi jadwal ringkas per proyek & periode, dengan sumber yang eksplisit */
  function scheduleInfo(m, pid, per) {
    const s = m.snap(pid, per);
    const ms = m.ms(pid, per);
    const uatMs = ms.filter(x => x.stage === 'UAT');
    const pendingUat = uatMs.find(x => x.status !== 'Done') || null;
    const uatTarget = pendingUat || uatMs[uatMs.length - 1] || null;
    const uatActual = uatMs.find(x => x.actualParsed && x.actualParsed.start) || null;
    const glMs = ms.filter(x => x.stage === 'Go Live');
    const glPending = glMs.find(x => x.status !== 'Done') || glMs[glMs.length - 1] || null;
    const p = m.projectById.get(pid);
    const out = {};
    if (uatTarget && uatTarget.dueParsed.start) out.uat = { text: uatTarget.dueText, parsed: uatTarget.dueParsed, src: 'Milestone "' + uatTarget.name + '"' };
    else if (s && s.uatDate && s.uatParsed.start) out.uat = { text: s.uatDate, parsed: s.uatParsed, src: 'Kolom UAT DATE (High Level)' };
    else if (uatTarget) out.uat = { text: uatTarget.dueText, parsed: uatTarget.dueParsed, src: 'Milestone "' + uatTarget.name + '"' };
    else if (s && s.uatDate && !/^[—-]$/.test(s.uatDate)) out.uat = { text: s.uatDate, parsed: s.uatParsed, src: 'Kolom UAT DATE (High Level)' };
    if (uatActual) out.uatActual = { text: D.fmtParsed(uatActual.actualParsed), src: uatActual.actualSource || 'Catatan proyek' };
    else if (uatMs.length && uatMs.every(x => x.status === 'Done')) out.uatDoneNoDate = true;
    if (p.goLiveTarget) out.golive = { text: p.goLiveTarget, parsed: D.parse(p.goLiveTarget), src: 'Header slide detail' };
    else if (glPending && glPending.dueParsed.start) out.golive = { text: glPending.dueText, parsed: glPending.dueParsed, src: 'Milestone "' + glPending.name + '"' };
    else if (s && s.planRelease && !/^[—-]$/.test(s.planRelease)) out.golive = { text: s.planRelease, parsed: s.releaseParsed, src: 'Kolom PLAN RELEASE (High Level)' };
    const glAct = glMs.find(x => x.actualParsed && x.actualParsed.start);
    if (glAct) out.goliveActual = { text: D.fmtParsed(glAct.actualParsed), src: glAct.actualSource };
    return out;
  }

  function render(el, params) {
    const m = state.model;
    if (params && params.risk === 'any') { state.filters.risk = 'any'; history.replaceState(null, '', '#/projects'); }
    const ids = U.filteredIds();
    const q = state.listQuery.trim().toLowerCase();
    const per = state.period;
    let rows = ids.map(id => {
      const p = m.projectById.get(id), s = m.snap(id, per);
      return { id, p, s, sch: scheduleInfo(m, id, per), notes: m.notesOf(id, per, 'note'), risks: m.notesOf(id, per, 'risk'), next: m.notesOf(id, per, 'next') };
    }).filter(r => !q || (r.p.pmo + ' ' + r.p.shortName + ' ' + (r.p.title || '') + ' ' + r.id).toLowerCase().includes(q));
    const order = { 'On Progress': 0, Hold: 1, Done: 2 };
    const getters = {
      pmo: r => parseInt(r.p.pmo.replace(/\D/g, ''), 10) * 100 + (r.id.length % 100),
      name: r => r.p.shortName,
      pm: r => (r.p.pm || null),
      progress: r => r.s.done || 0,
      status: r => order[r.s.lifecycle],
      risk: r => ({ high: 0, note: 1, none: 2 }[r.s.risk]),
      uat: r => r.sch.uat && r.sch.uat.parsed && r.sch.uat.parsed.start ? r.sch.uat.parsed.start.getTime() : null,
      golive: r => r.sch.golive && r.sch.golive.parsed && r.sch.golive.parsed.start ? r.sch.golive.parsed.start.getTime() : null,
    };
    rows = U.sortRows(rows, state.listSort.key, state.listSort.dir, getters);
    const total = rows.length, size = state.listPageSize, pages = Math.max(1, Math.ceil(total / size));
    if (state.listPage > pages) state.listPage = pages;
    const pageRows = size >= 9999 ? rows : rows.slice((state.listPage - 1) * size, state.listPage * size);

    const sortOpt = (k, l) => '<option value="' + k + '"' + (state.listSort.key === k ? ' selected' : '') + '>' + l + '</option>';
    el.innerHTML = U.datasetBanner() +
      '<section class="panel"><div class="panel-head"><div><h2>Daftar proyek — ' + esc(m.periodLabel(per)) + '</h2><div class="desc">' + total + ' proyek · ' + esc(U.filterSummary()) + '</div></div>' +
      '<div class="actions"><label class="field"><span>Cari PMO / nama proyek</span><input type="search" id="q" value="' + esc(state.listQuery) + '" placeholder="mis. 774 atau ChatBot"></label>' +
      '<label class="field"><span>Urutkan</span><select id="sortk">' + sortOpt('pmo', 'Nomor PMO') + sortOpt('progress', 'Progres') + sortOpt('status', 'Status') + sortOpt('uat', 'Jadwal UAT') + sortOpt('risk', 'Risk') + sortOpt('golive', 'Target Go Live') + '</select></label>' +
      '<label class="field"><span>Arah</span><select id="sortd"><option value="1"' + (state.listSort.dir > 0 ? ' selected' : '') + '>Naik</option><option value="-1"' + (state.listSort.dir < 0 ? ' selected' : '') + '>Turun</option></select></label>' +
      '<button class="btn" id="exp">Ekspor CSV</button></div></div>' +
      '<div class="table-wrap"><table class="tbl" id="ptable"><thead><tr>' +
      '<th class="num">No.</th>' + U.th('Nomor PMO & nama proyek', 'pmo', state.listSort, 'w-name') + U.th('Project Manager', 'pm', state.listSort) + U.th('Progres', 'progress', state.listSort) +
      U.th('Status', 'status', state.listSort) + '<th>Notes Project</th>' + U.th('Risk Project', 'risk', state.listSort) + '<th>Next Action</th>' +
      U.th('Target UAT', 'uat', state.listSort) + '<th>Realisasi UAT</th>' + U.th('Target Go Live / Release', 'golive', state.listSort) +
      '</tr></thead><tbody>' +
      (pageRows.length ? pageRows.map((r, i) => {
        const no = size >= 9999 ? i + 1 : (state.listPage - 1) * size + i + 1;
        const hasDetail = m.notesBy.has(r.id + '|' + per) || m.msBy.has(r.id + '|' + per);
        const noteCell = r.notes.length ? '<div class="clip" title="' + esc(r.notes.map(n => n.text).join('\n')) + '">' + esc(r.notes[r.notes.length - 1].text) + '</div><div class="comp">' + r.notes.length + ' catatan</div>' : U.na(hasDetail ? 'Tidak ada catatan' : 'Detail tidak tersedia');
        const riskCell = U.riskBadge(r.s.risk) + '<div class="comp">STATUS laporan: ' + esc(r.s.statusReport || '—') + '</div>' + (r.risks.length ? '<div class="clip" title="' + esc(r.risks.map(n => n.text).join('\n')) + '">' + esc(r.risks[0].text) + '</div>' : '');
        const nextCell = r.next.length ? '<div class="clip" title="' + esc(r.next.map(n => n.text).join('\n')) + '">' + esc(r.next[0].text) + '</div>' + (r.next.length > 1 ? '<div class="comp">+' + (r.next.length - 1) + ' lainnya</div>' : '') : U.na(hasDetail ? 'Tidak tercatat' : 'Detail tidak tersedia');
        const uatCell = r.sch.uat ? '<div>' + esc(r.sch.uat.text) + '</div><div class="comp" title="' + esc(r.sch.uat.src) + '">' + esc(r.sch.uat.src.length > 30 ? r.sch.uat.src.slice(0, 30) + '…' : r.sch.uat.src) + '</div>' : U.na('Belum tersedia');
        const uatActCell = r.sch.uatActual ? '<div>' + esc(r.sch.uatActual.text) + '</div><div class="comp" title="' + esc(r.sch.uatActual.src) + '">tercatat</div>' : r.sch.uatDoneNoDate ? U.na('Selesai, tanggal tidak tercatat') : U.na('Belum tersedia');
        const glCell = r.sch.golive ? '<div>' + esc(r.sch.golive.text) + '</div><div class="comp" title="' + esc(r.sch.golive.src) + '">' + esc(r.sch.golive.src.length > 30 ? r.sch.golive.src.slice(0, 30) + '…' : r.sch.golive.src) + '</div>' + (r.sch.goliveActual ? '<div class="comp">Realisasi: ' + esc(r.sch.goliveActual.text) + '</div>' : '') : U.na('Belum tersedia');
        return '<tr class="clickable" data-id="' + esc(r.id) + '" tabindex="0"><td class="num">' + no + '</td>' +
          '<td class="w-name"><div class="proj-pmo">' + esc(r.p.pmo) + '</div><div class="proj-name">' + esc(r.p.shortName) + '</div><div class="comp">' + esc(r.p.group) + '</div></td>' +
          '<td>' + (r.p.pm ? esc(r.p.pm) : U.na('Belum tersedia')) + '</td>' +
          '<td style="min-width:170px">' + U.pbar(r.s) + '</td>' +
          '<td>' + U.lifecycleBadge(r.s.lifecycle) + '</td>' +
          '<td style="min-width:230px">' + noteCell + '</td><td style="min-width:170px">' + riskCell + '</td><td style="min-width:220px">' + nextCell + '</td>' +
          '<td style="min-width:120px">' + uatCell + '</td><td style="min-width:110px">' + uatActCell + '</td><td style="min-width:130px">' + glCell + '</td></tr>';
      }).join('') : '<tr><td colspan="11"><div class="empty">Tidak ada proyek yang cocok dengan pencarian/filter.</div></td></tr>') +
      '</tbody></table></div>' +
      '<div class="pager"><span>Menampilkan ' + (total ? ((size >= 9999 ? 1 : (state.listPage - 1) * size + 1) + '–' + (size >= 9999 ? total : Math.min(total, state.listPage * size))) : 0) + ' dari ' + total + '</span><span class="spacer"></span>' +
      '<label class="flex">Baris per halaman <select id="psize">' + [10, 15, 25, 50, 9999].map(n => '<option value="' + n + '"' + (n === size ? ' selected' : '') + '>' + (n === 9999 ? 'Semua' : n) + '</option>').join('') + '</select></label>' +
      '<button class="btn small" id="prev"' + (state.listPage <= 1 ? ' disabled' : '') + '>' + U.icon('chevron-left') + 'Sebelumnya</button><span>Hal. ' + state.listPage + ' / ' + pages + '</span><button class="btn small" id="next"' + (state.listPage >= pages ? ' disabled' : '') + '>Berikutnya' + U.icon('chevron-right') + '</button></div>' +
      '</section>';

    const rer = () => render(el);
    const qi = U.$('#q', el);
    qi.addEventListener('input', () => { state.listQuery = qi.value; state.listPage = 1; const pos = qi.selectionStart; rer(); const n = U.$('#q', el); n.focus(); n.setSelectionRange(pos, pos); });
    U.$('#sortk', el).addEventListener('change', e => { state.listSort.key = e.target.value; rer(); });
    U.$('#sortd', el).addEventListener('change', e => { state.listSort.dir = +e.target.value; rer(); });
    U.$('#psize', el).addEventListener('change', e => { state.listPageSize = +e.target.value; state.listPage = 1; rer(); });
    U.$('#prev', el).addEventListener('click', () => { state.listPage--; rer(); });
    U.$('#next', el).addEventListener('click', () => { state.listPage++; rer(); });
    U.bindSort(el, state.listSort, rer);
    U.$$('tr.clickable', el).forEach(tr => {
      const go = () => { location.hash = '#/project/' + encodeURIComponent(tr.dataset.id); };
      tr.addEventListener('click', e => { if (!e.target.closest('a')) go(); });
      tr.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    });
    U.$('#exp', el).addEventListener('click', () => {
      const cols = ['no', 'pmo', 'projectId', 'nama', 'pm', 'done', 'inProgress', 'backlog', 'status', 'statusLaporan', 'risk', 'notes', 'nextAction', 'targetUAT', 'sumberTargetUAT', 'realisasiUAT', 'targetGoLive', 'sumberTargetGoLive'];
      const data = rows.map((r, i) => ({ no: i + 1, pmo: r.p.pmo, projectId: r.id, nama: r.p.shortName, pm: r.p.pm, done: r.s.done, inProgress: r.s.inProgress, backlog: r.s.backlog,
        status: r.s.lifecycle, statusLaporan: r.s.statusReport, risk: U.riskMeta(r.s.risk).short, notes: r.notes.map(n => n.text).join(' | '), nextAction: r.next.map(n => n.text).join(' | '),
        targetUAT: r.sch.uat && r.sch.uat.text, sumberTargetUAT: r.sch.uat && r.sch.uat.src, realisasiUAT: r.sch.uatActual && r.sch.uatActual.text,
        targetGoLive: r.sch.golive && r.sch.golive.text, sumberTargetGoLive: r.sch.golive && r.sch.golive.src }));
      U.download('daftar-proyek-' + per + '.csv', root.AsystImporter.toCSV(data, cols));
    });
  }

  root.AsystPages = root.AsystPages || {};
  root.AsystPages.projects = { title: 'Daftar Proyek', sub: 'Tabel monitoring seluruh proyek', render, scheduleInfo };
})(window);

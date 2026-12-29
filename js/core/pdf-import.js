/* Impor PDF "Weekly Report Project" langsung di browser (tanpa server).
 *
 * 1. Tabel "High Level Update"  → otomatis & andal:
 *    - teks + posisi dari pdf.js, warna label persentase dibaca dari piksel hasil render halaman
 *      (merah = Backlog, oranye = In Progress, hijau = Done) — algoritma sama dengan tools/extract_highlevel.py
 *    - baris dikelompokkan berdasarkan garis tengah label persentase.
 * 2. Slide detail proyek → "best effort": tabel Deliverable/Milestone (Progress, Status, Due date) dan
 *    kolom Catatan / Next Actions / Risk dibaca dari posisi teks. Slide berupa gambar tidak dapat dibaca.
 *    Semua hasil detail ditandai "otomatis" dan ditinjau pengguna sebelum disimpan.
 */
(function (root) {
  'use strict';
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
  const MLABEL = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const GLYPH = { '': '(', '': ')', '': '[', '': ']', '': '-', '': '–', 'ʼ': "'" };
  const clean = s => { Object.keys(GLYPH).forEach(k => { s = s.split(k).join(GLYPH[k]); }); return s.replace(/[\ue000-\uf8ff]/g, '').replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')').trim(); };

  function lib() {
    const L = root.pdfjsLib || root['pdfjs-dist/build/pdf'];
    if (!L) throw new Error('Pustaka pembaca PDF (pdf.js) tidak termuat.');
    if (!L.GlobalWorkerOptions.workerSrc && !(root.pdfjsWorker && root.pdfjsWorker.WorkerMessageHandler)) {
      try { L.GlobalWorkerOptions.workerSrc = 'js/vendor/pdf.worker.min.js'; } catch (e) { /* ignore */ }
    }
    return L;
  }

  /* ---------- periode ---------- */
  function detectPeriod(text, filename) {
    const tryParse = s => {
      const m = /\bW\s?([1-5])\s*[-_ .]*\s*(jan|feb|mar|apr|mei|may|jun|jul|agu|aug|sep|okt|oct|nov|des|dec)[a-z]*\.?\s*[-_ .]*\s*(20\d\d)/i.exec(s || '');
      if (!m) return null;
      const mo = MONTHS[m[2].toLowerCase().slice(0, 3)];
      return { id: m[3] + '-' + String(mo).padStart(2, '0') + '-W' + m[1], label: 'W' + m[1] + ' ' + MLABEL[mo] + ' ' + m[3] };
    };
    return tryParse(text) || tryParse((filename || '').replace(/_/g, ' '));
  }

  /* ---------- ID proyek (aturan sama dengan tools/build_data.py) ---------- */
  function projectId(pmo, name) {
    const n = (name || '').toLowerCase();
    if (pmo === '707') return 'PMO-707-' + (/\bweb\b/.test(n) ? 'WEB' : 'MM');
    if (pmo === '840') return /inflight/.test(n) ? 'PMO-840-INFLIGHT' : 'PMO-840-DEST';
    if (pmo === '842') {
      if (/sbr/.test(n)) return 'PMO-842-SBRJAL';
      if (/cdw/.test(n)) return 'PMO-845';
      if (/chat/.test(n)) return 'PMO-842-BF-CHATBOT';
      if (/agent|corp/.test(n)) return 'PMO-842-BF-AGENT-CORP';
      return 'PMO-842-BF-MIDDLEWARE';
    }
    if (pmo === '850' && /execution/.test(n)) return 'PMO-851';
    return 'PMO-' + pmo;
  }
  const GROUP_OF_HEADING = { 'single platform': 'ASYST Internal', amala: 'ASYST Internal', others: 'ASYST Internal' };

  /* ---------- util teks ---------- */
  async function pageItems(page) {
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = [];
    tc.items.forEach(it => {
      if (!it.str || !it.str.trim()) return;
      const [, , , d, e, f] = it.transform;
      const h = Math.abs(d) || it.height || 8;
      const top = vp.height - f - h * 0.8;
      items.push({ str: clean(it.str), x0: e, x1: e + it.width, top, bottom: vp.height - f + h * 0.2, h, yc: vp.height - f - h * 0.3 });
    });
    return { items, width: vp.width, height: vp.height };
  }
  function lines(items, tol) {
    const sorted = items.slice().sort((a, b) => a.yc - b.yc || a.x0 - b.x0);
    const out = [];
    sorted.forEach(it => {
      const L = out.find(l => Math.abs(l.yc - it.yc) <= (tol || 3));
      if (L) { L.items.push(it); L.yc = (L.yc * (L.items.length - 1) + it.yc) / L.items.length; }
      else out.push({ yc: it.yc, items: [it] });
    });
    out.forEach(l => { l.items.sort((a, b) => a.x0 - b.x0); l.text = joinItems(l.items); l.x0 = l.items[0].x0; });
    return out.sort((a, b) => a.yc - b.yc);
  }
  function joinItems(arr) {
    let s = '';
    arr.forEach((it, i) => { if (i && it.x0 - arr[i - 1].x1 > 1.5 && !/^[,.)\]%]/.test(it.str)) s += ' '; s += it.str; });
    return clean(s);
  }

  /* ---------- warna dari render ---------- */
  async function renderPage(page, scale) {
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    return { ctx, scale, w: canvas.width, h: canvas.height };
  }
  function hueKind(r, g, b, minSat) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx === 0) return null;
    const s = (mx - mn) / mx;
    if (s < minSat || mx < 60) return null;
    let h;
    if (mx === r) h = ((g - b) / (mx - mn)) % 6; else if (mx === g) h = (b - r) / (mx - mn) + 2; else h = (r - g) / (mx - mn) + 4;
    h *= 60; if (h < 0) h += 360;
    if (h < 12 || h > 340) return 'backlog';
    if (h >= 15 && h <= 62) return 'inprogress';
    if (h >= 85 && h <= 180) return 'done';
    return null;
  }
  function colorOf(rd, it) {
    const x0 = Math.max(0, Math.floor(it.x0 * rd.scale)), x1 = Math.min(rd.w, Math.ceil(it.x1 * rd.scale));
    const y0 = Math.max(0, Math.floor(it.top * rd.scale)), y1 = Math.min(rd.h, Math.ceil(it.bottom * rd.scale));
    if (x1 <= x0 || y1 <= y0) return null;
    const data = rd.ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
    for (const minSat of [0.35, 0.07]) {
      const c = { backlog: 0, inprogress: 0, done: 0 };
      for (let i = 0; i < data.length; i += 4) { const k = hueKind(data[i], data[i + 1], data[i + 2], minSat); if (k) c[k]++; }
      const best = Object.keys(c).sort((a, b) => c[b] - c[a])[0];
      if (c[best] >= 3) return best;
    }
    return null;
  }

  /* ---------- High Level Update ---------- */
  async function parseHighLevel(page, pageNo, ctxGroup) {
    const { items } = await pageItems(page);
    const head = lines(items.filter(i => i.top < 75)).map(l => l.text);
    const heading = (head[0] || '').replace(/High Level Update/i, '').trim().toLowerCase();
    const group = GROUP_OF_HEADING[heading] || null;
    const hdr = name => items.find(i => i.str.trim().toUpperCase() === name && i.top > 60 && i.top < 110);
    const hStatus = hdr('STATUS'), hUat = hdr('UAT') || hdr('UAT DATE'), hPlan = hdr('PLAN') || hdr('PLAN RELEASE'), hBack = items.find(i => /^backlog$/i.test(i.str) && i.top < 110);
    const xStatus = hStatus ? hStatus.x0 - 22 : 425, xUat = hUat ? hUat.x0 - 18 : 515, xPlan = hPlan ? hPlan.x0 - 18 : 590, xPct = hBack ? hBack.x0 - 16 : 205;
    const body = items.filter(i => i.top > (hStatus ? hStatus.bottom + 2 : 100));
    // gabungkan "95" + "%"
    const merged = [];
    body.sort((a, b) => a.yc - b.yc || a.x0 - b.x0).forEach(it => {
      const prev = merged[merged.length - 1];
      if (prev && it.str.trim() === '%' && /^[\d.,]+$/.test(prev.str.trim()) && Math.abs(prev.yc - it.yc) < 3) { prev.str = prev.str.trim() + '%'; prev.x1 = it.x1; return; }
      merged.push(Object.assign({}, it));
    });
    const isPct = it => /^\d{1,3}([.,]\d+)?\s?%$/.test(it.str.trim()) && it.x0 >= xPct && it.x0 < xStatus;
    const pcts = merged.filter(isPct);
    if (!pcts.length) return { rows: [], group };
    const rd = await renderPage(page, 2.2);
    // pusat baris = kelompok label persentase dengan y serupa
    const centers = [];
    pcts.sort((a, b) => a.yc - b.yc).forEach(p => {
      const c = centers.find(c => Math.abs(c.yc - p.yc) < 5);
      if (c) c.pcts.push(p); else centers.push({ yc: p.yc, pcts: [p] });
    });
    const rows = centers.map(c => ({ c, name: [], status: [], uat: [], rel: [], vals: { backlog: null, inprogress: null, done: null }, unknown: [] }));
    merged.forEach(it => {
      if (isPct(it)) return;
      let best = null, bd = 1e9;
      rows.forEach(r => { const d = Math.abs(r.c.yc - it.yc); if (d < bd) { bd = d; best = r; } });
      if (!best || bd > 24) return;
      if (it.x0 < xPct) best.name.push(it); else if (it.x0 < xStatus) { /* angka tanpa % diabaikan */ } else if (it.x0 < xUat) best.status.push(it); else if (it.x0 < xPlan) best.uat.push(it); else best.rel.push(it);
    });
    rows.forEach(r => {
      r.c.pcts.sort((a, b) => a.x0 - b.x0).forEach(p => {
        const k = colorOf(rd, p);
        const v = parseFloat(p.str.replace('%', '').replace(',', '.'));
        if (k && r.vals[k] == null) r.vals[k] = v; else if (!k) r.unknown.push(p.str);
      });
    });
    const txt = arr => lines(arr, 4).map(l => l.text).join(' ').trim();
    const out = [];
    rows.forEach(r => {
      const name = txt(r.name).replace(/^P+(?=PMO)/, '').replace(/^.*?(?=PMO\s*\d)/, '');
      const m = /PMO\s*(\d+)/i.exec(name);
      if (!m) return;
      let uat = txt(r.uat) || null, rel = txt(r.rel) || null;
      if (uat === 'Asistensi' && rel) { rel = 'Asistensi ' + rel; uat = null; }
      out.push({ page: pageNo, pmo: m[1], name, shortName: clean(name.replace(/^PMO\s*\d+\s*[–-]?\s*/i, '')), status: txt(r.status) || null, uatDate: uat, planRelease: rel,
        backlog: r.vals.backlog, inProgress: r.vals.inprogress, done: r.vals.done, unreadPct: r.unknown });
    });
    rd.ctx.canvas.width = 0;
    return { rows: out, group };
  }

  /* ---------- Slide detail ---------- */
  const PCT_RE = /^(\d{1,3}(?:[.,]\d+)?)\s?%$/;
  function parseDetail(pg, pageNo) {
    const { items, width } = pg;
    const H = pg.height;
    // header tabel & kolom catatan
    const findHdr = re => items.filter(i => re.test(i.str.trim()) && i.top > 15).sort((a, b) => a.top - b.top)[0];
    const hDel = findHdr(/^Deliverable/i), hProg = findHdr(/^Progress$/i), hStat0 = findHdr(/^Status$/i), hDue = findHdr(/Due\s*Dat/i) || findHdr(/^Due/i);
    const hNotes = findHdr(/^Catatan/i);
    const hStat = hStat0 && hProg && Math.abs(hStat0.top - hProg.top) < 12 ? hStat0 : null;
    const hdrTop = Math.min(...[hDel, hProg, hNotes].filter(Boolean).map(h => h.top).concat([82]));
    const topItems = items.filter(i => i.top < Math.min(hdrTop - 2, 82));
    const ttl = lines(topItems.filter(i => i.x0 < width * 0.62), 4);
    const right = lines(topItems.filter(i => i.x0 >= width * 0.62), 4);
    let title = ttl.map(l => l.text).join(' ');
    const pmLines = right.map(l => l.text);
    if (!/PMO\s*\d+/i.test(title)) { const t2 = items.filter(i => i.top < 110 && /PMO/.test(i.str)); if (t2.length) title = joinItems(t2) + ' ' + title; }
    const pmoM = /PMO\s*(\d+)/i.exec(title);
    if (!pmoM) return null;
    const dateLine = pmLines.filter(t => /start|end|go\s*live|test|plan/i.test(t)).join(' | ');
    const pm = clean((pmLines.find(t => !/start|end|go\s*live|test|plan\b/i.test(t)) || '').replace(/^PM\s*:?\s*/i, '')) || null;
    const field = (re) => { const m = re.exec(dateLine); return m ? m[1].replace(/\|.*$/, '').trim() : null; };
    const info = {
      start: field(/Start(?:\s*Date)?\s*:\s*([^|]+)/i), end: field(/(?:Plan\s*)?End(?:\s*Date)?\s*:\s*([^|]+)/i),
      golive: field(/Go\s*Live\s*:\s*([^|]+)/i), test: field(/Test\s*:\s*([^|]+)/i),
    };
    const contd = /cont.?d/i.test(title);
    let tableRight = hDue ? Math.max(hDue.x1 + 20, ...items.filter(i => i.top > hDue.bottom && i.x0 >= hDue.x0 - 15 && i.x0 <= hDue.x1 + 25).map(i => i.x1)) : (hProg ? hProg.x1 + 30 : 0);
    let notesX;
    if (hNotes && hProg && hNotes.x0 > hProg.x1 + 40) notesX = Math.max(tableRight + 4, hNotes.x0 - 45);
    else if (hProg) notesX = Math.max(tableRight + 4, width * 0.56);
    else notesX = 0;
    const ms = [], notes = [];
    const body = items.filter(i => i.top > (hProg ? hProg.top - 3 : 82) && !/PT Aero Systems|PT Aero Systems Indonesia|^Indonesia$/i.test(i.str.trim()) && !(/^\d{1,3}$/.test(i.str.trim()) && i.top > H - 60 && i.x0 > width * 0.8));
    if (hProg) {
      const tableTop = Math.min(hProg.bottom, hDue ? hDue.bottom : 1e9) + 1;
      const xProg0 = hProg.x0 - 25, xProg1 = hProg.x1 + 25;
      const xStat0 = hStat && hStat.x0 < notesX ? hStat.x0 - 10 : null;
      const xDue0 = hDue ? hDue.x0 - 12 : xProg1;
      const tbl = body.filter(i => i.top >= tableTop && i.x1 <= notesX + 6 && i.x0 < notesX && !(i === hDel || i === hProg || i === hStat || i === hDue) && !/^(Deliverable|Milestone|Progress|Status|Due date|Plan Due Date|Deliverable \/)$/i.test(i.str.trim()));
      const L = lines(tbl, 3);
      const rowsIdx = [];
      L.forEach((l, i) => { if (l.items.some(it => PCT_RE.test(it.str.trim()) && it.x0 >= xProg0 && it.x1 <= xProg1 + 10) || l.items.some(it => /^-$/.test(it.str.trim()) && it.x0 >= xProg0 && it.x1 <= xProg1)) rowsIdx.push(i); });
      const rows = rowsIdx.map(i => ({ line: L[i], name: [], prog: null, status: [], due: [] }));
      let group = null;
      const assigned = new Set(rowsIdx);
      const nameTextOf = l => joinItems(l.items.filter(it => it.x0 < xProg0));
      // baris non-progres: lanjutan nama (dekat) atau kepala kelompok
      L.forEach((l, i) => {
        if (assigned.has(i)) return;
        const above = rows.filter(r => r.line.yc < l.yc).pop(), below = rows.find(r => r.line.yc > l.yc);
        const dA = above ? l.yc - above.line.yc : 1e9, dB = below ? below.line.yc - l.yc : 1e9;
        const hasDue = l.items.some(it => it.x0 >= xProg0);
        if (!hasDue && /:\s*$/.test(nameTextOf(l)) && dB < 30) { l.header = true; return; }
        if (Math.min(dA, dB) <= 12 || hasDue) { const t = dA <= dB ? above : below; if (t) { t.extra = (t.extra || []).concat([l]); return; } }
        if (dA < dB && dA <= 16) { above.extra = (above.extra || []).concat([l]); return; }
        l.header = true;
      });
      const nameText = (arr) => joinItems(arr.filter(it => it.x0 < xProg0));
      const BUL = /^[•●○▪◦-]\s?|^[a-z][.)]\s|^\d+[.)]\s/i;
      const seq = [];
      let grp = null;
      L.forEach((l, li) => {
        if (l.header) {
          const t = nameText(l.items); if (!t) return;
          const nextRow = rows.find(r => r.line.yc > l.yc);
          const nx = nextRow ? nameText(nextRow.line.items) : '';
          grp = { name: t.replace(/\s*:$/, '').trim(), x0: l.x0, bulleted: BUL.test(nx) || (nextRow && nextRow.line.x0 > l.x0 + 4) };
          return;
        }
        const r = rows.find(r => r.line === l);
        if (!r) return;
        const all = [l].concat(r.extra || []).sort((a, b) => a.yc - b.yc);
        const nameParts = all.map(x => nameText(x.items)).filter(Boolean);
        const pctTok = l.items.find(it => PCT_RE.test(it.str.trim()) && it.x0 >= xProg0);
        const statusTxt = xStat0 != null ? all.map(x => joinItems(x.items.filter(it => it.x0 >= xStat0 && it.x0 < xDue0 && !PCT_RE.test(it.str.trim())))).filter(Boolean).join(' ') : '';
        const dueTxt = all.map(x => joinItems(x.items.filter(it => it.x0 >= xDue0 && !PCT_RE.test(it.str.trim())))).filter(Boolean).join(' ');
        const raw = nameParts.join(' ');
        if (grp && grp.bulleted && !BUL.test(raw) && !(l.x0 > grp.x0 + 4)) grp = null;
        const name = raw.replace(/^[•●○▪◦-]\s*/, '').trim();
        if (!name) return;
        seq.push({ group: grp ? grp.name : null, name, progress: pctTok ? parseFloat(pctTok.str.replace('%', '').replace(',', '.')) : null, statusReport: statusTxt || null, dueText: dueTxt || null });
      });
      seq.forEach(x => ms.push(x));
    }
    // catatan (kolom kanan, atau seluruh isi bila tidak ada tabel)
    const noteItems = items.filter(i => i.top > Math.min(hdrTop - 2, 82) && !/PT Aero Systems|^Indonesia$/i.test(i.str.trim()) && !(/^\d{1,3}$/.test(i.str.trim()) && i.top > H - 60 && i.x0 > width * 0.8)
      && (hProg ? i.x0 >= notesX - 2 : true) && !(hNotes && i === hNotes));
    const NL = lines(noteItems, 3);
    let type = 'note', cur = null;
    const flush = () => { if (cur && cur.text.trim() && !/^(catatan|notes?)\b.*project$/i.test(cur.text)) notes.push({ type: cur.type, text: cur.text.trim() }); cur = null; };
    NL.forEach(l => {
      const t = l.text.trim();
      if (/^catatan\s*\/?\s*notes/i.test(t)) { flush(); type = 'note'; return; }
      if (/^next\s*(actions?|activities)\s*:?$/i.test(t) || /^next\s*:?$/i.test(t)) { flush(); type = 'next'; return; }
      if (/^(risk|potential risk)\s*:?$/i.test(t)) { flush(); type = 'risk'; return; }
      if (/^(issue|kendala)\s*:?$/i.test(t)) { flush(); type = 'issue'; return; }
      const startsNew = /^(\d{1,2}[.)]\s|[●•○▪◦-]\s?|[a-z][.)]\s)/i.test(t);
      const gap = cur ? l.yc - cur.lastY : 0;
      if (!cur || startsNew || gap > 16) { flush(); cur = { type, text: t.replace(/^(\d{1,2}[.)]\s*|[●•○▪◦]\s*|-\s+)/, ''), lastY: l.yc }; }
      else { cur.text += ' ' + t; cur.lastY = l.yc; }
    });
    flush();
    return { page: pageNo, pmo: pmoM[1], title: clean(title.replace(/\(?cont.?d\)?/i, '')).trim(), pm, info, contd, milestones: ms, notes, hasTable: !!hProg };
  }

  /* Realisasi eksplisit di catatan, mis. "UAT [Done, 11 Sept 26]" / "Go Live 24 Sept 2026 [Done]" */
  function actualFromNotes(notes, kind) {
    const re = kind === 'UAT' ? /\bUAT\b/i : /go\s*-?\s*live/i;
    for (const n of notes) {
      if (!re.test(n.text) || !/\bdone\b/i.test(n.text)) continue;
      if (kind === 'UAT' && /re\s*-?uat|uat\s*(prod|dev)/i.test(n.text)) continue;
      const m = /(\d{1,2}\s?(?:jan|feb|mar|apr|mei|may|jun|jul|agu|aug|sep|okt|oct|nov|des|dec)[a-z]*\.?\s?\d{2,4})/i.exec(n.text);
      if (m) return { date: m[1], src: 'Otomatis dari catatan: "' + n.text.slice(0, 90) + '"' };
    }
    return null;
  }

  /* ---------- proses satu berkas ---------- */
  async function extract(file, onProgress) {
    const L = lib();
    const buf = await file.arrayBuffer();
    const pdf = await L.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
    const res = { sourceFile: file.name, pages: pdf.numPages, period: null, highLevel: [], details: [], imagePages: [], warnings: [] };
    let firstText = '';
    let lastGroup = null;
    let section = null; // bagian detail proyek: 'asyst' | 'garuda' | 'garudagroup' | 'nongarda'
    const sectionsSeen = new Set();
    for (let p = 1; p <= pdf.numPages; p++) {
      onProgress && onProgress(p, pdf.numPages);
      const page = await pdf.getPage(p);
      const pg = await pageItems(page);
      const head = pg.items.filter(i => i.top < 75).map(i => i.str).join(' ');
      if (p <= 2) firstText += ' ' + pg.items.map(i => i.str).join(' ');
      // Slide pembatas bagian: "Asyst Project Detail Overview", "Garuda Project Detail Overview", dst.
      if (pg.items.length < 30) {
        const m = /(garuda\s+group|garuda|non\s*-?\s*ga|asyst)\s+project\s+detail\s+overview/i.exec(pg.items.map(i => i.str).join(' ').replace(/\s+/g, ' '));
        if (m) {
          const k = m[1].toLowerCase().replace(/\s+/g, '');
          section = /^garuda\s*group$|^garudagroup$/.test(k) ? 'garudagroup' : k === 'garuda' ? 'garuda' : /^non/.test(k) ? 'nongarda' : 'asyst';
          sectionsSeen.add(section);
          page.cleanup();
          continue;
        }
      }
      if (/High Level Update/i.test(head)) {
        const r = await parseHighLevel(page, p, lastGroup);
        if (r.group) lastGroup = r.group;
        r.rows.forEach(x => { x.groupHint = r.group || lastGroup; res.highLevel.push(x); });
        continue;
      }
      if (pg.items.some(i => /PMO\s*\d+/i.test(i.str) && i.top < 110) || (pg.items.filter(i => i.top < 110).map(i => i.str).join(' ').match(/PMO\s*\d+/i))) {
        const d = parseDetail(pg, p);
        if (d) {
          d.section = section;
          if (!d.hasTable && pg.items.filter(i => i.top > 90).length < 6) { res.imagePages.push({ page: p, title: d.title }); d.imageOnly = true; }
          res.details.push(d);
        }
      }
      page.cleanup();
    }
    res.period = detectPeriod(firstText, file.name);
    // gabungkan slide lanjutan (Cont'd / halaman berurutan untuk proyek yang sama)
    const merged = [];
    res.details.forEach(d => {
      d.projectId = projectId(d.pmo, d.title);
      const prev = merged[merged.length - 1];
      if (prev && prev.projectId === d.projectId) {
        prev.milestones = prev.milestones.concat(d.milestones); prev.notes = prev.notes.concat(d.notes); prev.pages.push(d.page);
        prev.imageOnly = prev.imageOnly && d.imageOnly;
      } else merged.push(Object.assign(d, { pages: [d.page] }));
    });
    merged.forEach(d => {
      ['UAT', 'Go Live'].forEach(kind => {
        const a = actualFromNotes(d.notes, kind);
        if (!a) return;
        const target = d.milestones.find(m => (kind === 'UAT' ? /^uat\b|^uat &/i : /go[\s-]?live/i).test(m.name));
        if (target && !target.actualText) { target.actualText = a.date; target.actualSource = a.src; }
      });
    });
    res.details = merged;
    // Proyek internal ASYST = proyek di bawah slide "Asyst Project Detail Overview".
    res.sectionFound = sectionsSeen.has('asyst');
    res.internalPmos = res.sectionFound
      ? Array.from(new Set(merged.filter(d => d.section === 'asyst').map(d => String(d.pmo || '').replace(/\D/g, '').replace(/^0+/, '')).filter(Boolean)))
      : [];
    // ID & duplikat High Level
    const seen = new Set();
    res.highLevel = res.highLevel.filter(r => {
      r.projectId = projectId(r.pmo, r.name);
      if (seen.has(r.projectId)) { res.warnings.push('Baris ' + r.projectId + ' muncul lebih dari sekali di tabel High Level (hal. ' + r.page + '); baris pertama dipakai.'); return false; }
      seen.add(r.projectId);
      const sum = (r.backlog || 0) + (r.inProgress || 0) + (r.done || 0);
      if (Math.abs(sum - 100) > 1.5) res.warnings.push(r.projectId + ': Backlog+In Progress+Done = ' + sum + '% (hal. ' + r.page + ').');
      if (r.unreadPct.length) res.warnings.push(r.projectId + ': warna label ' + r.unreadPct.join(', ') + ' tidak terbaca (hal. ' + r.page + ').');
      return true;
    });
    if (!res.period) res.warnings.push('Periode tidak terdeteksi dari sampul maupun nama berkas; isi manual.');
    if (!res.highLevel.length) res.warnings.push('Tidak menemukan tabel "High Level Update" di berkas ini.');
    pdf.destroy();
    return res;
  }

  /* ---------- hasil ekstraksi → baris dataset ---------- */
  function toRecords(ex, periodId, baseProjects, opts) {
    opts = opts || {};

    // 1. Daftar PMO yang customer-nya ASYST
    const allowedPmos = new Set(
      (root.ASYST_CONFIG &&
        root.ASYST_CONFIG.ASYST_CUSTOMER_PMO_IDS || [])
        .map(v => String(v).replace(/^0+/, ''))
    );

    const normalizePmo = value =>
      String(value || '').replace(/\D/g, '').replace(/^0+/, '');

    // Bila PDF punya slide "Asyst Project Detail Overview", proyek internal = isi bagian itu
    // (tanpa daftar manual). Bila tidak ada, pakai daftar Customer=ASYST di config sebagai cadangan.
    const internal = ex.sectionFound ? new Set((ex.internalPmos || []).map(normalizePmo)) : null;
    const isAllowedPmo = value =>
      internal ? internal.has(normalizePmo(value)) : allowedPmos.has(normalizePmo(value));

    // 2. Master project yang sudah tersedia
    const known = new Map(
      (baseProjects || []).map(p => [p.id, { ...p }])
    );

    const projects = [];
    const snapshots = [];
    const milestones = [];
    const notes = [];
    const quality = [];

    // 3. Ambil detail proyek ASYST
    const allowedDetails = (ex.details || []).filter(d =>
      isAllowedPmo(d.pmo) && d.projectId
    );

    // Gabungkan detail berdasarkan projectId
    const detailMap = new Map();

    allowedDetails.forEach(d => {
      if (!detailMap.has(d.projectId)) {
        detailMap.set(d.projectId, d);
      }
    });

    // 4. Ambil proyek dari High Level Update
    const allowedRows = (ex.highLevel || []).filter(r =>
      isAllowedPmo(r.pmo)
    );

    const highLevelMap = new Map();

    allowedRows.forEach(r => {
      if (!highLevelMap.has(r.projectId)) {
        highLevelMap.set(r.projectId, r);
      }
    });

    // 5. Gabungkan ID proyek dari kedua sumber
    const allProjectIds = new Set([
      ...highLevelMap.keys(),
      ...detailMap.keys()
    ]);

    allProjectIds.forEach(projectId => {
      const row = highLevelMap.get(projectId);
      const detail = detailMap.get(projectId);

      // Ambil data master jika sudah tersedia
      let project = known.get(projectId);

      // Jika belum ada di master, buat dari hasil ekstraksi
      if (!project) {
        const pmo = detail?.pmo || row?.pmo;

        const title = detail?.title ||
          row?.shortName ||
          ('PMO ' + pmo);

        project = {
          id: projectId,
          pmo: 'PMO ' + pmo,
          shortName: row?.shortName ||
            title.replace(/^PMO\s*\d+\s*[-–]?\s*/i, ''),
          title: title,
          group: 'ASYST Internal',
          pm: detail?.pm || null,
          startDate: detail?.info?.start || null,
          endDate: detail?.info?.end || null,
          testTarget: detail?.info?.test || null,
          goLiveTarget: detail?.info?.golive || null,
          addedFrom: ex.sourceFile
        };

        known.set(projectId, project);
        projects.push(project);
      } else {
        // Master customer Excel tetap menjadi acuan
        project.group = 'ASYST Internal';

        if (detail) {
          project.pm = detail.pm || project.pm;
          project.startDate =
            detail.info?.start || project.startDate;
          project.endDate =
            detail.info?.end || project.endDate;
          project.testTarget =
            detail.info?.test || project.testTarget;
          project.goLiveTarget =
            detail.info?.golive || project.goLiveTarget;
        }
      }

      // 6. Snapshot hanya dibuat jika data High Level tersedia
      if (row) {
        snapshots.push({
          projectId: projectId,
          period: periodId,
          backlog: row.backlog,
          inProgress: row.inProgress,
          done: row.done,
          statusReport: row.status,
          uatDate: row.uatDate,
          planRelease: row.planRelease,
          sourcePage: row.page,
          auto: true
        });
      }
    });

    // 7. Simpan milestone dan notes dari slide detail
    if (opts.includeDetails !== false) {
      allowedDetails.forEach(d => {
        const projectId = d.projectId;

        if (!known.has(projectId)) return;

        // Milestone
        (d.milestones || []).forEach((m, i) => {
          milestones.push({
            projectId,
            period: periodId,
            seq: i + 1,
            group: m.group || null,
            name: m.name,
            progress: m.progress ?? null,
            statusReport: m.statusReport || null,
            dueText: m.dueText || null,
            actualText: m.actualText || null,
            actualSource: m.actualSource || null,
            pic: null,
            note: null,
            auto: true
          });
        });

        // Notes
        (d.notes || []).forEach(n => {
          notes.push({
            projectId,
            period: periodId,
            type: n.type,
            text: n.text,
            pic: null,
            targetText: null,
            auto: true
          });
        });
      });
    }

    // 8. Filter peringatan agar hanya terkait proyek ASYST
    const relevantWarnings = (ex.warnings || []).filter(w => {
      const m = /PMO\s*(\d+)/i.exec(w);
      return !m || isAllowedPmo(m[1]);
    });

    relevantWarnings.forEach(w => {
      quality.push({
        period: periodId,
        projectId: null,
        text: '[Impor PDF] ' + w
      });
    });

    // 9. Catat halaman berupa gambar
    (ex.imagePages || []).filter(ip => {
      const m = /PMO\s*(\d+)/i.exec(ip.title || '');
      return m && isAllowedPmo(m[1]);
    }).forEach(ip => {
      quality.push({
        period: periodId,
        projectId: null,
        text: '[Impor PDF] Hal. ' + ip.page +
          ' (' + ip.title.slice(0, 60) +
          ') berupa gambar; isi tidak dapat dibaca otomatis.'
      });
    });

    // 10. Informasi kualitas data
    const ignoredRows =
      (ex.highLevel || []).length - allowedRows.length;

    if (ignoredRows > 0) {
      quality.push({
        period: periodId,
        projectId: null,
        text: '[Filter ASYST] ' + ignoredRows +
          ' baris proyek non-ASYST diabaikan.'
      });
    }

    quality.push({
      period: periodId,
      projectId: null,
      text: '[Impor PDF] Data diekstrak dari "' +
        ex.sourceFile +
        '" dan difilter: hanya proyek di bagian "Asyst Project Detail Overview"' + (ex.sectionFound ? '' : ' (cadangan: daftar Customer=ASYST)') + '.'
    });

    return {
      projects,
      snapshots,
      milestones,
      notes,
      dataQuality: quality,
      sectionFiltered: !!ex.sectionFound
    };
  }


  root.AsystPdfImport = { extract, toRecords, detectPeriod, projectId, parseDetail, pageItems, lines, lib };
})(typeof window !== 'undefined' ? window : globalThis);
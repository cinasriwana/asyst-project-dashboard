/* Parsing tanggal teks laporan (format campuran Indonesia/Inggris) menjadi rentang tanggal.
 * Hasil: { text, start: Date|null, end: Date|null, precision: 'day'|'week'|'month'|'range'|null, assumedYear: bool }
 * - "8 Jun 2026", "17 Jul 26", "08-Jul-26", "11Aug 26"          -> day
 * - "W2 Mei 26", "W4 Sept 2026", "W3 Sep" (tahun diasumsikan)   -> week (minggu ke-n: hari (n-1)*7+1 s.d. +6)
 * - "Aug 2026", "Oct 26", "Januari 2027"                        -> month
 * - "W3 May 2026 – W3 June 2026", "W1 August – W4 November 2026" -> range
 * - TBC/TBD/Backlog/-/?/teks lain                                -> tidak dapat diparse (start/end null)
 * Tidak ada tanggal yang "ditebak" selain tahun yang hilang; asumsi tahun ditandai assumedYear=true.
 */
(function (root) {
  'use strict';
  const MONTHS = {
    jan: 0, januari: 0, january: 0,
    feb: 1, februari: 1, february: 1, peb: 1,
    mar: 2, maret: 2, march: 2,
    apr: 3, april: 3,
    mei: 4, may: 4,
    jun: 5, juni: 5, june: 5,
    jul: 6, juli: 6, july: 6,
    agu: 7, agt: 7, aug: 7, agustus: 7, august: 7, ags: 7,
    sep: 8, sept: 8, september: 8,
    okt: 9, oct: 9, oktober: 9, october: 9,
    nov: 10, november: 10, nop: 10,
    des: 11, dec: 11, desember: 11, december: 11,
  };
  const MONTH_LABEL = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const DAY = 86400000;

  function mk(y, m, d) { return new Date(Date.UTC(y, m, d)); }
  function monthEnd(y, m) { return mk(y, m + 1, 0); }
  function yearOf(tok, fallback) {
    if (!tok) return { y: fallback, assumed: true };
    let y = parseInt(tok, 10);
    if (y < 100) y += 2000;
    return { y, assumed: false };
  }
  function monthOf(tok) {
    if (!tok) return null;
    const k = tok.toLowerCase().replace(/[^a-z]/g, '');
    if (k in MONTHS) return MONTHS[k];
    const k3 = k.slice(0, 3);
    return k3 in MONTHS ? MONTHS[k3] : null;
  }

  // Satu ekspresi tanggal (bukan rentang)
  function parseSingle(s, fallbackYear) {
    s = s.trim().replace(/\s+/g, ' ');
    let m;
    // dd-Mon-yy
    m = s.match(/^(\d{1,2})[-\/ ]?([A-Za-z]+)[-\/ ]?(\d{2,4})?$/);
    if (m && monthOf(m[2]) !== null) {
      const { y, assumed } = yearOf(m[3], fallbackYear);
      const d = mk(y, monthOf(m[2]), parseInt(m[1], 10));
      return { start: d, end: d, precision: 'day', assumedYear: assumed };
    }
    // Wn[-Wm] Mon [yy]
    m = s.match(/^W\s?(\d)(?:\s?-\s?W\s?(\d))?\s+([A-Za-z]+)\.?\s*(\d{2,4})?$/i);
    if (m && monthOf(m[3]) !== null) {
      const { y, assumed } = yearOf(m[4], fallbackYear);
      const mo = monthOf(m[3]);
      const w1 = parseInt(m[1], 10), w2 = m[2] ? parseInt(m[2], 10) : w1;
      const st = mk(y, mo, Math.min((w1 - 1) * 7 + 1, monthEnd(y, mo).getUTCDate()));
      let en = mk(y, mo, (w2 - 1) * 7 + 7);
      if (en > monthEnd(y, mo)) en = monthEnd(y, mo);
      return { start: st, end: en, precision: 'week', assumedYear: assumed };
    }
    // Mon yyyy
    m = s.match(/^([A-Za-z]+)\.?\s*(\d{2,4})?$/);
    if (m && monthOf(m[1]) !== null) {
      const { y, assumed } = yearOf(m[2], fallbackYear);
      const mo = monthOf(m[1]);
      return { start: mk(y, mo, 1), end: monthEnd(y, mo), precision: 'month', assumedYear: assumed };
    }
    return null;
  }

  function parse(text, opts) {
    const fallbackYear = (opts && opts.fallbackYear) || 2026;
    const out = { text: text == null ? null : String(text), start: null, end: null, precision: null, assumedYear: false };
    if (text == null) return out;
    let s = String(text).trim();
    if (!s || /^(tbc|tbd|-|—|\?|backlog|hold|done|n\/?a)$/i.test(s)) return out;
    s = s.replace(/\[.*?\]/g, '').replace(/\(.*?\)/g, '').trim();
    // rentang "A – B"
    const parts = s.split(/\s+[–-]\s+|\s*–\s*/);
    if (parts.length === 2) {
      const b = parseSingle(parts[1], fallbackYear);
      if (b) {
        let a = parseSingle(parts[0], b.start.getUTCFullYear());
        if (!a && /^W\s?\d$/i.test(parts[0].trim())) {
          // "W3 – W4 June 2026" -> minggu awal pada bulan yang sama dengan bagian akhir
          const mo = b.start.getUTCMonth(), y = b.start.getUTCFullYear(), w = parseInt(parts[0].replace(/\D/g, ''), 10);
          a = { start: mk(y, mo, (w - 1) * 7 + 1), end: null, precision: 'week' };
        }
        if (a) {
          if (a.start > b.end) a.start = mk(a.start.getUTCFullYear() - 1, a.start.getUTCMonth(), a.start.getUTCDate());
          return Object.assign(out, { start: a.start, end: b.end, precision: 'range', assumedYear: !!b.assumedYear });
        }
      }
    }
    const one = parseSingle(s, fallbackYear);
    if (one) Object.assign(out, one);
    return out;
  }

  function fmt(d) {
    if (!d) return '—';
    return d.getUTCDate() + ' ' + MONTH_LABEL[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }
  function fmtParsed(p) {
    if (!p || !p.start) return p && p.text ? p.text : '—';
    if (p.precision === 'day') return fmt(p.start);
    if (p.precision === 'month') return MONTH_LABEL[p.start.getUTCMonth()] + ' ' + p.start.getUTCFullYear();
    return fmt(p.start) + ' – ' + fmt(p.end);
  }
  function diffDays(a, b) { return Math.round((a - b) / DAY); }
  function toISO(d) { return d ? d.toISOString().slice(0, 10) : null; }
  function fromISO(s) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? mk(+m[1], +m[2] - 1, +m[3]) : null; }

  root.AsystDates = { parse, fmt, fmtParsed, diffDays, toISO, fromISO, MONTH_LABEL, DAY, mk };
})(typeof window !== 'undefined' ? window : globalThis);

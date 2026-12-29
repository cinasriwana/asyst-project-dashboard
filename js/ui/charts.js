/* Pembungkus Chart.js: palet, label angka, tooltip. Setiap grafik juga punya tabel data (lihat halaman). */
(function (root) {
  'use strict';
  const C = {
    // Status — selaras dengan logo ASYST: hijau swoosh = Done, biru ASYST = In Progress
    done: '#5c9e2e', prog: '#0a7cc4', backlog: '#aab4c3',
    red: '#d0433b', yellow: '#e3a008', amber: '#e07b2a', neutral: '#c3cad5',
    navy: '#1c2b66', grid: '#edf1f6', text: '#475467', text2: '#667085',
    // palet kategorikal (urutan tetap; pasangan bersebelahan dibedakan kuat untuk pembaca buta warna)
    cat: ['#0a7cc4', '#e07b2a', '#5c9e2e', '#6a4fd0', '#d0433b', '#0098a6', '#c79200', '#d25c9c'],
  };
  const charts = new Map();

  function base() {
    if (!root.Chart) return;
    const Ch = root.Chart;
    Ch.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Ch.defaults.font.size = 12.5;
    Ch.defaults.color = C.text;
    Ch.defaults.plugins.legend.labels.usePointStyle = true;
    Ch.defaults.plugins.legend.labels.boxWidth = 8;
    Ch.defaults.plugins.legend.labels.boxHeight = 8;
    Ch.defaults.plugins.tooltip.backgroundColor = '#141f4d';
    Ch.defaults.plugins.tooltip.borderColor = 'rgba(255,255,255,.08)';
    Ch.defaults.plugins.tooltip.borderWidth = 1;
    Ch.defaults.plugins.tooltip.boxPadding = 4;
    Ch.defaults.plugins.legend.labels.padding = 16;
    Ch.defaults.plugins.tooltip.padding = 10;
    Ch.defaults.plugins.tooltip.cornerRadius = 8;
    Ch.defaults.plugins.tooltip.titleFont = { weight: '700' };
    Ch.defaults.maintainAspectRatio = false;
    // PENTING: ubah properti, JANGAN ganti objeknya. Chart.js membaca daftar opsi animasi
    // (type, easing, from, to, ...) dari Object.keys(defaults.animation). Mengganti objek dengan
    // { duration } menghapus 'type' → animasi warna/opacity kehilangan interpolator →
    // "this._fn is not a function", loop animasi berhenti, dan grafik tampil kosong.
    Ch.defaults.animation.duration = 700;
    Ch.defaults.animation.easing = 'easeOutQuart';
    Ch.defaults.elements.line.cubicInterpolationMode = 'monotone'; // lengkung halus tanpa melewati nilai data
    Ch.defaults.elements.line.borderCapStyle = 'round';
    Ch.defaults.elements.line.borderJoinStyle = 'round';
    Ch.defaults.elements.point.hoverBorderWidth = 4;
    Ch.defaults.elements.point.hoverBorderColor = '#fff';
    Ch.defaults.elements.bar.borderRadius = 10;
    Ch.defaults.elements.bar.borderSkipped = false;
  }

  /* Plugin label angka: opsi plugins.valueLabels = { mode: 'bar'|'point'|'last', fmt: fn, minPx } */
  const valueLabels = {
    id: 'valueLabels',
    afterDatasetsDraw(chart, args, opts) {
      if (!opts || !opts.mode) return;
      const { ctx } = chart;
      ctx.save();
      ctx.font = '600 11px ' + root.Chart.defaults.font.family;
      chart.data.datasets.forEach((ds, di) => {
        const meta = chart.getDatasetMeta(di);
        if (meta.hidden || ds.noLabels) return;
        meta.data.forEach((el, i) => {
          const v = ds.data[i];
          const val = (v && typeof v === 'object') ? v.y : v;
          if (val == null || (opts.skipZero && !val)) return;
          if (opts.mode === 'last' && i !== lastIndex(ds.data)) return;
          const txt = opts.fmt ? opts.fmt(val, ds, i) : String(val);
          if (opts.mode === 'bar') {
            const horiz = chart.options.indexAxis === 'y';
            const size = horiz ? Math.abs(el.x - el.base) : Math.abs(el.base - el.y);
            const stacked = chart.options.scales && chart.options.scales[horiz ? 'x' : 'y'] && chart.options.scales[horiz ? 'x' : 'y'].stacked;
            if (stacked) {
              if (size < (opts.minPx || 16)) return;
              ctx.fillStyle = ds.labelColor || '#fff';
              ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
              horiz ? ctx.fillText(txt, (el.x + el.base) / 2, el.y) : ctx.fillText(txt, el.x, (el.y + el.base) / 2);
            } else {
              ctx.fillStyle = C.navy;
              if (horiz) { ctx.textAlign = val < 0 ? 'right' : 'left'; ctx.textBaseline = 'middle'; ctx.fillText(txt, el.x + (val < 0 ? -5 : 5), el.y); }
              else { ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(txt, el.x, el.y - 4); }
            }
          } else {
            ctx.fillStyle = C.navy;
            if (opts.mode === 'last') { ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(txt, el.x + 8, el.y); }
            else { ctx.textAlign = 'center'; ctx.textBaseline = opts.below ? 'top' : 'bottom'; ctx.fillText(txt, el.x, opts.below ? el.y + 9 : el.y - 8); }
          }
        });
      });
      ctx.restore();
    },
  };
  function lastIndex(arr) { for (let i = arr.length - 1; i >= 0; i--) if (arr[i] != null && !(typeof arr[i] === 'object' && arr[i].y == null)) return i; return -1; }

  function make(canvas, cfg) {
    if (!root.Chart) { canvas.parentElement.innerHTML = '<div class="empty">Pustaka grafik tidak termuat.</div>'; return null; }
    const key = canvas.id;
    if (charts.has(key)) { safeDestroy(charts.get(key)); charts.delete(key); }
    const orphan = root.Chart.getChart && root.Chart.getChart(canvas); // grafik lama di canvas yang sama
    if (orphan) safeDestroy(orphan);
    cfg.plugins = (cfg.plugins || []).concat([valueLabels, guide]);
    let ch;
    const still = !root.AsystMotion || root.AsystMotion.reduced();
    const play = api.entrance && root.AsystMotion && !root.AsystMotion.reduced() && root.IntersectionObserver;
    cfg.options = cfg.options || {};
    const sets = cfg.data.datasets, labels = cfg.data.labels, next = sets.map(d => d.data), seen = last.get(key);
    const morph = !still && !api.entrance && seen && !sets.every((d, k) => next[k].every((v, i) => { const o = seen.get(d.label); return o && o.get(labels[i]) === v; }));
    if (still) cfg.options.animation = false;
    else if (play) cfg.options.animation = { duration: 1100, easing: 'easeOutQuart', delay: c => (c.type === 'data' && c.chart.$enter ? c.dataIndex * 55 + c.datasetIndex * 110 : 0) };
    else if (!morph) cfg.options.animation = { duration: 0 };
    // Saat filter berubah, grafik mulai dari nilai lama lalu mengalir ke nilai baru.
    if (morph) sets.forEach((d, k) => { const o = seen.get(d.label) || new Map(); d.data = next[k].map((v, i) => (v == null ? v : o.get(labels[i]) || 0)); });
    if (cfg.type === 'bar') sets.forEach(d => { d.backgroundColor = soften(d.backgroundColor, cfg.options.indexAxis === 'y'); });
    try { ch = new root.Chart(canvas.getContext('2d'), cfg); }
    catch (e) {
      console.error('[ASYST] Grafik gagal dibuat:', e);
      canvas.insertAdjacentHTML('afterend', '<div class="chart-empty">Grafik tidak dapat ditampilkan. Muat ulang halaman.</div>');
      return null;
    }
    charts.set(key, ch);
    last.set(key, new Map(sets.map((d, k) => [d.label, new Map(labels.map((l, i) => [l, next[k][i]]))])));
    if (morph) { ch.update('none'); ch.data.datasets.forEach((d, k) => { d.data = next[k]; }); ch.update(); }
    if (play) playOnView(canvas, ch, key);
    return ch;
  }
  const last = new Map(); // nilai terakhir tiap grafik, untuk transisi antar filter
  /* Isian batang bergradasi lembut searah batangnya. */
  function soften(color, horiz) {
    return c => {
      const base = Array.isArray(color) ? color[c.dataIndex || 0] : color, a = c.chart.chartArea;
      if (!a || typeof base !== 'string' || base[0] !== '#' || c.type !== 'data') return base;
      const g = horiz ? c.chart.ctx.createLinearGradient(a.left, 0, a.right, 0) : c.chart.ctx.createLinearGradient(0, a.bottom, 0, a.top);
      g.addColorStop(0, base); g.addColorStop(1, mix(base, .28));
      return g;
    };
  }
  function mix(hex, k) { const n = parseInt(hex.slice(1), 16); return 'rgb(' + [16, 8, 0].map(s => { const v = (n >> s) & 255; return Math.round(v + (255 - v) * k); }).join(',') + ')'; }
  /* Garis pemandu vertikal yang mengikuti titik aktif pada grafik garis. */
  const guide = {
    id: 'guide',
    beforeDatasetsDraw(chart) {
      const act = chart.config.type === 'line' && chart.getActiveElements()[0];
      if (!act) return;
      const { ctx, chartArea: a } = chart;
      ctx.save(); ctx.strokeStyle = 'rgba(60,87,167,.35)'; ctx.setLineDash([4, 5]); ctx.beginPath(); ctx.moveTo(act.element.x, a.top); ctx.lineTo(act.element.x, a.bottom); ctx.stroke(); ctx.restore();
    },
  };
  /* Grafik digambar dari nol saat pertama kali terlihat, bukan saat masih di bawah layar. */
  function playOnView(canvas, ch, key) {
    const io = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting)) return;
      io.disconnect();
      if (charts.get(key) !== ch) return;
      ch.$enter = true; ch.reset(); ch.update();
      setTimeout(() => { ch.$enter = false; }, 100);
    });
    io.observe(canvas);
  }
  /* Penghancuran grafik tidak boleh menggagalkan pembuatan grafik berikutnya. */
  function safeDestroy(ch) { try { ch.stop(); } catch (e) { /* abaikan */ } try { ch.destroy(); } catch (e) { console.warn('[ASYST] Grafik gagal dibersihkan:', e); } }
  function destroyAll() { charts.forEach(safeDestroy); charts.clear(); }
  function forget() { last.clear(); }

  const pctAxis = (max) => ({ min: 0, max: max || 100, ticks: { callback: v => v + '%', stepSize: 20 }, grid: { color: C.grid }, border: { display: false } });
  const catAxis = { grid: { display: false }, border: { color: C.grid } };

  /* entrance = true hanya saat pindah halaman (diatur app.js), agar perubahan filter tetap cepat. */
  const api = { C, base, make, destroyAll, pctAxis, catAxis, forget, entrance: false };
  root.AsystCharts = api;
})(window);

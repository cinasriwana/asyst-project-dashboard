/* Lapisan gerak: judul per huruf, angka berputar, kemunculan panel, transisi lingkaran saat masuk.
 * Hanya tampilan — tidak menghitung atau mengubah data. Semua efek mati bila pengguna memilih "reduce motion". */
(function (root) {
  'use strict';
  const reduced = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* Judul halaman: teks utama tebal + kata aksen. Huruf muncul berurutan. */
  function title(el, main, accent, animate) {
    el.setAttribute('aria-label', (main + ' ' + (accent || '')).trim());
    let i = 0;
    const word = (w, cls) => '<span class="mo-word ' + (cls || '') + '">' +
      (animate && !reduced() ? Array.from(w).map(c => '<span class="mo-ch" style="--i:' + (i++) + '">' + esc(c) + '</span>').join('') : esc(w)) + '</span>';
    const words = (t, cls) => String(t).split(/\s+/).filter(Boolean).map(w => word(w, cls)).join(' ');
    el.innerHTML = '<span aria-hidden="true">' + words(main) + (accent ? ' ' + words(accent, 'accent') : '') + '</span>';
  }

  /* Angka berputar dari nilai lama ke nilai baru; setelah selesai DOM kembali menjadi teks biasa. */
  const last = new Map();
  function roll(el, key, fresh) {
    const text = el.textContent;
    const prev = fresh ? null : last.get(key);
    last.set(key, text);
    if (reduced() || prev === text) return;
    const digits = text.replace(/\D/g, '');
    const from = (prev ? prev.replace(/\D/g, '') : '').padStart(digits.length, '0').slice(-digits.length);
    let di = 0;
    el.innerHTML = '<span class="od-sr">' + esc(text) + '</span><span class="od" aria-hidden="true">' + Array.from(text).map(c => {
      if (!/\d/.test(c)) return '<span>' + esc(c) + '</span>';
      const f = from[di], d = di++;
      return '<span class="od-d"><span class="od-c" data-to="' + c + '" style="transform:translateY(-' + (+f) * 10 + '%);transition-delay:' + d * 70 + 'ms">' +
        '0123456789'.split('').map(n => '<i>' + n + '</i>').join('') + '</span></span>';
    }).join('') + '</span>';
    void el.offsetWidth; // paksa posisi awal tercatat sebelum transisi dimulai
    el.querySelectorAll('.od-c').forEach(c => { c.style.transform = 'translateY(-' + (+c.dataset.to) * 10 + '%)'; });
    clearTimeout(el._od);
    el._od = setTimeout(() => { el.textContent = text; }, 1000 + digits.length * 70);
  }
  function rollAll(scope, fresh) { scope.querySelectorAll('[data-roll]').forEach(el => roll(el, el.dataset.roll, fresh)); }

  /* Kemunculan bergantian. Elemen di bawah layar menunggu sampai digulir ke sana. */
  let io = null;
  function enter(content) {
    if (io) { io.disconnect(); io = null; }
    if (reduced() || !root.IntersectionObserver) return;
    const items = [];
    Array.from(content.children).forEach(ch => {
      const parts = ch.matches('.ov-hero, .insights, .grid-2, .grid-3, .kpis') ? ch.querySelectorAll(':scope > *, :scope > .ov-tiles > *') : [ch];
      parts.forEach(p => { if (!p.matches('.ov-tiles')) items.push(p); });
    });
    const show = (el, i) => {
      el.classList.remove('mo-wait');
      el.style.setProperty('--i', i);
      el.classList.add('mo-in');
      const done = e => { if (e.target !== el) return; el.classList.remove('mo-in'); el.style.removeProperty('--i'); el.removeEventListener('animationend', done); };
      el.addEventListener('animationend', done);
    };
    io = new IntersectionObserver(es => {
      let k = 0;
      es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); show(e.target, k++); } });
    }, { rootMargin: '0px 0px -4% 0px' });
    items.forEach(el => { el.classList.add('mo-wait'); io.observe(el); });
  }

  /* Transisi lingkaran saat dashboard pertama kali dibuka setelah login. */
  function reveal(app) {
    if (reduced()) return;
    document.documentElement.classList.add('mo-stage');
    app.classList.add('mo-reveal');
    const end = () => { app.classList.remove('mo-reveal'); document.documentElement.classList.remove('mo-stage'); };
    app.addEventListener('animationend', function h(e) { if (e.target === app) { app.removeEventListener('animationend', h); end(); } });
    setTimeout(end, 1600); // pengaman bila animationend tidak terkirim (tab di latar belakang)
  }

  /* Cahaya lembut yang mengikuti kursor pada kartu. */
  document.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    const c = e.target.closest && e.target.closest('.tile, .insight, .ov-monitor, .kpi');
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    c.style.setProperty('--my', (e.clientY - r.top) + 'px');
  }, { passive: true });

  root.AsystMotion = Object.freeze({ reduced, title, roll, rollAll, enter, reveal, forget: () => last.clear() });
})(window);

/* Tampilan halaman masuk: gelombang bergerak dan pilihan peran.
 * Tidak memproses akun — pengiriman form ditangani js/auth.js. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TEXT = {
    po: ['Kelola proyek, jaga ritme.', 'Tambah laporan mingguan dan pantau seluruh portofolio IT.'],
    viewer: ['Lihat progres, ambil keputusan.', 'Pantau status, jadwal, dan risk proyek kapan saja.'],
  };

  document.addEventListener('DOMContentLoaded', () => {
    const root = $('login-screen'), svg = $('auth-waves'), card = $('auth-card');
    if (!root || !svg) return;
    let role = 'po', timer = 0;

    /* ---------- Pilihan peran ---------- */
    function paint() {
      const [t, p] = TEXT[role], box = $('auth-copy');
      box.innerHTML = '<h1></h1><p></p>';
      box.firstChild.textContent = t; box.lastChild.textContent = p;
      root.dataset.role = role;
      root.dataset.side = role === 'viewer' ? 'left' : 'right'; // sisi form pada layar lebar
      root.querySelectorAll('[name="auth-role"]').forEach(r => { r.checked = r.value === role; });
    }
    root.querySelectorAll('[name="auth-role"]').forEach(r => r.addEventListener('change', () => {
      role = r.value; root.dataset.role = role;
      // Layar lebar: form memudar, panel bergeser ke sisi lain, lalu form muncul di sisi yang kosong. HP: hanya teks & warna.
      const wide = innerWidth > 860, moving = wide ? [$('auth-copy'), card] : [$('auth-copy')];
      moving.forEach(x => x.classList.add('swap'));
      clearTimeout(timer);
      timer = setTimeout(() => { paint(); [$('auth-copy'), card].forEach(x => x.classList.remove('swap')); }, reduced() ? 0 : wide ? 560 : 240);
      if (!wide) bump = 1;
      kick();
    }));

    /* ---------- Gelombang ----------
     * Satu wilayah berwarna dengan tepi bergelombang: di sisi kiri untuk Project Officer, kanan untuk Viewer (desktop), atau di atas (HP).
     * Setiap nilai mengejar targetnya dengan kecepatan berbeda sehingga geraknya terasa cair. */
    const region = $('wv-region'), base = $('wv-base'), bands = Array.from(svg.querySelectorAll('.wv'));
    const cur = { a: -.2, b: 1.25, tilt: 0, lift: 0, px: 0, py: 0 };
    let t = 0, last = 0, raf = 0, bump = 0, mx = 0, my = 0;
    const target = () => {
      const small = innerWidth <= 860, v = role === 'viewer';
      if (small) return { a: -.2, b: .34, tilt: v ? .3 : 0, lift: v ? .03 : 0 };
      return v ? { a: .47, b: 1.2, tilt: 1, lift: .06 } : { a: -.2, b: .53, tilt: 0, lift: 0 };
    };
    const line = pts => {
      let d = '';
      for (let i = 1; i < pts.length - 1; i++) { const p = pts[i], n = pts[i + 1]; d += 'Q' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + ' ' + ((p[0] + n[0]) / 2).toFixed(1) + ' ' + ((p[1] + n[1]) / 2).toFixed(1); }
      const e = pts[pts.length - 1];
      return d + 'L' + e[0].toFixed(1) + ' ' + e[1].toFixed(1);
    };
    function draw() {
      const W = innerWidth, H = innerHeight, small = W <= 860, N = 16;
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      const edge = (pos, s) => Array.from({ length: N + 1 }, (_, i) => {
        const u = i / N, w = Math.sin(u * 4.6 + t * .55 + s) * .6 + Math.sin(u * 8.3 - t * .4 + s) * .4;
        return small ? [u * W, pos * H + w * 20] : [pos * W + w * W * .026, u * H];
      });
      const A = edge(cur.a, 1.7), B = edge(cur.b, 0).reverse();
      const d = 'M' + A[0] + line(A) + 'L' + B[0] + line(B) + 'Z';
      region.setAttribute('d', d); base.setAttribute('d', d);
      const x0 = small ? 0 : Math.max(0, cur.a) * W - 40, x1 = small ? W : Math.min(1, cur.b) * W + 60, h = small ? Math.max(cur.b, .1) * H : H;
      const w = x1 - x0;
      bands.forEach((b, k) => {
        const depth = (k + 1) * 5;
        const top = [], bot = [];
        for (let i = 0; i <= N; i++) {
          const u = i / N;
          const flow = Math.sin(u * 3.7 + t * (.32 + k * .05) + k * .55) * .085 + Math.sin(u * 6.4 - t * .27 + k) * .03;
          const slope = (.5 - u) * .34 * (1 - cur.tilt) + (Math.pow(u, 1.8) * .75 - .3) * cur.tilt;
          const y = (.05 + k * .098 - cur.lift + slope + flow * (1 + bump * .7)) * h + cur.py * depth;
          const thick = (.1 + .035 * Math.sin(u * 3 + t * .4 + k * 1.3)) * h;
          const x = x0 + u * w + cur.px * depth;
          top.push([x - (i ? 0 : 60) + (i === N ? 60 : 0), y]); bot.push([x - (i ? 0 : 60) + (i === N ? 60 : 0), y + thick + 2]);
        }
        bot.reverse();
        b.setAttribute('d', 'M' + top[0] + line(top) + 'L' + bot[0] + line(bot) + 'Z');
      });
    }
    function frame(now) {
      raf = 0;
      if (root.hidden || document.hidden) { last = 0; return; }
      const dt = Math.min(.05, last ? (now - last) / 1000 : .016); last = now;
      t += dt * (1 + bump * 3);
      const g = target(), ease = (k, sp) => { cur[k] += (g[k] - cur[k]) * (1 - Math.exp(-dt * sp)); };
      ease('a', role === 'viewer' ? 5 : 7); ease('b', role === 'viewer' ? 7 : 5); ease('tilt', 2.6); ease('lift', 2.6);
      cur.px += (mx - cur.px) * dt * 3; cur.py += (my - cur.py) * dt * 3; bump *= Math.exp(-dt * 1.8);
      draw();
      raf = requestAnimationFrame(frame);
    }
    function kick() {
      if (reduced()) { Object.assign(cur, target()); bump = 0; draw(); return; }
      if (!raf && !root.hidden) { last = 0; raf = requestAnimationFrame(frame); }
    }
    root.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; } }, { passive: true });
    addEventListener('resize', () => { if (!root.hidden) { if (reduced()) Object.assign(cur, target()); draw(); } });
    document.addEventListener('visibilitychange', kick);
    // Saat layar masuk tampil: warna memenuhi layar lalu menyusut ke posisinya.
    new MutationObserver(() => {
      if (root.hidden) { root.classList.remove('ready'); return; }
      root.classList.add('intro'); setTimeout(() => root.classList.remove('intro'), 1100);
      Object.assign(cur, { a: -.2, b: 1.25 }); paint(); draw(); kick();
      requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ready')));
    }).observe(root, { attributes: true, attributeFilter: ['hidden'] });
    paint();
    if (!root.hidden) { draw(); kick(); root.classList.add('ready'); }
  });
})();

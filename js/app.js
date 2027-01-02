/* Bootstrap aplikasi: memuat dataset (+ laporan tambahan dari browser), router hash, sidebar, filter global */
(function (root) {
  'use strict';
  const U = root.AsystUI, P = root.AsystPages, CH = root.AsystCharts, MO = root.AsystMotion, CMD = root.AsystCommand;
  const { esc, state } = U;
  const NAV = [
    ['overview', 'Overview', 'overview', 'Pemantauan'],
    ['projects', 'Daftar Proyek', 'list', 'Pemantauan'],
    ['project', 'Detail Proyek', 'detail', 'Pemantauan'],
    ['schedule', 'Jadwal UAT & Go Live', 'calendar', 'Pemantauan'],
    ['analysis', 'Analisis Proyek', 'analysis', 'Pemantauan'],
    ['add', 'Tambah Laporan', 'upload', 'Data'],
  ];
  /* Rute yang butuh izin khusus. Rute lain cukup 'dashboard:view'. */
  const ROUTE_PERMS = { add: 'report:create' };
  const AUTH = () => root.ASYST_AUTH;
  const canRoute = route => !!AUTH() && AUTH().can(ROUTE_PERMS[route] || 'dashboard:view');
  const LS_SIDE = 'asyst-sidebar-collapsed';
  const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* abaikan */ } };

  /* Akun Viewer dipakai oleh Project Manager. */
  const displayName = u => !u ? 'Pengguna' : u.role === 'viewer' ? 'Project Manager' : u.full_name || 'Pengguna';

  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '');
    const [pathPart, query] = h.split('?');
    const parts = pathPart.split('/').filter(Boolean);
    const route = parts[0] ? parts[0].split('#')[0] : 'overview';
    const params = {};
    if (route === 'project' && parts[1]) params.id = decodeURIComponent(parts[1].split('#')[0]);
    (query || '').split('&').forEach(kv => { const [k, v] = kv.split('='); if (k) params[k] = decodeURIComponent(v || ''); });
    return { route: P[route] ? route : 'overview', params };
  }

  function shell() {
    let group = '';
    const navHtml = NAV.filter(([id]) => canRoute(id)).map(([id, label, ic, grp]) => {
      const head = grp !== group ? '<div class="nav-label">' + esc(grp) + '</div>' : '';
      group = grp;
      return head + '<a href="#/' + id + '" data-route="' + id + '" data-tip="' + esc(label) + '"' + (id === 'add' ? ' class="cta"' : '') + '>' + U.icon(ic) + '<span>' + esc(label) + '</span></a>';
    }).join('');
    const app = document.getElementById('app');
    app.innerHTML =
      '<aside class="sidebar" id="sidebar" aria-label="Navigasi">' +
        '<div class="brand"><img src="assets/images/asyst-logo-ui.png" alt="ASYST – Garuda Indonesia Group" class="brand-logo">' +
        '<img src="assets/images/asyst-mark.png" alt="ASYST" class="brand-mark"><div class="brand-sub">IT Project Monitoring</div></div>' +
        '<div class="nav-wrap"><nav class="nav" id="nav" aria-label="Menu utama"><span class="nav-glide" aria-hidden="true"></span>' + navHtml + '</nav></div>' +
        '<button class="nav-close" id="nav-close" type="button" aria-label="Tutup menu">' + U.icon('close') + '</button>' +
        '<div class="side-account" id="side-account">' +
          '<button class="logout-btn" id="logout-btn" type="button" title="Keluar" aria-label="Keluar" data-tip="Keluar">' + U.icon('logout') + '<span>Keluar</span></button>' +
        '</div>' +
        '<div class="side-foot"><button class="side-toggle" id="side-toggle" type="button" aria-label="Sembunyikan / tampilkan sidebar">' + U.icon('collapse') + '<span>Ciutkan menu</span></button></div>' +
      '</aside>' +
      '<div class="main"><div class="topbar-row"><button class="icon-btn" id="menu" type="button" aria-label="Tampilkan / sembunyikan menu" title="Tampilkan / sembunyikan menu">' + U.icon('menu') + '</button>' +
      '<div class="crumb"><span class="crumb-a">ASYST PMO</span><span class="crumb-b" id="crumb"></span></div><time class="clock" id="clock"></time><span class="topbar-spacer"></span>' +
      '<button class="search-btn" id="cmd-open" type="button" aria-label="Cari halaman, proyek, atau PM">' + U.icon('search') + '<span>Cari proyek, PM, halaman</span><kbd>Ctrl K</kbd></button>' +
      '<div class="bell-wrap"><button class="icon-btn" id="bell" type="button" aria-haspopup="true" aria-expanded="false" aria-controls="bell-pop"></button><div class="pop" id="bell-pop" hidden></div></div>' +
      '<div class="account-info" id="account"><div class="account-avatar" id="account-avatar" aria-hidden="true">' + U.icon('user') + '</div><div class="account-text"><div class="account-name" id="account-name">Pengguna</div><div class="account-role" id="account-role">Viewer</div></div></div></div>' +
      '<header class="topbar"><div class="topbar-title"><div><h1 class="page-title" id="ptitle"></h1><div class="page-sub" id="psub"></div></div><span class="topbar-spacer"></span><span id="dschip"></span>' +
      '<button class="btn filters-toggle" id="ftoggle" type="button">' + U.icon('filter') + ' Filter</button></div>' +
      '<div class="filters-wrap" id="fwrap"><div class="filters" id="filters"></div></div></header><main class="content" id="content" tabindex="-1"></main></div>';
    if (lsGet(LS_SIDE) === '1') app.classList.add('collapsed');
    const toggleSide = () => {
      if (window.matchMedia('(max-width: 900px)').matches) { setNav(!app.classList.contains('nav-open')); return; }
      app.classList.toggle('collapsed'); lsSet(LS_SIDE, app.classList.contains('collapsed') ? '1' : '0');
      setTimeout(() => { root.dispatchEvent(new Event('resize')); glide(); }, 300);
    };
    document.getElementById('menu').addEventListener('click', toggleSide);
    document.getElementById('side-toggle').addEventListener('click', toggleSide);

    // Informasi akun yang sedang login (dari ASYST_AUTH — profil beku, bukan variabel global yang bisa diubah)
    const currentUser = AUTH() && AUTH().currentUser;
    if (currentUser) {
      const fullName = displayName(currentUser);
      document.getElementById('account-name').textContent = fullName;
      document.getElementById('account-role').textContent = AUTH().roleLabel(currentUser.role, true);
      const initials = fullName.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
      if (initials) document.getElementById('account-avatar').textContent = initials;
      document.getElementById('account').title = fullName + ' — ' + AUTH().roleLabel(currentUser.role);
    }

    // Tombol logout
    document.getElementById('logout-btn').addEventListener('click', async () => {
      const confirmed = await U.confirmDialog({
        title: 'Keluar dari dashboard?',
        message: 'Sesi Anda akan diakhiri. Masuk kembali untuk membuka dashboard.',
        confirmText: 'Keluar', icon: 'logout', tone: 'danger',
      });
      if (!confirmed) return;
      const btn = document.getElementById('logout-btn');
      if (btn) btn.disabled = true;
      try { await AUTH().logout(); }
      catch (err) { console.error(err); if (btn) btn.disabled = false; U.toast('Gagal keluar: ' + (err.message || 'kesalahan tidak diketahui'), 'error'); }
    });

    document.getElementById('ftoggle').addEventListener('click', () => document.getElementById('fwrap').classList.toggle('open'));
    document.getElementById('sidebar').addEventListener('click', e => { if (e.target.closest('a')) setNav(false); });
    document.getElementById('nav-close').addEventListener('click', () => { setNav(false); document.getElementById('menu').focus(); });
    document.getElementById('nav').addEventListener('scroll', wheel, { passive: true });
    document.getElementById('cmd-open').addEventListener('click', CMD.open);
    const bell = document.getElementById('bell'), pop = document.getElementById('bell-pop');
    const setPop = on => { pop.hidden = !on; bell.setAttribute('aria-expanded', String(on)); };
    bell.addEventListener('click', () => setPop(pop.hidden));
    pop.addEventListener('click', e => {
      if (e.target.closest('a')) setPop(false);
      if (e.target.closest('#pop-all')) {
        setPop(false);
        const jump = () => { const t = document.getElementById('p-att'); if (t) t.scrollIntoView({ behavior: MO.reduced() ? 'auto' : 'smooth', block: 'start' }); };
        if (parseHash().route === 'overview') jump(); else { location.hash = '#/overview'; setTimeout(jump, 350); }
      }
    });
    app.addEventListener('click', e => { if (!e.target.closest('.bell-wrap')) setPop(false); });
    tick();
  }

  /* ---------- Sidebar: penanda aktif yang meluncur (desktop) & roda pilihan layar penuh (HP) ---------- */
  const isMobile = () => window.matchMedia('(max-width: 900px)').matches;
  function glide() {
    const nav = document.getElementById('nav'); if (!nav) return;
    const a = nav.querySelector('a.active'), g = nav.querySelector('.nav-glide');
    if (!a) { g.style.opacity = 0; return; }
    g.style.opacity = 1; g.style.height = a.offsetHeight + 'px'; g.style.transform = 'translateY(' + a.offsetTop + 'px)';
  }
  function wheel() {
    const nav = document.getElementById('nav'); if (!nav || !isMobile()) return;
    const mid = nav.scrollTop + nav.clientHeight / 2;
    let best = null, bd = Infinity;
    nav.querySelectorAll('a').forEach(a => {
      const d = Math.abs(a.offsetTop + a.offsetHeight / 2 - mid);
      a.style.setProperty('--far', Math.min(1, d / 170).toFixed(3));
      if (d < bd) { bd = d; best = a; }
    });
    nav.querySelectorAll('a').forEach(a => a.classList.toggle('mid', a === best));
  }
  function setNav(open) {
    const app = document.getElementById('app'), nav = document.getElementById('nav');
    app.classList.toggle('nav-open', open);
    document.documentElement.classList.toggle('nav-lock', open);
    document.getElementById('menu').setAttribute('aria-expanded', String(open));
    if (!open) return;
    const a = nav.querySelector('a.active') || nav.querySelector('a');
    nav.scrollTop = a.offsetTop + a.offsetHeight / 2 - nav.clientHeight / 2;
    wheel();
    document.getElementById('nav-close').focus({ preventScroll: true });
  }
  function tick() {
    const c = document.getElementById('clock'); if (!c) return;
    const n = new Date();
    c.textContent = n.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) + ' · ' + n.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  }

  function filterBar(route) {
    const m = state.model, f = state.filters;
    const opt = (v, l, sel) => '<option value="' + esc(v) + '"' + (v === sel ? ' selected' : '') + '>' + esc(l) + '</option>';
    const hide = route === 'add';
    document.getElementById('fwrap').style.display = hide ? 'none' : '';
    document.getElementById('ftoggle').style.visibility = hide ? 'hidden' : '';
    if (hide) return;
    const simple = route === 'overview' && AUTH().role === 'viewer';
    const active = ['group', 'pm', 'status', 'risk'].filter(k => f[k]).length;
    document.getElementById('ftoggle').innerHTML = U.icon('filter') + ' Filter' + (active ? ' (' + active + ')' : '');
    // jumlah proyek untuk tiap pilihan, dengan filter lain tetap berlaku (pilihan yang hasilnya 0 dinonaktifkan)
    const cnt = (k, v) => U.filteredIds(null, { filters: Object.assign({}, f, { [k]: v }) }).length;
    const optc = (k, v, l, sel) => { const n = cnt(k, v); return '<option value="' + esc(v) + '"' + (v === sel ? ' selected' : '') + (n === 0 && v !== sel ? ' disabled' : '') + '>' + esc(l) + ' (' + n + ')</option>'; };
    document.getElementById('filters').innerHTML =
      '<label class="field"><span>Periode laporan</span><select id="f-per">' + m.periods.slice().reverse().map(p => opt(p.id, p.label, state.period)).join('') + '</select></label>' +
      '<label class="field"><span>Project Manager</span><select id="f-pm">' + optc('pm', '', 'Semua PM', f.pm) + U.pmNames().map(n => optc('pm', n, n, f.pm)).join('') + '</select></label>' +
      '<label class="field"><span>Status</span><select id="f-status">' + optc('status', '', 'Semua', f.status) + ['On Progress', 'Hold', 'Done'].map(x => optc('status', x, x, f.status)).join('') + '</select></label>' +
      '<label class="field"><span>Risk</span><select id="f-risk">' + optc('risk', '', 'Semua', f.risk) + optc('risk', 'any', 'Ada risk tercatat', f.risk) + root.AsystModel.RISK_LEVELS.map(r => optc('risk', r.id, r.label, f.risk)).join('') + '</select></label>' +
      (simple ? '' : '<label class="field"><span>Tanggal acuan</span><input type="date" id="f-ref" value="' + esc(state.refDate) + '" title="Dipakai untuk menghitung UAT mendatang & target yang sudah lewat"></label>') +
      (active || state.period !== m.periods[m.periods.length - 1].id ? '<button class="btn ghost" id="f-reset">Reset filter</button>' : '');
    const bind = (id, fn) => document.getElementById(id).addEventListener('change', e => { fn(e.target.value); state.listPage = 1; render(); });
    bind('f-per', v => { state.period = v; });
    bind('f-pm', v => { f.pm = v; state.linesSelected = null; });
    bind('f-status', v => { f.status = v; });
    bind('f-risk', v => { f.risk = v; });
    if (!simple) bind('f-ref', v => { state.refDate = v || U.todayISO(); });
    const rs = document.getElementById('f-reset');
    if (rs) rs.addEventListener('click', () => { state.filters = { group: '', pm: '', status: '', risk: '' }; state.period = m.periods[m.periods.length - 1].id; state.refDate = U.todayISO(); state.listQuery = ''; render(); });
  }

  function deniedPage(route) {
    const label = (NAV.find(n => n[0] === route) || [route, route])[1];
    return { title: 'Akses dibatasi', sub: label, render: el => {
      el.innerHTML = '<section class="panel"><div class="empty-state">' + U.icon('lock') + '<h3>Halaman ini khusus Project Officer</h3>' +
        '<p>Akun ' + esc(AUTH() ? AUTH().roleLabel() : '') + ' dapat melihat dashboard, daftar & detail proyek, jadwal, dan analisis, tetapi tidak dapat menambah, mengunggah, atau menghapus laporan.</p>' +
        '<a class="btn primary" href="#/overview">Buka Overview</a></div></section>';
    } };
  }

  function render() {
    if (!active) return;
    const { route, params } = parseHash();
    const allowed = canRoute(route);
    const page = allowed ? P[route] : deniedPage(route);
    CH.destroyAll();
    document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('active', a.dataset.route === route));
    document.querySelectorAll('.nav a').forEach(a => { if (a.dataset.route === route) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    glide();
    // Animasi masuk hanya saat berpindah halaman; perubahan filter cukup memutar angka yang berubah.
    const routeKey = route + '|' + (params.id || '');
    const fresh = routeKey !== lastRoute; lastRoute = routeKey;
    const user = AUTH() && AUTH().currentUser;
    if (route === 'overview') MO.title(document.getElementById('ptitle'), 'Selamat datang,', displayName(user), fresh);
    else { const w = page.title.split(' '); const acc = w.length > 1 ? w.splice(-(/&/.test(page.title) ? 2 : 1)).join(' ') : ''; MO.title(document.getElementById('ptitle'), w.join(' '), acc, fresh); }
    document.getElementById('crumb').textContent = (NAV.find(n => n[0] === route) || [route, page.title])[1];
    let sub = page.sub;
    if (allowed && route === 'project' && params.id && state.model.projectById.get(params.id)) sub = state.model.projectById.get(params.id).pmo + ' – ' + state.model.projectById.get(params.id).shortName;
    document.getElementById('psub').textContent = sub;
    document.getElementById('dschip').innerHTML = U.datasetChip();
    document.title = page.title + ' – IT Project Monitoring Dashboard ASYST';
    filterBar(allowed ? route : 'add');
    const el = document.getElementById('content');
    CMD.bell(document.getElementById('bell'), document.getElementById('bell-pop'));
    CH.entrance = fresh;
    try { page.render(el, params); if (fresh) MO.enter(el); MO.rollAll(el, fresh); }
    catch (err) { console.error(err); el.innerHTML = '<section class="panel"><div class="empty-state">' + U.icon('warn') + '<h3>Halaman gagal ditampilkan</h3><p>' + esc(err.message) + '</p><button class="btn" type="button" onclick="location.reload()">Muat ulang halaman</button></div></section>'; }
    finally { CH.entrance = false; }
  }

  let signature = '';
  let checking = false;
  let offline = false;
  function signatureOf(records) {
    return records.filter(r => !r.localOnly).map(r => r.storagePath).join('|');
  }

  async function reloadReport(focusPeriod) {
    const session = runId;
    const recs = await root.AsystStore.list();
    if (!active || session !== runId) return;
    const period = state.period;
    const latest = state.model.periods.at(-1).id;
    const filters = state.filters;
    state.datasets.report = root.AsystStore.merge(state.datasets.reportBase, recs);
    if (state.datasetKey === 'report' || focusPeriod) {
      U.loadDataset('report');
      state.filters = filters;
      const selected = focusPeriod || (period !== latest ? period : null);
      if (state.model.periods.some(p => p.id === selected)) state.period = selected;
    }
    signature = signatureOf(recs);
    render();
  }

  async function syncViewer() {
    if (!active || checking || document.hidden || AUTH().role !== 'viewer') return;
    const session = runId;
    checking = true;
    try {
      const current = await root.AsystStore.versions();
      if (!active || session !== runId) return;
      if (current !== signature) {
        await reloadReport();
        if (session === runId) U.toast('Laporan mingguan telah diperbarui.', 'success');
      }
      offline = false;
    } catch (e) {
      if (!offline && session === runId) U.toast(e.message, 'warn');
      offline = true;
    } finally {
      checking = false;
    }
  }
  setInterval(syncViewer, 30000);
  document.addEventListener('visibilitychange', syncViewer);

  /* ---------- Siklus hidup aplikasi ----------
   * start(): dipanggil setiap kali pengguna terautentikasi (login / sesi dipulihkan).
   * stop():  dipanggil saat logout / sesi berakhir — membersihkan DOM, grafik, state, dan data halaman.
   * Listener global (hashchange) dipasang SEKALI di bawah, bukan di dalam start(). */
  let active = false;      // aplikasi sedang tampil untuk pengguna terautentikasi
  let runId = 0;           // membatalkan start() lama bila logout terjadi saat start() masih berjalan
  let chartsReady = false;
  let lastRoute = '';

  function appError(html) {
    document.getElementById('app').innerHTML = '<div class="app-error"><div class="empty-state">' + U.icon('warn') + html +
      '<div class="flex" style="justify-content:center"><button class="btn primary" type="button" id="app-reload">Muat ulang</button><button class="btn" type="button" id="app-logout">Keluar</button></div></div></div>';
    document.getElementById('app-reload').addEventListener('click', () => location.reload());
    document.getElementById('app-logout').addEventListener('click', () => AUTH() && AUTH().logout());
  }

  async function start() {
    if (active) stop();
    const my = ++runId;
    try { if (document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 800))]); } catch (e) { /* abaikan */ }
    if (my !== runId) return;
    if (!chartsReady) { CH.base(); chartsReady = true; }
    U.resetState();
    if (!root.ASYST_DATA) { appError('<h3>Dataset tidak ditemukan</h3><p>Pastikan berkas data/asyst-data.js termuat.</p>'); return; }
    state.datasets.reportBase = root.ASYST_DATA;
    state.datasets.report = root.ASYST_DATA;
    state.refDate = U.todayISO();
    try {
      const records = await root.AsystStore.list();
      if (my !== runId) return;
      signature = signatureOf(records);
      state.datasets.report = root.AsystStore.merge(state.datasets.reportBase, records);
    } catch (e) {
      if (my === runId) appError('<h3>Laporan belum tersedia</h3><p>' + esc(e.message) + '</p>');
      return;
    }
    if (my !== runId) return;
    try { U.loadDataset('report'); }
    catch (e) { appError('<h3>Dataset tidak valid</h3><p>' + esc((e.details || [e.message]).slice(0, 5).join('; ')) + '</p>'); return; }
    shell();
    active = true;
    if (!canRoute(parseHash().route)) history.replaceState(null, '', '#/overview');
    lastRoute = '';
    render();
    MO.reveal(document.getElementById('app'));
  }

  function stop() {
    active = false;
    runId++;
    CH.destroyAll();
    U.clearOverlays();
    MO.forget(); CH.forget(); lastRoute = '';
    document.documentElement.classList.remove('nav-lock');
    Object.keys(P).forEach(k => { if (P[k] && typeof P[k].reset === 'function') { try { P[k].reset(); } catch (e) { console.warn(e); } } });
    U.resetState();
    const app = document.getElementById('app');
    app.innerHTML = '';
    app.className = 'app';
    // Mulai dari Overview pada login berikutnya; jangan bawa rute pengguna sebelumnya.
    history.replaceState(null, '', location.pathname + location.search);
    document.title = 'IT Project Monitoring Dashboard – PT Aero Systems Indonesia (ASYST)';
  }

  setInterval(tick, 15000);
  window.addEventListener('resize', () => { if (!active) return; if (!isMobile() && document.getElementById('app').classList.contains('nav-open')) setNav(false); glide(); });
  document.addEventListener('keydown', e => {
    if (!active) return;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || '');
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!document.querySelector('.modal-backdrop')) CMD.open(); }
    else if (e.key === '/' && !typing && !document.querySelector('.modal-backdrop')) { e.preventDefault(); CMD.open(); }
    else if (e.key === 'Escape') {
      const pop = document.getElementById('bell-pop');
      if (pop && !pop.hidden) { pop.hidden = true; const b = document.getElementById('bell'); b.setAttribute('aria-expanded', 'false'); b.focus(); }
      else if (document.getElementById('app').classList.contains('nav-open')) { setNav(false); document.getElementById('menu').focus(); }
    }
  });
  window.addEventListener('hashchange', () => { if (!active) return; render(); window.scrollTo(0, 0); });
  document.addEventListener('asyst:authenticated', () => { start(); });
  document.addEventListener('asyst:signedout', stop);

  // Error tak tertangani tidak boleh membuat aplikasi diam tanpa informasi.
  window.addEventListener('error', e => { if (active && e.error) U.toast('Terjadi kesalahan: ' + (e.error.message || e.message), 'error'); });
  window.addEventListener('unhandledrejection', e => {
    const r = e.reason || {};
    if (r.name === 'AccessError') { e.preventDefault(); U.toast(r.message, 'warn'); return; }
    if (active) U.toast('Terjadi kesalahan: ' + (r.message || String(r)), 'error');
  });

  root.AsystApp = Object.freeze({ refresh: render, reloadReport, canRoute, nav: () => NAV.filter(([id]) => canRoute(id)).map(([id, label, icon]) => ({ id, label, icon })) });
})(window);

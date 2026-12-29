/* =========================================
   ASYST PMO — Autentikasi, sesi, dan hak akses (frontend)

   Alur tunggal berbasis supabase.auth.onAuthStateChange:
     INITIAL_SESSION  → sesi dipulihkan dari penyimpanan (refresh halaman) atau tidak ada
     SIGNED_IN        → login berhasil (tab ini atau tab lain)
     TOKEN_REFRESHED  → token diperbarui; pengguna sama, aplikasi tidak di-boot ulang
     SIGNED_OUT       → logout (tab ini / tab lain) atau sesi kedaluwarsa & gagal diperbarui
   Status sesi diperiksa dulu di balik layar #auth-loading, jadi layar login tidak berkedip.

   Event yang dikirim ke aplikasi:
     asyst:authenticated  (detail: profil beku {id, full_name, role})
     asyst:signedout      (detail: {reason})

   PENTING: pembatasan role di sini hanya lapisan kenyamanan & pencegahan salah klik.
   Batas keamanan yang sebenarnya adalah RLS di Supabase (lihat supabase/README.md).
========================================= */

(function () {
  "use strict";

  /* Akun yang tersedia (tidak diubah). Username dipetakan ke email login Supabase. */
  const USERNAME_EMAILS = Object.freeze({
    po_asyst: "po_asyst@login.invalid",
    viewer_asyst: "viewer_asyst@login.invalid"
  });

  /* Matriks hak akses. Role dibaca dari tabel public.profiles (bukan dari input pengguna). */
  const ROLE_DEFS = Object.freeze({
    po: Object.freeze({
      label: "Project Officer",
      short: "Project Officer",
      perms: Object.freeze(["dashboard:view", "report:create", "report:upload", "report:delete", "data:export"])
    }),
    viewer: Object.freeze({
      label: "Viewer (Project Manager)",
      short: "Viewer",
      perms: Object.freeze(["dashboard:view"])
    })
  });

  const SESSION_CHECK_TIMEOUT_MS = 12000;
  const SESSION_VERIFY_INTERVAL_MS = 5 * 60 * 1000; // validasi sesi ke server tiap 5 menit

  let currentProfile = null;   // profil beku pengguna aktif
  let currentUserId = null;    // id pengguna yang sedang/akan dimuat
  let pendingUserId = null;    // mencegah pemuatan profil ganda untuk user yang sama
  let initialResolved = false; // INITIAL_SESSION sudah diproses
  let userInitiatedLogout = false;
  let loginInFlight = false;

  const $ = id => document.getElementById(id);

  /* ---------- Tampilan ---------- */
  function setView(view) {
    const loading = $("auth-loading"), login = $("login-screen"), app = $("app");
    if (loading) loading.hidden = view !== "loading";
    if (login) login.hidden = view !== "login";
    if (app) app.hidden = view !== "app";
  }

  function showNotice(text, tone) {
    const box = $("login-notice");
    if (!box) return;
    box.textContent = text || "";
    box.className = "login-notice" + (text ? " show " + (tone || "info") : "");
  }

  function showError(text) {
    const box = $("login-error");
    if (!box) return;
    box.textContent = text || "";
    box.classList.toggle("show", !!text);
  }

  function setLoginBusy(busy) {
    const btn = document.querySelector(".login-button");
    if (!btn) return;
    btn.disabled = busy;
    btn.textContent = busy ? "Memeriksa akun…" : "Masuk";
  }

  function disableLoginForm(reason) {
    const form = $("login-form");
    if (!form) return;
    Array.from(form.elements).forEach(el => { el.disabled = true; });
    showError(reason);
  }

  /* ---------- Klasifikasi error menjadi pesan yang bisa ditindaklanjuti ---------- */
  function isNetworkError(err) {
    if (!err) return false;
    const msg = String(err.message || "");
    return err.name === "AuthRetryableFetchError" || err.status === 0 ||
      /fetch|network|Failed to fetch|NetworkError|Load failed/i.test(msg);
  }

  function loginErrorMessage(err) {
    if (isNetworkError(err)) return "Tidak dapat terhubung ke server login. Periksa koneksi internet, lalu coba lagi.";
    if (err && (err.status === 429 || err.code === "over_request_rate_limit")) return "Terlalu banyak percobaan login. Tunggu beberapa menit, lalu coba lagi.";
    if (err && err.code === "email_not_confirmed") return "Akun belum diaktifkan. Hubungi administrator dashboard.";
    if (err && err.code === "user_banned") return "Akun ini dinonaktifkan. Hubungi administrator dashboard.";
    return "Username atau password salah.";
  }

  class AccessError extends Error {
    constructor(message, code) { super(message); this.name = "AccessError"; this.code = code; }
  }

  /* ---------- Profil & role (sumber: tabel profiles, dibatasi RLS) ---------- */
  async function fetchProfile(userId) {
    const { data, error } = await supabaseClient
      .from("profiles")
      .select("id, full_name, role")
      .eq("id", userId)
      .maybeSingle();

    if (error) {
      if (isNetworkError(error)) throw new AccessError("Tidak dapat memuat data akun karena koneksi terputus. Coba lagi.", "network");
      if (error.code === "PGRST301" || /jwt|token/i.test(error.message || "")) throw new AccessError("Sesi tidak valid atau sudah berakhir. Silakan masuk kembali.", "invalid_session");
      if (error.code === "42501") throw new AccessError("Akun tidak memiliki izin membaca data profil. Hubungi administrator (periksa kebijakan RLS tabel profiles).", "rls");
      throw new AccessError("Data akun tidak dapat dimuat. Hubungi administrator dashboard.", "profile_error");
    }
    if (!data) throw new AccessError("Akun ini belum terdaftar sebagai pengguna dashboard. Hubungi administrator.", "no_profile");
    if (!Object.prototype.hasOwnProperty.call(ROLE_DEFS, data.role)) throw new AccessError("Role akun tidak dikenali. Hubungi administrator dashboard.", "bad_role");

    return Object.freeze({ id: data.id, full_name: data.full_name || "Pengguna", role: data.role });
  }

  /* ---------- Masuk / keluar aplikasi ---------- */
  function enterApp(profile) {
    currentProfile = profile;
    currentUserId = profile.id;
    loginInFlight = false;
    setLoginBusy(false);
    showError("");
    showNotice("");
    const form = $("login-form");
    if (form) form.reset();
    // Pilihan peran di layar masuk hanya tampilan; role yang berlaku selalu dari tabel profiles.
    const picked = $("login-screen") && !$("login-screen").hidden ? $("login-screen").dataset.role : null;
    setView("app");
    document.dispatchEvent(new CustomEvent("asyst:authenticated", { detail: profile }));
    if (picked && picked !== profile.role && window.AsystUI) window.AsystUI.toast("Akun ini terdaftar sebagai " + ROLE_DEFS[profile.role].short + ", jadi Anda masuk dengan akses tersebut.", "info");
  }

  const LEAVE_NOTICES = {
    expired: ["Sesi Anda telah berakhir atau Anda keluar dari tab lain. Silakan masuk kembali.", "warn"],
    switched: ["Akun di tab lain berganti. Silakan masuk kembali.", "warn"],
    timeout: ["Pemeriksaan sesi terlalu lama. Silakan masuk kembali.", "warn"],
    logout: ["Anda telah keluar dari dashboard.", "info"]
  };

  function leaveApp(reason, errorText) {
    const wasInApp = !!currentProfile;
    currentProfile = null;
    currentUserId = null;
    pendingUserId = null;
    loginInFlight = false;
    setLoginBusy(false);
    if (wasInApp) document.dispatchEvent(new CustomEvent("asyst:signedout", { detail: { reason } }));
    setView("login");
    const n = LEAVE_NOTICES[reason];
    showNotice(n ? n[0] : "", n ? n[1] : "info");
    showError(errorText || "");
  }

  async function signOutLocal() {
    try { await supabaseClient.auth.signOut({ scope: "local" }); } catch (e) { /* sesi lokal tetap dibersihkan oleh pustaka */ }
  }

  /* Satu-satunya tempat yang menentukan apakah aplikasi tampil. */
  async function handleSession(event, session) {
    if (event === "INITIAL_SESSION") initialResolved = true;

    if (!session || !session.user) {
      pendingUserId = null; // batalkan pemuatan profil yang sedang berjalan
      if (currentProfile) {
        const reason = userInitiatedLogout ? "logout" : "expired";
        userInitiatedLogout = false;
        leaveApp(reason);
      } else if (!loginInFlight) {
        setView("login");
      }
      return;
    }

    const uid = session.user.id;
    // Token diperbarui / event berulang untuk pengguna yang sama: tidak perlu boot ulang.
    if (currentProfile && currentUserId === uid) return;
    if (pendingUserId === uid) return;
    // Tab lain login dengan akun berbeda: bersihkan dulu state akun sebelumnya.
    if (currentProfile && currentUserId !== uid) leaveApp("switched");

    pendingUserId = uid;
    if (!loginInFlight) setView("loading");
    try {
      const profile = await fetchProfile(uid);
      if (pendingUserId !== uid) return; // sudah digantikan event lain
      pendingUserId = null;
      enterApp(profile);
    } catch (err) {
      if (pendingUserId !== uid) return; // dibatalkan oleh logout / event lain
      console.error("[ASYST] Profil gagal dimuat:", err);
      pendingUserId = null;
      if (err.code !== "network") await signOutLocal();
      leaveApp("", err.message || "Login gagal. Hubungi administrator dashboard.");
    }
  }

  /* ---------- Validasi sesi ke server ----------
   * supabase-js tidak selalu menghapus sesi lokal saat refresh token ditolak / sesi dicabut
   * (mis. logout global dari perangkat lain). Fungsi ini memastikan sesi masih sah:
   * - token kedaluwarsa & tidak dapat diperbarui → keluar
   * - server menolak token (401/403) → keluar
   * - jaringan terputus → tetap di aplikasi (tidak menghukum pengguna yang sedang offline). */
  let verifying = false;
  async function verifySession() {
    if (!supabaseClient || !currentProfile || verifying) return true;
    verifying = true;
    try {
      const { data, error } = await supabaseClient.auth.getSession();
      let session = data && data.session;
      if (error && isNetworkError(error)) return true;
      if (session && session.expires_at && session.expires_at * 1000 <= Date.now() + 5000) {
        const r = await supabaseClient.auth.refreshSession();
        if (r.error && isNetworkError(r.error)) return true;
        session = r.data && r.data.session;
      }
      if (!session) { await expire(); return false; }
      const u = await supabaseClient.auth.getUser();
      if (u.error) {
        if (isNetworkError(u.error)) return true;
        await expire(); return false;
      }
      if (u.data.user && u.data.user.id !== currentUserId) { await signOutLocal(); leaveApp("switched"); return false; }
      return true;
    } catch (err) {
      console.warn("[ASYST] Verifikasi sesi gagal:", err);
      return true;
    } finally {
      verifying = false;
    }
  }
  async function expire() {
    if (!currentProfile) return;
    const wasProfile = currentProfile;
    await signOutLocal();                 // memicu SIGNED_OUT → leaveApp("expired")
    if (currentProfile === wasProfile) leaveApp("expired");
  }

  /* ---------- Login ---------- */
  async function handleLogin(event) {
    event.preventDefault();
    if (loginInFlight) return;

    const username = $("login-username").value.trim().toLowerCase();
    const password = $("login-password").value;
    showError("");
    showNotice("");

    if (!username || !password) { showError("Isi username dan password."); return; }
    if (!USERNAME_EMAILS[username]) { showError("Username atau password salah."); return; }

    loginInFlight = true;
    setLoginBusy(true);
    try {
      const { error } = await supabaseClient.auth.signInWithPassword({ email: USERNAME_EMAILS[username], password });
      if (error) throw error;
      // Sukses: profil dimuat oleh handleSession (event SIGNED_IN) — satu jalur, tidak dobel.
    } catch (err) {
      console.error("[ASYST] Login gagal:", err);
      loginInFlight = false;
      setLoginBusy(false);
      showError(loginErrorMessage(err));
    }
  }

  function bindPasswordToggle() {
    const input = $("login-password"), btn = $("toggle-password"), eye = $("eye-icon");
    if (!input || !btn || !eye) return;
    btn.addEventListener("click", () => {
      const reveal = input.type === "password";
      input.type = reveal ? "text" : "password";
      btn.setAttribute("aria-label", reveal ? "Sembunyikan password" : "Lihat password");
      btn.setAttribute("aria-pressed", String(reveal));
      eye.innerHTML = reveal
        ? '<path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 002.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0112 5c6.4 0 10 7 10 7a15 15 0 01-4 4.8"/><path d="M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7c1.3 0 2.5-.3 3.5-.8"/>'
        : '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>';
    });
  }

  /* ---------- Inisialisasi (sekali) ---------- */
  let initialized = false;
  function initializeAuth() {
    if (initialized) return;
    initialized = true;

    setView("loading");
    bindPasswordToggle();
    $("login-form").addEventListener("submit", handleLogin);

    if (!supabaseClient) {
      setView("login");
      showNotice("");
      disableLoginForm("Layanan login tidak dapat dimuat. Muat ulang halaman; bila masih gagal, hubungi administrator dashboard.");
      return;
    }

    // Callback onAuthStateChange tidak boleh menunggu (await) panggilan Supabase lain secara langsung
    // (dapat mengunci klien). Pekerjaan dipindah ke antrean berikutnya dengan setTimeout.
    supabaseClient.auth.onAuthStateChange((event, session) => {
      setTimeout(() => { handleSession(event, session); }, 0);
    });

    // Cadangan untuk logout dari tab lain pada browser tanpa BroadcastChannel:
    // token sesi di localStorage dihapus → periksa ulang sesi.
    window.addEventListener("storage", e => {
      if (!e.key || !/^sb-.*-auth-token$/.test(e.key) || e.newValue) return;
      supabaseClient.auth.getSession().then(({ data }) => {
        if (!data.session && currentProfile) leaveApp("expired");
      });
    });

    // Validasi ulang sesi saat tab kembali aktif dan secara berkala.
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") verifySession(); });
    window.addEventListener("focus", () => verifySession());
    setInterval(() => { if (document.visibilityState === "visible") verifySession(); }, SESSION_VERIFY_INTERVAL_MS);

    // Pengaman: bila INITIAL_SESSION tak kunjung datang, jangan biarkan layar memuat tanpa akhir.
    setTimeout(() => {
      if (!initialResolved && !currentProfile && !loginInFlight) leaveApp("timeout");
    }, SESSION_CHECK_TIMEOUT_MS);
  }

  /* ---------- API publik (dibekukan) ---------- */
  const api = {
    get currentUser() { return currentProfile; },
    get role() { return currentProfile ? currentProfile.role : null; },
    roleLabel(role, short) { const r = ROLE_DEFS[role || (currentProfile && currentProfile.role)]; return r ? (short ? r.short : r.label) : "—"; },
    /* can('report:create') → boolean */
    can(perm) {
      if (!currentProfile) return false;
      const def = ROLE_DEFS[currentProfile.role];
      return !!def && def.perms.includes(perm);
    },
    /* assert('report:create') → melempar AccessError bila tidak berhak */
    assert(perm) {
      if (!currentProfile) throw new AccessError("Anda belum masuk. Silakan masuk kembali.", "unauthenticated");
      if (!api.can(perm)) throw new AccessError("Akun " + ROLE_DEFS[currentProfile.role].label + " tidak memiliki izin untuk tindakan ini.", "forbidden");
    },
    AccessError,
    /* Memeriksa ulang keabsahan sesi ke server; false bila sesi berakhir (aplikasi otomatis kembali ke login). */
    verifySession: () => verifySession(),
    async logout() {
      userInitiatedLogout = true;
      try {
        const { error } = await supabaseClient.auth.signOut();
        if (error) throw error;
      } catch (err) {
        // Server tidak terjangkau: tetap akhiri sesi di perangkat ini.
        console.warn("[ASYST] Logout global gagal, sesi lokal dibersihkan:", err);
        await signOutLocal();
      }
      // SIGNED_OUT juga akan memanggil leaveApp; panggilan ini memastikan UI tetap bersih bila event terlambat.
      if (currentProfile) { userInitiatedLogout = false; leaveApp("logout"); }
    }
  };
  Object.freeze(api);
  Object.defineProperty(window, "ASYST_AUTH", { value: api, writable: false, configurable: false, enumerable: true });

  document.addEventListener("DOMContentLoaded", initializeAuth);
})();

/* Konfigurasi klien Supabase.
 * Kunci publishable memang aman berada di frontend: hak akses sebenarnya ditentukan oleh
 * Row Level Security (RLS) di database, bukan oleh kerahasiaan kunci ini.
 * Bila pustaka supabase-js gagal dimuat (CDN diblokir / offline), aplikasi tidak boleh
 * berhenti diam-diam: error dicatat di window.ASYST_SUPABASE_ERROR dan ditampilkan oleh auth.js.
 */
const SUPABASE_URL = "https://xcrsbnwaxouetlsvtrto.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_SOi2b73PiDnXFgrpKleKIA_jRZgifpX";

// eslint-disable-next-line no-var
var supabaseClient = null;
window.ASYST_SUPABASE_ERROR = null;

try {
  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    throw new Error("Pustaka Supabase tidak termuat.");
  }
  supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: true,      // sesi dipulihkan saat halaman di-refresh
      autoRefreshToken: true,    // token diperbarui otomatis sebelum kedaluwarsa
      detectSessionInUrl: false, // aplikasi tidak memakai magic link / OAuth redirect
    },
  });
} catch (err) {
  window.ASYST_SUPABASE_ERROR = err;
  console.error("[ASYST] Supabase gagal dimuat:", err);
}

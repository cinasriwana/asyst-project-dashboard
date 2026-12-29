/* Konfigurasi dashboard internal ASYST.
 * ASYST_CUSTOMER_PMO_IDS disalin dari DEFAULT record PMO pada 1. Asyst Projects.xlsx
 * dengan filter Customer = ASYST (122 nomor PMO unik). Proyek lain tidak akan diimpor.
 */
window.ASYST_CONFIG = {
  "PM_DIRECTORY": [
    { "name": "Anna Novyanti", "aliases": ["Anna", "Anna Novyanti"] },
    { "name": "Donny Wiryawan", "aliases": ["Donny", "Donny Wiryawan"] },
    { "name": "Erwin", "aliases": ["Erwin"] },
    { "name": "Happy NY", "aliases": ["Happy NY", "Happy N Y", "Happy"] },
    { "name": "M Erlangga Dirgantara", "aliases": ["Erlangga", "M Erlangga", "M Erlangga Dirgantara", "Erlangga Dirgantara"] },
    { "name": "Reza Atthariq", "aliases": ["Reza", "Reza Atthariq"] },
    { "name": "Putri Ayu Ananda", "aliases": ["Putri", "Putri Ayu Ananda", "Nanda", "Ananda"] },
    { "name": "Rasendriya Abel", "aliases": ["Rasendriya", "Rasendriya Abel", "Rasendriya Abel Abhista Kristiawan", "Abel"] },
    { "name": "Rista Anggara", "aliases": ["Rista", "Rista Anggara", "Rista Anggara Ardana"] },
    { "name": "Robby", "aliases": ["Robby"] },
    { "name": "Anisa Nur Aeni", "aliases": ["Anisa", "Anisa Nur Aeni"] }
  ],
  "ASYST_CUSTOMER_PMO_IDS": ["62", "66", "68", "69", "80", "83", "89", "99", "101", "103", "106", "110", "111", "114", "116", "120", "122", "129", "138", "139", "165", "166", "167", "169", "174", "175", "182", "183", "184", "199", "202", "209", "217", "219", "221", "223", "244", "245", "250", "251", "254", "256", "257", "258", "304", "306", "330", "333", "337", "347", "354", "355", "357", "360", "364", "367", "368", "370", "383", "385", "390", "427", "432", "434", "441", "462", "481", "490", "491", "509", "510", "517", "521", "522", "532", "538", "544", "551", "553", "557", "560", "562", "565", "568", "569", "575", "583", "584", "585", "589", "590", "597", "601", "602", "605", "606", "607", "608", "609", "611", "618", "621", "623", "640", "644", "658", "679", "680", "681", "682", "683", "692", "728", "747", "763", "782", "791", "794", "813", "831", "833", "858"],
  "LOGO_URL": "assets/logo-white.png",
  "GROUP_BY_HEADING": {
    "single platform": "ASYST Internal",
    "amala": "ASYST Internal",
    "others": "ASYST Internal"
  }
};

/* Ubah teks PM dari laporan (mis. "Donny & Rista", "PM : Happy N Y") menjadi daftar nama resmi. */
window.asystCanonicalPMs = function (raw) {
  if (!raw) return [];
  const norm = s => String(s).toLowerCase().replace(/[^a-z]/g, '');
  const parts = String(raw).replace(/\(.*?\)/g, ' ').split(/&|\/|·|,|\band\b|\bdan\b/i)
    .map(t => t.replace(/^\s*PM\s*:?\s*/i, '').trim()).filter(Boolean);
  const out = [];
  parts.forEach(p => {
    const np = norm(p);
    const hit = window.ASYST_CONFIG.PM_DIRECTORY.find(d => d.aliases.some(a => norm(a) === np)) ||
      window.ASYST_CONFIG.PM_DIRECTORY.find(d => d.aliases.some(a => np.length >= 4 && (norm(a).startsWith(np) || np.startsWith(norm(a)))));
    const name = hit ? hit.name : p;
    if (!out.includes(name)) out.push(name);
  });
  return out;
};

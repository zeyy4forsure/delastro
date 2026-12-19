import { JsonKeyValueStore } from "../../core/storage.js";

export const ROLEINFO_EMOJI_NAME = "roleinfo_galaxy";

export const ROLEINFO_CUSTOM_IDS = {
  PUBLIC_SELECT: "roleinfo:select",
  ADMIN_EDIT_SELECT: "roleinfo:admin_edit",
  ADMIN_TOGGLE_SELECT: "roleinfo:admin_toggle",
  ADMIN_REMOVE_SELECT: "roleinfo:admin_remove",
  MODAL_UPSERT: "roleinfo:modal_upsert",
  FIELD_TITLE: "roleinfo_title",
  FIELD_SUMMARY: "roleinfo_summary",
  FIELD_CONTENT: "roleinfo_content",
  FIELD_BUTTON_LABEL: "roleinfo_btn_label",
  FIELD_BUTTON_URL: "roleinfo_btn_url",
} as const;

export interface RoleInfoCategory {
  id: string;
  title: string;
  summary: string;
  content: string;
  emojiName: string;
  fallbackEmoji: string;
  linkedChannelId?: string;
  buttonLabel?: string;
  buttonUrl?: string;
  enabled: boolean;
}

export interface RoleInfoGuildData {
  panelChannelId?: string;
  panelMessageId?: string;
  introText?: string;
  categories: RoleInfoCategory[];
  updatedAt: string;
  updatedBy: string;
}

export const ROLEINFO_ICON_CHOICES: ReadonlyArray<{
  readonly name: string;
  readonly emojiName: string;
  readonly fallback: string;
}> = [
  { name: "🪪 Role Info / Direktori", emojiName: "roleinfo_galaxy", fallback: "🪪" },
  { name: "🎭 Role Hub / Umum", emojiName: "roles_galaxy", fallback: "🎭" },
  { name: "👑 Staff / Management", emojiName: "staff_owner_galaxy", fallback: "👑" },
  { name: "🛡️ Admin / Moderasi", emojiName: "staff_admin_galaxy", fallback: "🛡️" },
  { name: "💎 Booster / VIP", emojiName: "booster_galaxy", fallback: "💎" },
  { name: "💜 Donator / Saweria", emojiName: "ticket_donasi_galaxy", fallback: "💜" },
  { name: "✅ Verified / Spesial", emojiName: "mod_clear_galaxy", fallback: "✅" },
  { name: "🌸 Verif Girls", emojiName: "ticket_verif_girls_galaxy", fallback: "🌸" },
  { name: "⚡ Level / Aktivitas", emojiName: "role_active_galaxy", fallback: "⚡" },
  { name: "🎮 Game / Fun", emojiName: "role_game_galaxy", fallback: "🎮" },
  { name: "🌍 Region / Domisili", emojiName: "role_region_galaxy", fallback: "🌍" },
  { name: "🔔 Notifikasi Ping", emojiName: "role_ping_galaxy", fallback: "🔔" },
  { name: "📅 Birthday / Event", emojiName: "info_calendar_galaxy", fallback: "📅" },
  { name: "🧭 Panduan / Info", emojiName: "guide_galaxy", fallback: "🧭" },
];

export function createDefaultRoleInfoCategories(): RoleInfoCategory[] {
  return [
    {
      id: "staff_management",
      title: "Struktur & Tugas Staf DELASTRO'S",
      summary: "Kenali jajaran staf: Owner, Co-Owner, Admin, Dev, Mod, Community, & Creative",
      emojiName: "recruit_galaxy",
      fallbackEmoji: "👑",
      enabled: true,
      content: [
        "> Kenali jajaran staf yang menjaga keamanan, kenyamanan, dan perkembangan komunitas **DELASTRO'S**.",
        "",
        "### <a:staff_owner_galaxy:1582616452677247097> <@&1582055347131121877>",
        "✦ Pemegang akun pemilik sah di **DELASTRO'S** *(mahkota emas)*, pengambil keputusan tertinggi, serta pengelola dana & aset server.",
        "",
        "### <a:staff_coowner_galaxy:1582616445299462214> <@&1582084275468247070>",
        "`01` **Menggantikan Owner** — Memimpin dan mengambil keputusan saat Owner sedang offline atau berhalangan.",
        "`02` **Partner Keputusan** — Membantu Owner merancang aturan besar, arah server, dan pemilihan staf inti.",
        "`03` **Mengawasi Staf** — Memastikan Administrator, Moderator, dan divisi lain bekerja sesuai visi server.",
        "`04` **Menangani Konflik Besar** — Menyelesaikan masalah internal staf atau pelanggaran berat di luar wewenang Admin.",
        "",
        "### <a:staff_admin_galaxy:1582616439356006410> <@&1582068578025480192>",
        "`01` **Mengatur Sistem Server** — Membuat, mengedit, dan menghapus channel, role, serta izin akses (*permissions*).",
        "`02` **Mengelola Bot** — Memasang dan mengatur konfigurasi bot server bersama tim Developer.",
        "`03` **Memimpin Tim Operasional** — Mengawasi, mengevaluasi, dan membimbing kinerja Moderator serta Helper.",
        "`04` **Menangani Pelanggaran Berat** — Mengambil tindakan tegas (*ban* permanen) untuk kasus yang tidak dapat ditangani Moderator.",
        "",
        "### <a:staff_dev_galaxy:1582618403254960172> <@&1582085658565148692>",
        "`01` **Mengatur & Membuat Bot** — Memasang bot publik, mengatur *slash commands*, atau membangun custom bot server.",
        "`02` **Membangun Sistem Otomatis** — Mengatur *webhook*, sistem tiket, *auto-role*, log aktivitas, dan integrasi eksternal.",
        "`03` **Memperbaiki Bug & Error** — Menangani bot offline, command gagal jalan, atau konflik izin (*permissions*) sistem.",
        "`04` **Menjaga Kestabilan Teknis** — Memastikan seluruh fitur otomatis berjalan lancar dan aman bagi server.",
        "",
        "### <a:mod_shield_galaxy:1582611215538982932> <@&1582086506099507212>",
        "`01` **Memantau Obrolan** — Mengawasi *text* dan *voice channel* agar diskusi tetap aman & sesuai aturan.",
        "`02` **Menindak Pelanggar** — Memberi *warn*, *timeout/mute*, *kick*, hingga *ban* sesuai tingkat pelanggaran.",
        "`03` **Menangani Laporan & Tiket** — Merespons laporan member, *spam*, *raid*, atau konflik secara adil dan objektif.",
        "`04` **Mencatat Tindakan** — Mengisi *mod log* dan alasan hukuman agar setiap keputusan tetap transparan.",
        "",
        "### <a:staff_community_galaxy:1582616441801408652> <@&1582087611768381581>",
        "`01` **Promosi & Invite** — Menyebarkan *invite link* server melalui media sosial, grup, atau komunitas lain.",
        "`02` **Menyambut Member Baru** — Menyapa member baru dan mengarahkan mereka agar cepat betah.",
        "`03` **Meramaikan Suasana** — Memancing obrolan awal agar *chat* selalu hidup dan hangat.",
        "`04` **Membuat Pengumuman** — Menulis dan merapikan info resmi server (jadwal acara, pembaruan, & info penting).",
        "",
        "### <a:staff_creative_galaxy:1582616449652883536> <@&1582088702782480397>",
        "`01` **Konsep & Ide Konten** — Merancang ide konten menarik untuk menjaga interaksi di dalam maupun luar server.",
        "`02` **Produksi & Editing** — Mengeksekusi pembuatan konten, termasuk proses *editing* foto maupun video.",
        "`03` **Desain Poster** — Mendesain poster acara (*mabar*, *nobar*, turnamen, *giveaway*) serta poster hari-hari besar.",
        "",
        "-# <:general_welcome_1:1582303849790701638> Hormati seluruh jajaran staf DELASTRO'S • Hubungi tiket resmi jika membutuhkan bantuan.",
      ].join("\n"),
    },
    {
      id: "booster_donator",
      title: "Booster & Donator Roles",
      summary: "Role eksklusif untuk Server Booster & pendukung donasi Saweria",
      emojiName: "booster_galaxy",
      fallbackEmoji: "💎",
      enabled: true,
      content: [
        "Apresiasi khusus bagi member yang mendukung perkembangan server **DELASTRO'S**:",
        "",
        "💎 **Server Booster**",
        "✦ Didapatkan otomatis saat kamu melakukan *Boost* ke server ini.",
        "✦ **Benefit:** Akses **Booster Role Panel** untuk membuat *Custom Role* (bisa 2 warna gradasi!), pasang *Role Icon*, dan *Share* custom role ke teman.",
        "",
        "💜 **Donator Tier Roles (Saweria)**",
        "✦ Didapatkan otomatis ketika kamu berdonasi lewat link Saweria resmi server dengan mencantumkan username Discord-mu.",
        "✦ **Benefit:** Role tier eksklusif sesuai akumulasi donasi, tampil di **Donation Leaderboard**, dan kartu pengumuman spesial.",
        "",
        "-# Gunakan `/roleinfo edit` untuk menambahkan mention `<@&RoleID>` spesifik servermu di sini.",
      ].join("\n"),
    },
    {
      id: "verified_special",
      title: "Verified & Special Roles",
      summary: "Role Verified (Server Tag), Verif Girls, Birthday, & Event Winner",
      emojiName: "mod_clear_galaxy",
      fallbackEmoji: "✅",
      enabled: true,
      content: [
        "Role spesial yang menunjukkan status verifikasi atau pencapaian unik di server:",
        "",
        "✅ **Verified (Server Tag)**",
        "✦ Pasang **Server Tag** resmi **DELASTRO'S** di profil Discord-mu untuk langsung mendapatkan role ini secara otomatis.",
        "",
        "🌸 **Verif Girls**",
        "✦ Role verifikasi khusus member perempuan. Bisa diklaim dengan membuka tiket kategori **Verif Girls** bersama staf.",
        "",
        "🎂 **Birthday & Event Winner**",
        "✦ Role spesial sementara/permanen yang diberikan saat hari ulang tahunmu atau ketika memenangkan event & giveaway resmi server.",
      ].join("\n"),
    },
    {
      id: "level_activity",
      title: "Level & Activity Roles",
      summary: "Role pencapaian berdasarkan keaktifan ngobrol & voice di server",
      emojiName: "role_active_galaxy",
      fallbackEmoji: "⚡",
      enabled: true,
      content: [
        "Semakin aktif kamu berinteraksi di chat maupun voice channel, semakin tinggi tingkatan role yang bisa kamu buka!",
        "",
        "`01` **Tingkatan Chat & Voice Activity**",
        "✦ Role diberikan otomatis saat kamu mencapai milestone level atau keaktifan tertentu.",
        "✦ Setiap tingkatan memberi warna/tanda pengenal khusus di daftar member.",
        "",
        "`02` **Tips Naik Level Cepat & Aman**",
        "✦ Ngobrol santai di general chat, ikut mabar di voice, dan ramaikan event komunitas.",
        "✦ *Hindari spam/flood chat karena tetap melanggar aturan server.*",
        "",
        "-# Staf dapat mengedit daftar tier level & mention role aslinya lewat `/roleinfo edit`.",
      ].join("\n"),
    },
    {
      id: "self_roles",
      title: "Self-Roles (Role Hub)",
      summary: "Role profil bebas ambil: Region, Umur, Jam Aktif, Game, & Ping",
      emojiName: "roles_galaxy",
      fallbackEmoji: "🎭",
      enabled: true,
      content: [
        "Role identitas yang bisa kamu ambil, ganti, atau lepas kapan saja secara mandiri di **Delastro Role Hub**:",
        "",
        "🌍 **Region / Domisili** — Tunjukkan asal wilayahmu untuk cari teman satu daerah.",
        "🪪 **Kelompok Umur** — Pilih `Minor (-18)` atau `Adult (18+)`.",
        "🕒 **Jam Aktif** — Pilih `Daytime`, `Midnight`, atau `Anytime 24/7`.",
        "🎮 **Minat Game** — Pilih satu atau lebih game favoritmu untuk cari party mabar.",
        "🔔 **Notifikasi Ping** — Pilih jenis info (event, giveaway, update) yang ingin kamu terima.",
      ].join("\n"),
    },
    {
      id: "fun_community",
      title: "Fun & Community Roles",
      summary: "Role fun, gelar unik, hobi, & badge seru lainnya di komunitas",
      emojiName: "role_game_galaxy",
      fallbackEmoji: "🎮",
      enabled: true,
      content: [
        "Kumpulan role hiburan (*fun roles*) dan badge unik untuk memeriahkan profilmu di **DELASTRO'S**!",
        "",
        "✨ **Role Fun & Gelar Unik**",
        "✦ Role bercandaan, julukan komunitas, atau role koleksi yang bisa didapat dari mini-event, interaksi khusus, atau challenge server.",
        "",
        "🎉 **Segera Hadir / Dapat Diperbarui**",
        "✦ Daftar role fun akan terus bertambah seiring perkembangan server.",
        "✦ Staf dapat menambahkan detail role fun baru kapan saja lewat `/roleinfo edit` atau membuat kategori baru dengan `/roleinfo add`!",
      ].join("\n"),
    },
  ];
}

export const roleInfoStore = new JsonKeyValueStore<RoleInfoGuildData>(
  "roleinfo",
);

export function getOrCreateRoleInfoGuildData(
  guildId: string,
): RoleInfoGuildData {
  const existing = roleInfoStore.get(guildId);
  if (existing) return existing;

  return {
    categories: createDefaultRoleInfoCategories(),
    updatedAt: new Date().toISOString(),
    updatedBy: "system",
  };
}

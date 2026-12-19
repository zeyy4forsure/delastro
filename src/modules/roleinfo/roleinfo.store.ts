import { JsonKeyValueStore } from "../../core/storage.js";

export const ROLEINFO_EMOJI_NAME = "roles_galaxy";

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
      title: "Staff & Management Roles",
      summary: "Struktur pengurus inti, admin, moderator, kreatif, & developer",
      emojiName: "staff_owner_galaxy",
      fallbackEmoji: "👑",
      enabled: true,
      content: [
        "Tim pengurus yang menjaga keamanan, kenyamanan, dan perkembangan komunitas **DELASTRO'S**:",
        "",
        "`01` **Founder / Owner / Co-Owner**",
        "✦ Pemimpin utama server yang mengatur arah komunitas, kebijakan besar, dan keputusan final.",
        "",
        "`02` **Admin & Moderator**",
        "✦ Bertugas menjaga ketertiban chat & voice, menangani laporan tiket, serta menegakkan aturan server.",
        "",
        "`03` **Community, Creative & Developer**",
        "✦ Mengelola event, desain visual, konten komunitas, serta pengembangan fitur & bot server.",
        "",
        "-# Ingin bergabung menjadi bagian dari tim staf? Pantau pengumuman **Open Recruitment** di server!",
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

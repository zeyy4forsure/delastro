import { JsonKeyValueStore } from "../../core/storage.js";

export const GUIDE_EMOJI_NAME = "guide_galaxy";

export const GUIDE_CUSTOM_IDS = {
  PUBLIC_SELECT: "guide:select",
  ADMIN_EDIT_SELECT: "guide:admin_edit",
  ADMIN_TOGGLE_SELECT: "guide:admin_toggle",
  ADMIN_REMOVE_SELECT: "guide:admin_remove",
  MODAL_UPSERT: "guide:modal_upsert",
  FIELD_TITLE: "topic_title",
  FIELD_SUMMARY: "topic_summary",
  FIELD_CONTENT: "topic_content",
  FIELD_BUTTON_LABEL: "topic_btn_label",
  FIELD_BUTTON_URL: "topic_btn_url",
} as const;

export interface GuideTopic {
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

export interface GuideGuildData {
  panelChannelId?: string;
  panelMessageId?: string;
  introText?: string;
  topics: GuideTopic[];
  updatedAt: string;
  updatedBy: string;
}

export const GUIDE_ICON_CHOICES: ReadonlyArray<{
  readonly name: string;
  readonly emojiName: string;
  readonly fallback: string;
}> = [
  { name: "🧭 Kompas Panduan (Guide)", emojiName: "guide_galaxy", fallback: "🧭" },
  { name: "✅ Verified / Centang", emojiName: "mod_clear_galaxy", fallback: "✅" },
  { name: "🎭 Self-Role (Topeng)", emojiName: "roles_galaxy", fallback: "🎭" },
  { name: "🚨 Laporan / Report", emojiName: "ticket_report_galaxy", fallback: "🚨" },
  { name: "🛠️ Bantuan / Support", emojiName: "ticket_support_galaxy", fallback: "🛠️" },
  { name: "💜 Donasi / Saweria", emojiName: "ticket_donasi_galaxy", fallback: "💜" },
  { name: "💎 Server Booster", emojiName: "booster_galaxy", fallback: "💎" },
  { name: "🎙️ Voice / Aktivitas", emojiName: "role_active_galaxy", fallback: "🎙️" },
  { name: "👥 Room / Komunitas", emojiName: "info_members_galaxy", fallback: "👥" },
  { name: "🎮 Music & Gaming", emojiName: "role_game_galaxy", fallback: "🎮" },
  { name: "📅 Birthday / Kalender", emojiName: "info_calendar_galaxy", fallback: "📅" },
  { name: "🕒 Command & AFK", emojiName: "info_clock_galaxy", fallback: "🕒" },
  { name: "📜 Aturan / Rules", emojiName: "rules_galaxy", fallback: "📜" },
];

export function createDefaultGuideTopics(): GuideTopic[] {
  return [
    {
      id: "getting_started",
      title: "How to Get Started in Delastro",
      summary: "Langkah awal wajib buat member baru biar langsung betah!",
      emojiName: "guide_galaxy",
      fallbackEmoji: "🧭",
      enabled: true,
      content: [
        "Selamat datang di orbit **DELASTRO'S**! ✨ Biar langsung nyaman nongkrong, mabar, dan kenal teman baru, ikuti 5 langkah awal ini:",
        "",
        "`01` **Baca Aturan Resmi Server**",
        "✦ Pahami pedoman komunitas di channel **Rules** supaya suasana obrolan tetap aman, seru, dan bebas drama.",
        "",
        "`02` **Lengkapi Profil di Role Hub**",
        "✦ Buka channel **Role Hub** lalu pilih **Region**, **Kelompok Umur**, **Jam Aktif**, **Game Favorit**, dan **Notifikasi Ping** sesuai preferensimu.",
        "",
        "`03` **Pasang Server Tag & Jadi Verified**",
        "✦ Pasang **Server Tag** resmi **DELASTRO'S** di profil Discord-mu untuk langsung mendapatkan role **Verified** secara otomatis!",
        "",
        "`04` **Mulai Ngobrol & Gabung Voice**",
        "✦ Sapa member lain di **General Chat**, ikut event/giveaway, atau masuk ke **Voice Channel / Temp Voice** buat mabar & nongkrong santai.",
        "",
        "`05` **Jelajahi Pusat Panduan & Layanan Tiket**",
        "✦ Gunakan menu dropdown **Server Guide** ini kapan saja untuk cek panduan lengkap lainnya, atau buka **Ticket** jika butuh bantuan staf!",
      ].join("\n"),
    },
    {
      id: "verified",
      title: "How to Get Verified (Server Tag)",
      summary: "Cara pasang Server Tag & klaim role Verified otomatis",
      emojiName: "mod_clear_galaxy",
      fallbackEmoji: "✅",
      enabled: true,
      content: [
        "Dapatkan role **Verified** secara otomatis dengan memasang **Server Tag** resmi kami di profil Discord-mu!",
        "",
        "**💻 Langkah di Desktop / Web:**",
        "`01` Klik nama server di pojok kiri atas layar Discord.",
        "`02` Pilih menu **Server Tag** *(atau User Settings → Profiles → Server Tag)*.",
        "`03` Pilih tag resmi server ini lalu klik **Save / Apply**.",
        "",
        "**📱 Langkah di HP (Android / iOS):**",
        "`01` Tap nama server di bagian paling atas.",
        "`02` Pilih **Server Tag** *(atau Edit Server Profile → Server Tag)*.",
        "`03` Aktifkan tag resmi kami dan simpan.",
        "",
        "✦ Setelah terpasang, bot akan **otomatis mendeteksi & memberikan role Verified** dalam beberapa detik (atau kamu bisa klik tombol **Cek & Klaim Verified** di channel verifikasi).",
      ].join("\n"),
    },
    {
      id: "roles",
      title: "Cara Ambil Self-Role (Role Hub)",
      summary: "Sesuaikan profil: Region, Umur, Jam Aktif, Game, & Ping",
      emojiName: "roles_galaxy",
      fallbackEmoji: "🎭",
      enabled: true,
      content: [
        "Lengkapi identitas profilmu dan temukan teman mabar lewat **Delastro Role Hub**!",
        "",
        "**Cara Mengambil & Mengganti Role:**",
        "`01` Buka channel **Role Hub** di daftar channel informasi.",
        "`02` Pilih kategori dropdown yang ingin kamu atur:",
        "✦ **Region / Domisili** — Pilih wilayah tempat tinggalmu *(otomatis ganti jika pilih wilayah baru)*.",
        "✦ **Age / Kelompok Umur** — Pilih `Minor (-18)` atau `Adult (18+)`.",
        "✦ **Jam Aktif** — Pilih `Daytime`, `Midnight`, atau `Anytime 24/7`.",
        "✦ **Minat Game** — Bisa pilih lebih dari satu game favoritmu!",
        "✦ **Notifikasi Ping** — Pilih info event/giveaway yang ingin kamu terima.",
        "",
        "-# Untuk melepas role di menu multi-select (Game/Ping), cukup hilangkan centang pada pilihan tersebut.",
      ].join("\n"),
    },
    {
      id: "report_ticket",
      title: "Cara Lapor Masalah & Buka Tiket",
      summary: "Lapor pelanggaran, kendala teknis, partnership, & Verif Girls",
      emojiName: "ticket_report_galaxy",
      fallbackEmoji: "🚨",
      enabled: true,
      content: [
        "Mengalami kendala atau melihat member yang melanggar aturan? Gunakan **Layanan Tiket Privat** agar langsung ditangani oleh staf secara aman!",
        "",
        "**Langkah Membuka Tiket:**",
        "`01` Buka channel **Ticket / Pusat Bantuan**.",
        "`02` Pilih kategori yang sesuai di menu dropdown:",
        "✦ **Support** — Kendala teknis bot, role, atau fitur server.",
        "✦ **Report** — Laporan pelanggaran aturan, spam, scam, atau gangguan di chat/voice.",
        "✦ **Donasi** — Konfirmasi atau bantuan seputar benefit donatur.",
        "✦ **Partnership** — Pengajuan kerja sama / kolaborasi komunitas.",
        "✦ **Verif Girls** — Verifikasi khusus member perempuan bersama staf.",
        "✦ **Ask** — Pertanyaan umum seputar komunitas.",
        "`03` Bot akan otomatis membuatkan **private channel khusus** untukmu dan tim staf!",
        "",
        "**Tips Melapor Pelanggaran:**",
        "✦ Sertakan bukti **screenshot**, **username / User ID**, waktu kejadian, atau link pesan agar staf bisa langsung menindak tegas.",
      ].join("\n"),
    },
    {
      id: "donate",
      title: "Cara Donasi & Benefit (Saweria)",
      summary: "Panduan dukung server via Saweria & klaim role tier donatur",
      emojiName: "ticket_donasi_galaxy",
      fallbackEmoji: "💜",
      enabled: true,
      content: [
        "Terima kasih sudah ingin mendukung perkembangan server, event, & giveaway komunitas!",
        "",
        "**Langkah Donasi via Saweria (Otomatis Terdeteksi Bot):**",
        "`01` Klik tombol **Donasi via Saweria** di bawah kartu ini *(mendukung QRIS, GoPay, OVO, DANA, LinkAja, & ShopeePay)*.",
        "`02` Masukkan nominal dukunganmu.",
        "`03` **PENTING:** Pada kolom **Nama / Dari**, tuliskan **username Discord asli kamu** (contoh: `@username`) agar sistem bot otomatis mengenali akunmu!",
        "`04` Tuliskan pesan dukungan yang ingin ditampilkan di pengumuman.",
        "`05` Selesaikan pembayaran — bot akan otomatis menampilkan **Banner Profil & Kartu Starlight Donation**, memberikan **Role Tier Donatur**, dan mencatatmu ke **Leaderboard**!",
        "",
        "-# Lupa menulis username Discord saat transfer? Tenang, cukup buka tiket kategori Donasi dan lampirkan bukti pembayaranmu.",
      ].join("\n"),
    },
    {
      id: "booster",
      title: "Benefit & Custom Role Booster",
      summary: "Klaim custom role 2 warna gradasi, icon, & share ke teman",
      emojiName: "booster_galaxy",
      fallbackEmoji: "💎",
      enabled: true,
      content: [
        "Setiap **Server Booster aktif** mendapatkan fasilitas spesial melalui **Booster Role Panel**!",
        "",
        "**Cara Mengatur Custom Role Pribadi:**",
        "`01` Buka channel **Booster Panel**.",
        "`02` Klik **Buat / Edit Role** → isi nama role bebas, kode hex warna utama (contoh `#f472b6`), dan warna ke-2 jika ingin efek **gradasi 2 warna**!",
        "`03` Klik **Atur Icon** → masukkan link gambar (PNG/JPG/WebP) untuk memasang lambang khusus di samping namamu *(aktif saat server Boost Level 2+)*.",
        "`04` Klik **Share ke Teman** → bagikan custom role kebanggaanmu ke teman-teman pilihanmu lewat dropdown!",
        "`05` Klik **Cek Status** kapan saja untuk melihat detail warna, icon, & daftar penerima role-mu.",
      ].join("\n"),
    },
    {
      id: "voice",
      title: "Panduan & Etika Voice Channel",
      summary: "Cara nyaman ngobrol, mabar, screen share, & soundboard",
      emojiName: "role_active_galaxy",
      fallbackEmoji: "🎙️",
      enabled: true,
      content: [
        "Agar suasana nongkrong dan mabar di Voice Channel selalu seru & nyaman untuk semua:",
        "",
        "`01` **Kualitas Audio** — Gunakan *Noise Suppression (Krisp)* atau *Push-to-Talk* jika lingkungan sekitar sedang bising.",
        "`02` **Screen Share & Kamera** — Bebas digunakan untuk mabar, nobar, atau belajar bareng selama konten tetap **100% SFW** dan sesuai aturan server.",
        "`03` **Soundboard & Efek Suara** — Gunakan secukupnya untuk seru-seruan tanpa mengganggu obrolan yang sedang berlangsung.",
        "`04` **Privasi Percakapan** — Dilarang merekam (*record*) atau melakukan *live stream* isi percakapan voice tanpa persetujuan semua orang di dalam room.",
        "`05` **Ada Pengganggu di Voice?** — Segera buka tiket **Report** atau tag staf yang sedang online!",
      ].join("\n"),
    },
    {
      id: "tempvoice",
      title: "Cara Bikin Room Temp Voice",
      summary: "Buat voice room pribadi otomatis + atur nama, limit, & lock",
      emojiName: "info_members_galaxy",
      fallbackEmoji: "👥",
      enabled: true,
      content: [
        "Ingin punya voice room sendiri buat mabar tertutup atau ngobrol santai bareng sirkelmu? Gunakan fitur **Join-to-Create (Temp Voice)**!",
        "",
        "**Cara Membuat & Mengatur Room Pribadi:**",
        "`01` Masuk ke voice channel pembuat room *(misal `➕ Buat Room` / `Join to Create`)*.",
        "`02` Bot akan otomatis membuatkan **Voice Channel pribadi** dan memindahkanmu ke dalamnya sebagai **Room Owner**!",
        "`03` Gunakan **Panel Kontrol Room** (di chat dalam voice channel tersebut) untuk:",
        "✦ **Rename** — Ubah nama room sesuka hati.",
        "✦ **Limit** — Batasi jumlah maksimal orang di dalam room (misal 5 orang buat mabar).",
        "✦ **Lock / Unlock** — Kunci room agar hanya teman yang kamu izinkan yang bisa masuk.",
        "✦ **Kick / Permit** — Keluarkan pengganggu atau beri akses khusus ke temanmu.",
        "`04` Saat semua orang keluar dari room, voice channel tersebut akan **otomatis terhapus bersih**!",
      ].join("\n"),
    },
    {
      id: "music",
      title: "Cara Pakai Bot Music",
      summary: "Panduan memutar lagu, antrean (queue), & kontrol musik di voice",
      emojiName: "role_game_galaxy",
      fallbackEmoji: "🎮",
      enabled: true,
      content: [
        "Temani sesi nongkrong atau belajar di voice channel dengan fitur **Bot Music**!",
        "",
        "**Langkah Memutar Musik:**",
        "`01` Masuk terlebih dahulu ke salah satu **Voice Channel** musik / temp voice.",
        "`02` Gunakan channel teks khusus perintah musik *(atau chat di dalam voice channel)*.",
        "`03` Ketik perintah putar lagu pada bot musik yang tersedia (contoh: `/play <judul lagu / link Spotify / YouTube>`).",
        "`04` Kontrol umum yang bisa digunakan:",
        "✦ **Queue** — Melihat daftar antrean lagu berikutnya.",
        "✦ **Skip / Stop** — Melewati lagu atau menghentikan pemutaran *(hormati pendengar lain sebelum melakukan skip ya!)*.",
        "✦ **Volume / Loop** — Mengatur pengulangan lagu favoritmu.",
        "",
        "-# Gunakan bot musik lain jika bot utama sedang penuh di voice channel berbeda.",
      ].join("\n"),
    },
    {
      id: "birthday",
      title: "Cara Pasang Tanggal Ulang Tahun",
      summary: "Daftarkan tanggal lahirmu agar dirayakan otomatis di server",
      emojiName: "info_calendar_galaxy",
      fallbackEmoji: "📅",
      enabled: true,
      content: [
        "Jangan lewatkan momen spesialmu! Daftarkan tanggal ulang tahunmu supaya seluruh komunitas bisa ikut merayakannya 🎉",
        "",
        "**Cara Mengatur Birthday:**",
        "`01` Pergi ke channel perintah bot (`#bot-commands`).",
        "`02` Jalankan perintah set ulang tahun (contoh: `/birthday set` lalu masukkan **tanggal** & **bulan** lahirmu).",
        "`03` Saat hari ulang tahunmu tiba, bot akan otomatis mengumumkan ucapan selamat ulang tahun dan memberikan **Birthday Role spesial** selama 24 jam!",
        "",
        "-# Tenang, kamu cukup mengisi tanggal & bulan saja (tahun lahir opsional demi menjaga privasimu).",
      ].join("\n"),
    },
    {
      id: "member_features",
      title: "Fitur Member & Perintah Berguna",
      summary: "Cara pakai ?afk, Open Recruitment staf, & tips komunitas",
      emojiName: "info_clock_galaxy",
      fallbackEmoji: "🕒",
      enabled: true,
      content: [
        "Beberapa fitur praktis sehari-hari yang bisa langsung kamu gunakan di server:",
        "",
        "🌙 **Status AFK (`?afk`)**",
        "✦ Ketik `?afk [alasan]` di chat (contoh: `?afk lagi makan siang`).",
        "✦ Bot otomatis menambahkan label `[AFK]` di namamu dan memberi tahu siapa pun yang me-mention kamu selama kamu pergi.",
        "✦ Begitu kamu mengirim chat lagi, status AFK otomatis dicabut!",
        "",
        "🚀 **Open Recruitment Staf**",
        "✦ Tertarik bergabung jadi pengurus server? Cek panel **Open Recruitment** saat pendaftaran dibuka, pilih divisi di dropdown, lalu isi form pendaftaran langsung di Discord!",
      ].join("\n"),
    },
  ];
}

export const guideStore = new JsonKeyValueStore<GuideGuildData>("guide");

export function getOrCreateGuideGuildData(guildId: string): GuideGuildData {
  const existing = guideStore.get(guildId);
  if (existing) return existing;

  return {
    topics: createDefaultGuideTopics(),
    updatedAt: new Date().toISOString(),
    updatedBy: "system",
  };
}

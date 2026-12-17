export type TicketCategoryId =
  | "support"
  | "report"
  | "donasi"
  | "partnership"
  | "ask"
  | "verif_girls";

export interface TicketCategoryMeta {
  readonly id: TicketCategoryId;
  readonly label: string;
  readonly bannerTitle: string;
  readonly channelPrefix: string;
  readonly panelDescription: string;
  readonly selectDescription: string;
  readonly welcomeHint: string;
  readonly emojiName: string;
  readonly fallbackEmoji: string;
  readonly accentColor: number;
  readonly bannerGradient: readonly [string, string, string];
  readonly bannerGlowRgba: string;
  readonly badgeDotColor: string;
}

export const TICKET_CATEGORIES: ReadonlyArray<TicketCategoryMeta> = [
  {
    id: "support",
    label: "Support",
    bannerTitle: "SUPPORT",
    channelPrefix: "support",
    panelDescription:
      "Bantuan kendala teknis, akses channel, role, atau fitur bot server",
    selectDescription: "Kendala teknis, akses channel, role, atau fitur bot",
    welcomeHint:
      "Jelaskan kendala yang kamu alami beserta screenshot jika ada agar staf bisa segera membantu.",
    emojiName: "ticket_support_galaxy",
    fallbackEmoji: "🛠️",
    accentColor: 0x60a5fa,
    bannerGradient: ["#f8fbff", "#7dd3fc", "#818cf8"],
    bannerGlowRgba: "rgba(56, 189, 248, 0.24)",
    badgeDotColor: "#38bdf8",
  },
  {
    id: "report",
    label: "Report",
    bannerTitle: "REPORT",
    channelPrefix: "report",
    panelDescription:
      "Laporkan pelanggaran aturan, perilaku tidak nyaman, atau aktivitas mencurigakan secara rahasia",
    selectDescription: "Laporan pelanggaran aturan, spam, atau perilaku toxic",
    welcomeHint:
      "Sertakan nama/ID pelaku, kronologi singkat, dan bukti tangkapan layar. Identitas pelapor dijaga kerahasiaannya.",
    emojiName: "ticket_report_galaxy",
    fallbackEmoji: "🚨",
    accentColor: 0xf43f5e,
    bannerGradient: ["#fff1f2", "#fda4af", "#fb7185"],
    bannerGlowRgba: "rgba(244, 63, 94, 0.26)",
    badgeDotColor: "#fb7185",
  },
  {
    id: "donasi",
    label: "Donasi",
    bannerTitle: "DONASI",
    channelPrefix: "donasi",
    panelDescription:
      "Informasi dukungan server & verifikasi klaim benefit donatur",
    selectDescription: "Dukungan server & verifikasi klaim role/benefit donatur",
    welcomeHint:
      "Kirimkan bukti transaksi atau tanyakan detail benefit donatur yang ingin kamu klaim di sini.",
    emojiName: "ticket_donasi_galaxy",
    fallbackEmoji: "💎",
    accentColor: 0xfbbf24,
    bannerGradient: ["#fffbeb", "#fde68a", "#c4b5fd"],
    bannerGlowRgba: "rgba(251, 191, 36, 0.22)",
    badgeDotColor: "#fbbf24",
  },
  {
    id: "partnership",
    label: "Partnership",
    bannerTitle: "PARTNERSHIP",
    channelPrefix: "partner",
    panelDescription:
      "Pengajuan kerja sama, kolaborasi event, atau afiliasi antar komunitas",
    selectDescription: "Kerja sama server, kolaborasi event, atau afiliasi",
    welcomeHint:
      "Kirimkan link server, deskripsi singkat komunitasmu, serta bentuk kolaborasi yang diajukan.",
    emojiName: "ticket_partner_galaxy",
    fallbackEmoji: "🤝",
    accentColor: 0xa855f7,
    bannerGradient: ["#faf5ff", "#c084fc", "#60a5fa"],
    bannerGlowRgba: "rgba(168, 85, 247, 0.26)",
    badgeDotColor: "#c084fc",
  },
  {
    id: "ask",
    label: "Ask",
    bannerTitle: "ASK",
    channelPrefix: "ask",
    panelDescription:
      "Pertanyaan umum, saran, atau informasi seputar aktivitas di Delastro",
    selectDescription: "Pertanyaan umum, saran, atau info komunitas Delastro",
    welcomeHint:
      "Tulis pertanyaan atau saranmu langsung di sini, staf akan segera merespons.",
    emojiName: "ticket_ask_galaxy",
    fallbackEmoji: "❓",
    accentColor: 0x8fa3ff,
    bannerGradient: ["#f8fbff", "#c7d2fe", "#93c5fd"],
    bannerGlowRgba: "rgba(129, 140, 248, 0.24)",
    badgeDotColor: "#a5b4fc",
  },
  {
    id: "verif_girls",
    label: "Verif Girls",
    bannerTitle: "VERIF GIRLS",
    channelPrefix: "verif-girls",
    panelDescription:
      "Verifikasi khusus member perempuan untuk akses role & ruang eksklusif secara privat",
    selectDescription: "Verifikasi privat khusus member perempuan",
    welcomeHint:
      "Halo! Tiket ini bersifat privat dan ditangani oleh staf verifikator. Silakan ikuti arahan staf untuk menyelesaikan proses verifikasi.",
    emojiName: "ticket_verif_girls_galaxy",
    fallbackEmoji: "🎀",
    accentColor: 0xf472b6,
    bannerGradient: ["#fff1f7", "#f9a8d4", "#c084fc"],
    bannerGlowRgba: "rgba(244, 114, 182, 0.28)",
    badgeDotColor: "#f472b6",
  },
];

const CATEGORY_MAP = new Map<TicketCategoryId, TicketCategoryMeta>(
  TICKET_CATEGORIES.map((c) => [c.id, c]),
);

export function getTicketCategory(
  id: string,
): TicketCategoryMeta | undefined {
  return CATEGORY_MAP.get(id as TicketCategoryId);
}

export const TICKET_CUSTOM_IDS = {
  PANEL_SELECT: "ticket_open_select",
  CLAIM_BUTTON: "ticket_claim",
  CLOSE_BUTTON: "ticket_close",
  CLOSE_CONFIRM_BUTTON: "ticket_close_confirm",
  CLOSE_CANCEL_BUTTON: "ticket_close_cancel",
  PERM_SCOPE_SELECT: "ticket_perm_scope",
  PERM_ROLE_SELECT: "ticket_perm_roles",
  PERM_RESET_BUTTON: "ticket_perm_reset",
} as const;

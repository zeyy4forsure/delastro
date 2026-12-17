export type RoleGroupId = "region" | "age" | "active" | "game" | "ping";
export type RoleSelectionMode = "single" | "multi";

export interface RoleGroupMeta {
  readonly id: RoleGroupId;
  readonly label: string;
  readonly mode: RoleSelectionMode;
  readonly panelHint: string;
  readonly placeholder: string;
  readonly emojiName: string;
  readonly fallbackEmoji: string;
}

export interface PresetRoleSpec {
  readonly name: string;
  readonly description: string;
  readonly emoji: string;
  readonly color: number;
}

export const ROLE_GROUPS: ReadonlyArray<RoleGroupMeta> = [
  {
    id: "region",
    label: "Region / Domisili",
    mode: "single",
    panelHint: "Pilih 1 wilayah asalmu (otomatis ganti role lama).",
    placeholder: "Pilih Region / Domisili...",
    emojiName: "role_region_galaxy",
    fallbackEmoji: "🌍",
  },
  {
    id: "age",
    label: "Umur / Age",
    mode: "single",
    panelHint: "Pilih kelompok umurmu (Minor -18 atau Adult 18+).",
    placeholder: "Pilih Kelompok Umur...",
    emojiName: "role_age_galaxy",
    fallbackEmoji: "🪪",
  },
  {
    id: "active",
    label: "Jam Aktif",
    mode: "single",
    panelHint: "Pilih waktu online favoritmu (Daytime, Midnight, atau Anytime 24/7).",
    placeholder: "Pilih Jam Aktif...",
    emojiName: "role_active_galaxy",
    fallbackEmoji: "🌙",
  },
  {
    id: "game",
    label: "Minat Game",
    mode: "multi",
    panelHint: "Bisa pilih lebih dari 1 game favoritmu (klik lagi untuk lepas).",
    placeholder: "Pilih Game Favorit (bisa lebih dari 1)...",
    emojiName: "role_game_galaxy",
    fallbackEmoji: "🎮",
  },
  {
    id: "ping",
    label: "Notification Ping",
    mode: "multi",
    panelHint: "Pilih notifikasi info yang ingin kamu terima.",
    placeholder: "Pilih Notification Ping (bisa lebih dari 1)...",
    emojiName: "role_ping_galaxy",
    fallbackEmoji: "🔔",
  },
];

const GROUP_MAP = new Map<RoleGroupId, RoleGroupMeta>(
  ROLE_GROUPS.map((g) => [g.id, g]),
);

export function getRoleGroupMeta(id: string): RoleGroupMeta | undefined {
  return GROUP_MAP.get(id as RoleGroupId);
}

/**
 * Default Discord roles auto-created by `/roles init-preset` for Region, Age, and Active Hours.
 * Game & Notification Ping stay ready for admin to map existing server roles via `/roles add`.
 */
export const PRESET_ROLES_BY_GROUP: Partial<
  Record<RoleGroupId, ReadonlyArray<PresetRoleSpec>>
> = {
  region: [
    {
      name: "Jabodetabek",
      description: "Jakarta, Bogor, Depok, Tangerang, Bekasi",
      emoji: "🏙️",
      color: 0x60a5fa,
    },
    {
      name: "Jawa Barat",
      description: "Bandung, Cirebon, Karawang, Sukabumi, dll.",
      emoji: "⛰️",
      color: 0x38bdf8,
    },
    {
      name: "Jawa Tengah & DIY",
      description: "Semarang, Yogyakarta, Solo, Purwokerto, dll.",
      emoji: "🏛️",
      color: 0x818cf8,
    },
    {
      name: "Jawa Timur",
      description: "Surabaya, Malang, Sidoarjo, Kediri, dll.",
      emoji: "🌊",
      color: 0x6366f1,
    },
    {
      name: "Sumatera",
      description: "Medan, Palembang, Batam, Padang, Lampung, dll.",
      emoji: "🌴",
      color: 0x34d399,
    },
    {
      name: "Kalimantan",
      description: "Balikpapan, Samarinda, Pontianak, Banjarmasin, dll.",
      emoji: "🌿",
      color: 0x2dd4bf,
    },
    {
      name: "Sulawesi",
      description: "Makassar, Manado, Palu, Kendari, dll.",
      emoji: "⛵",
      color: 0x22d3ee,
    },
    {
      name: "Bali & Nusa Tenggara",
      description: "Denpasar, Lombok, Kupang, dll.",
      emoji: "🏝️",
      color: 0xf59e0b,
    },
    {
      name: "Maluku & Papua",
      description: "Ambon, Jayapura, Sorong, Merauke, dll.",
      emoji: "🌌",
      color: 0xa78bfa,
    },
    {
      name: "International",
      description: "Luar Negeri / Overseas",
      emoji: "🌍",
      color: 0xc084fc,
    },
  ],
  age: [
    {
      name: "Minor (-18)",
      description: "Di bawah 18 tahun",
      emoji: "🌱",
      color: 0x7dd3fc,
    },
    {
      name: "Adult (18+)",
      description: "18 tahun ke atas",
      emoji: "✨",
      color: 0xa78bfa,
    },
  ],
  active: [
    {
      name: "Daytime",
      description: "Aktif pagi hingga sore hari",
      emoji: "☀️",
      color: 0xfbbf24,
    },
    {
      name: "Midnight",
      description: "Aktif malam hingga dini hari",
      emoji: "🌙",
      color: 0x818cf8,
    },
    {
      name: "Anytime 24/7",
      description: "Aktif fleksibel kapan saja",
      emoji: "🌌",
      color: 0xc084fc,
    },
  ],
};

export const ROLE_CUSTOM_IDS = {
  SELECT_PREFIX: "role_hub_select",
} as const;

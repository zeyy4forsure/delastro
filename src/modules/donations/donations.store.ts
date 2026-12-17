import { JsonKeyValueStore } from "../../core/storage.js";

export interface DonationTier {
  minAmount: number;
  roleId: string;
  label: string;
}

export interface DonationRecord {
  id: string;
  donorKey: string;
  userId?: string;
  donorName: string;
  amount: number;
  message: string;
  source: "saweria" | "manual";
  tierLabel?: string;
  createdAt: string;
}

/** Agregat per donatur — siap langsung dipakai untuk fitur Donation Leaderboard */
export interface DonorAggregate {
  key: string;
  userId?: string;
  displayName: string;
  totalAmount: number;
  donationCount: number;
  lastDonationAt: string;
}

export interface DonationGuildConfig {
  announceChannelId?: string;
  infoChannelId?: string;
  pingRoleId?: string;
  saweriaUrl?: string;
  autoThread: boolean;
  tiers: DonationTier[];
  updatedAt: string;
  updatedBy: string;
}

export interface DonationGuildData {
  config: DonationGuildConfig;
  /** Disimpan untuk anti-dobel webhook Saweria */
  processedIds: string[];
  /** Agregat total donasi per donatur (siap untuk leaderboard) */
  donors: Record<string, DonorAggregate>;
  /** Riwayat donasi terbaru (maks 300) */
  history: DonationRecord[];
}

export const donationsStore = new JsonKeyValueStore<DonationGuildData>(
  "donations",
);

export function getOrCreateDonationGuildData(
  guildId: string,
): DonationGuildData {
  const existing = donationsStore.get(guildId);
  if (existing) return existing;

  return {
    config: {
      autoThread: true,
      tiers: [],
      updatedAt: new Date().toISOString(),
      updatedBy: "system",
    },
    processedIds: [],
    donors: {},
    history: [],
  };
}

import { createJsonStore } from "../../core/storage.js";

export interface BoosterRoleRecord {
  userId: string;
  roleId: string;
  roleName: string;
  colorHex: string;
  secondaryColorHex?: string;
  /** User ID teman yang ikut memakai custom role ini */
  sharedWith?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface BoosterGuildConfig {
  /** Channel where cosmic V2 boost announcements are sent automatically */
  announceChannelId?: string;
  /** Remembered channel where the Booster Role Panel was posted (for direct CTA button) */
  panelChannelId?: string;
  /** Optional role used as position anchor (custom booster roles placed right below it) */
  anchorRoleId?: string;
  /** Optional extra roles (e.g. VIP/Donatur) also allowed to claim a custom role */
  extraAllowedRoleIds?: string[];
  /** Automatically delete a member's custom role when they stop boosting (default: true) */
  autoCleanup?: boolean;
  /** Maksimal teman yang bisa di-share custom role (default: 2, 0 = matikan share) */
  maxShareFriends?: number;
  updatedBy: string;
  updatedAt: string;
}

export interface BoosterGuildData {
  config?: BoosterGuildConfig;
  roles: Record<string, BoosterRoleRecord>;
}

export const boosterStore = createJsonStore<BoosterGuildData>("booster");

export function getOrCreateGuildBoosterData(guildId: string): BoosterGuildData {
  return (
    boosterStore.get(guildId) ?? {
      roles: {},
    }
  );
}

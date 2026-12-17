import { createJsonStore } from "../../core/storage.js";
import type { RoleGroupId } from "./role.constants.js";

export interface RoleOptionEntry {
  roleId: string;
  label: string;
  description?: string;
  emoji?: string;
}

export interface RoleGuildData {
  groups: Partial<Record<RoleGroupId, RoleOptionEntry[]>>;
  panelChannelId?: string;
  panelMessageId?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export const roleStore = createJsonStore<RoleGuildData>("roles");

export function getOrCreateGuildRoleData(guildId: string): RoleGuildData {
  return (
    roleStore.get(guildId) ?? {
      groups: {},
    }
  );
}

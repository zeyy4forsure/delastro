import { createJsonStore } from "../../core/storage.js";
import type { TicketCategoryId } from "./ticket.constants.js";

export interface TicketRecord {
  id: string;
  number: number;
  guildId: string;
  channelId: string;
  controlMessageId?: string;
  categoryId: TicketCategoryId;
  openerId: string;
  openerUsername: string;
  claimedById?: string;
  claimedAt?: string;
  openedAt: string;
}

export interface TicketGuildConfig {
  categoryChannelId: string;
  /** Primary staff role (backward-compatible with existing data) */
  staffRoleId: string;
  /** Multi-role global staff list (applies to all ticket categories without custom override) */
  staffRoleIds?: string[];
  /** Optional per-category role overrides (e.g., Report/Donasi restricted to Admin/Owner) */
  categoryRoleIds?: Partial<Record<TicketCategoryId, string[]>>;
  logChannelId?: string;
  updatedBy: string;
  updatedAt: string;
}

export interface TicketGuildData {
  config?: TicketGuildConfig;
  counter: number;
  activeTickets: Record<string, TicketRecord>;
}

export const ticketStore = createJsonStore<TicketGuildData>("tickets");

export function getOrCreateGuildTicketData(guildId: string): TicketGuildData {
  return (
    ticketStore.get(guildId) ?? {
      counter: 0,
      activeTickets: {},
    }
  );
}

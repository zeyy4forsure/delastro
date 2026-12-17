import { Events } from "discord.js";
import { defineEvent } from "../../../core/types.js";
import {
  recordStaffLastSeen,
  scheduleStaffDirectoryRefresh,
} from "../staff.service.js";
import { staffStore } from "../staff.store.js";

function isActiveStatus(status?: string | null): boolean {
  return status === "online" || status === "idle" || status === "dnd";
}

export const staffMemberUpdateEvent = defineEvent({
  name: Events.GuildMemberUpdate,
  execute(ctx, oldMember, newMember) {
    const data = staffStore.get(newMember.guild.id);
    if (!data || !data.autoSync || data.roles.length === 0) return;

    const trackedIds = new Set(data.roles.map((r) => r.roleId));
    let changed = false;

    for (const roleId of trackedIds) {
      const had = oldMember.roles.cache.has(roleId);
      const has = newMember.roles.cache.has(roleId);
      if (had !== has) {
        changed = true;
        break;
      }
    }

    if (changed) {
      scheduleStaffDirectoryRefresh(
        newMember.guild,
        ctx.logger,
        ctx.emojis,
        "role",
      );
    }
  },
});

export const staffMemberRemoveEvent = defineEvent({
  name: Events.GuildMemberRemove,
  execute(ctx, member) {
    const data = staffStore.get(member.guild.id);
    if (!data || !data.autoSync || data.roles.length === 0) return;

    const hadTrackedRole = data.roles.some((r) =>
      member.roles.cache.has(r.roleId),
    );
    if (hadTrackedRole) {
      scheduleStaffDirectoryRefresh(
        member.guild,
        ctx.logger,
        ctx.emojis,
        "role",
      );
    }
  },
});

export const staffPresenceUpdateEvent = defineEvent({
  name: Events.PresenceUpdate,
  async execute(ctx, oldPresence, newPresence) {
    const guild = newPresence.guild;
    if (!guild || !newPresence.userId) return;

    const member =
      newPresence.member ?? guild.members.cache.get(newPresence.userId);
    if (!member || member.user.bot) return;

    const data = staffStore.get(guild.id);
    if (!data || data.roles.length === 0) return;

    const isTrackedStaff = data.roles.some((r) =>
      member.roles.cache.has(r.roleId),
    );
    if (!isTrackedStaff) return;

    const oldStatus = oldPresence?.status ?? "offline";
    const newStatus = newPresence.status ?? "offline";
    if (oldStatus === newStatus) return;

    // Catat waktu terakhir online saat staf sedang aktif atau baru saja berubah ke offline
    if (isActiveStatus(newStatus) || isActiveStatus(oldStatus)) {
      await recordStaffLastSeen(guild.id, member.id);
    }

    if (data.autoSync) {
      scheduleStaffDirectoryRefresh(guild, ctx.logger, ctx.emojis, "presence");
    }
  },
});

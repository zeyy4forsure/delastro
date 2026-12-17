import { ChannelType, Events } from "discord.js";
import { defineEvent } from "../../../core/types.js";
import { buildStaffLogCard, sendStaffLog } from "../stafflog.service.js";

function channelTypeLabel(type: ChannelType): string {
  switch (type) {
    case ChannelType.GuildText:
      return "Text Channel";
    case ChannelType.GuildVoice:
      return "Voice Channel";
    case ChannelType.GuildCategory:
      return "Category";
    case ChannelType.GuildAnnouncement:
      return "Announcement Channel";
    case ChannelType.GuildForum:
      return "Forum Channel";
    case ChannelType.GuildStageVoice:
      return "Stage Channel";
    default:
      return `Channel (${type})`;
  }
}

export const staffLogMemberUpdateEvent = defineEvent({
  name: Events.GuildMemberUpdate,
  async execute(ctx, oldMember, newMember) {
    if (newMember.user.bot) return;
    const guild = newMember.guild;

    // 1. Perubahan Role
    const addedRoles = newMember.roles.cache.filter(
      (r) => !oldMember.roles.cache.has(r.id),
    );
    const removedRoles = oldMember.roles.cache.filter(
      (r) => !newMember.roles.cache.has(r.id),
    );

    if (addedRoles.size > 0 || removedRoles.size > 0) {
      const lines = [
        `**Member:** <@${newMember.id}> (\`${newMember.user.tag}\`)`,
      ];
      if (addedRoles.size > 0) {
        lines.push(
          `**Role Ditambahkan:** ${addedRoles.map((r) => `<@&${r.id}>`).join(", ")}`,
        );
      }
      if (removedRoles.size > 0) {
        lines.push(
          `**Role Dicopot:** ${removedRoles.map((r) => `<@&${r.id}>`).join(", ")}`,
        );
      }

      const card = buildStaffLogCard({
        guildName: guild.name,
        category: "members",
        accentColor: addedRoles.size > 0 ? 0x34d399 : 0xf97316,
        title: "🎭 Perubahan Role Member",
        lines,
        footer: `ID User: ${newMember.id}`,
      });

      await sendStaffLog({
        guild,
        category: "members",
        card,
        logger: ctx.logger,
      });
    }

    // 2. Perubahan Nickname
    if (oldMember.nickname !== newMember.nickname) {
      const card = buildStaffLogCard({
        guildName: guild.name,
        category: "members",
        accentColor: 0x38bdf8,
        title: "🏷️ Perubahan Nickname",
        lines: [
          `**Member:** <@${newMember.id}> (\`${newMember.user.tag}\`)`,
          `**Sebelum:** \`${oldMember.nickname ?? oldMember.user.username}\``,
          `**Sesudah:** \`${newMember.nickname ?? newMember.user.username}\``,
        ],
        footer: `ID User: ${newMember.id}`,
      });

      await sendStaffLog({
        guild,
        category: "members",
        card,
        logger: ctx.logger,
      });
    }
  },
});

export const staffLogChannelCreateEvent = defineEvent({
  name: Events.ChannelCreate,
  async execute(ctx, channel) {
    if (!channel.guild) return;
    const card = buildStaffLogCard({
      guildName: channel.guild.name,
      category: "server",
      accentColor: 0x34d399,
      title: "➕ Channel Dibuat",
      lines: [
        `**Channel:** <#${channel.id}> (\`${channel.name}\`)`,
        `**Tipe:** ${channelTypeLabel(channel.type)}`,
      ],
      footer: `ID Channel: ${channel.id}`,
    });

    await sendStaffLog({
      guild: channel.guild,
      category: "server",
      card,
      logger: ctx.logger,
    });
  },
});

export const staffLogChannelDeleteEvent = defineEvent({
  name: Events.ChannelDelete,
  async execute(ctx, channel) {
    if (!("guild" in channel) || !channel.guild) return;
    const card = buildStaffLogCard({
      guildName: channel.guild.name,
      category: "server",
      accentColor: 0xf43f5e,
      title: "➖ Channel Dihapus",
      lines: [
        `**Nama Channel:** \`#${channel.name}\``,
        `**Tipe:** ${channelTypeLabel(channel.type)}`,
      ],
      footer: `ID Channel: ${channel.id}`,
    });

    await sendStaffLog({
      guild: channel.guild,
      category: "server",
      card,
      logger: ctx.logger,
    });
  },
});

export const staffLogRoleCreateEvent = defineEvent({
  name: Events.GuildRoleCreate,
  async execute(ctx, role) {
    const card = buildStaffLogCard({
      guildName: role.guild.name,
      category: "server",
      accentColor: 0x34d399,
      title: "✨ Role Dibuat",
      lines: [
        `**Role:** <@&${role.id}> (\`${role.name}\`)`,
        `**Warna:** \`${role.hexColor}\``,
      ],
      footer: `ID Role: ${role.id}`,
    });

    await sendStaffLog({
      guild: role.guild,
      category: "server",
      card,
      logger: ctx.logger,
    });
  },
});

export const staffLogRoleDeleteEvent = defineEvent({
  name: Events.GuildRoleDelete,
  async execute(ctx, role) {
    const card = buildStaffLogCard({
      guildName: role.guild.name,
      category: "server",
      accentColor: 0xf43f5e,
      title: "🗑️ Role Dihapus",
      lines: [
        `**Nama Role:** \`@${role.name}\``,
        `**Warna:** \`${role.hexColor}\``,
      ],
      footer: `ID Role: ${role.id}`,
    });

    await sendStaffLog({
      guild: role.guild,
      category: "server",
      card,
      logger: ctx.logger,
    });
  },
});

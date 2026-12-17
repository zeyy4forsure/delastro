import { Events } from "discord.js";
import { defineEvent } from "../../../core/types.js";
import { buildStaffLogCard, sendStaffLog } from "../stafflog.service.js";

export const staffLogVoiceStateEvent = defineEvent({
  name: Events.VoiceStateUpdate,
  async execute(ctx, oldState, newState) {
    const guild = newState.guild;
    const member = newState.member ?? oldState.member;
    if (!member || member.user.bot) return;

    const oldCh = oldState.channel;
    const newCh = newState.channel;

    // 1. Join Voice
    if (!oldCh && newCh) {
      const card = buildStaffLogCard({
        guildName: guild.name,
        category: "voice",
        accentColor: 0x34d399,
        title: "🔊 Masuk Voice Channel",
        lines: [
          `**Member:** <@${member.id}> (\`${member.user.tag}\`)`,
          `**Channel:** <#${newCh.id}> (\`${newCh.name}\`)`,
        ],
        footer: `ID User: ${member.id}`,
      });
      await sendStaffLog({ guild, category: "voice", card, logger: ctx.logger });
      return;
    }

    // 2. Leave Voice
    if (oldCh && !newCh) {
      const card = buildStaffLogCard({
        guildName: guild.name,
        category: "voice",
        accentColor: 0xf43f5e,
        title: "🔇 Keluar Voice Channel",
        lines: [
          `**Member:** <@${member.id}> (\`${member.user.tag}\`)`,
          `**Channel:** <#${oldCh.id}> (\`${oldCh.name}\`)`,
        ],
        footer: `ID User: ${member.id}`,
      });
      await sendStaffLog({ guild, category: "voice", card, logger: ctx.logger });
      return;
    }

    // 3. Switch Voice
    if (oldCh && newCh && oldCh.id !== newCh.id) {
      const card = buildStaffLogCard({
        guildName: guild.name,
        category: "voice",
        accentColor: 0xa855f7,
        title: "🔀 Pindah Voice Channel",
        lines: [
          `**Member:** <@${member.id}> (\`${member.user.tag}\`)`,
          `**Dari:** <#${oldCh.id}> → **Ke:** <#${newCh.id}>`,
        ],
        footer: `ID User: ${member.id}`,
      });
      await sendStaffLog({ guild, category: "voice", card, logger: ctx.logger });
      return;
    }

    // 4. Server Mute / Deafen oleh Moderator
    if (oldState.serverMute !== newState.serverMute) {
      const card = buildStaffLogCard({
        guildName: guild.name,
        category: "voice",
        accentColor: newState.serverMute ? 0xf97316 : 0x34d399,
        title: newState.serverMute
          ? "🔇 Server Mute di Voice"
          : "🔊 Server Unmute di Voice",
        lines: [
          `**Member:** <@${member.id}> (\`${member.user.tag}\`)`,
          `**Channel:** ${newCh ? `<#${newCh.id}>` : "*Tidak diketahui*"}`,
        ],
        footer: `ID User: ${member.id}`,
      });
      await sendStaffLog({ guild, category: "voice", card, logger: ctx.logger });
    }

    if (oldState.serverDeaf !== newState.serverDeaf) {
      const card = buildStaffLogCard({
        guildName: guild.name,
        category: "voice",
        accentColor: newState.serverDeaf ? 0xf97316 : 0x34d399,
        title: newState.serverDeaf
          ? "🔕 Server Deafen di Voice"
          : "🔔 Server Undeafen di Voice",
        lines: [
          `**Member:** <@${member.id}> (\`${member.user.tag}\`)`,
          `**Channel:** ${newCh ? `<#${newCh.id}>` : "*Tidak diketahui*"}`,
        ],
        footer: `ID User: ${member.id}`,
      });
      await sendStaffLog({ guild, category: "voice", card, logger: ctx.logger });
    }
  },
});

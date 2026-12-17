import {
  ContainerBuilder,
  Events,
  MessageFlags,
  TextDisplayBuilder,
} from "discord.js";
import { defineEvent } from "../../../core/types.js";
import { INFO_CLOCK_EMOJI_NAME } from "../../welcome/welcome.service.js";
import {
  clearMemberAfk,
  getAfkEntry,
  incrementAfkMention,
  setMemberAfk,
} from "../afk.service.js";

const AFK_COMMAND_REGEX = /^\?afk(?:\s+([\s\S]*))?$/i;
const AFK_ACCENT_COLOR = 0x818cf8;
const WELCOME_BACK_ACCENT = 0x34d399;

export const afkMessageEvent = defineEvent({
  name: Events.MessageCreate,
  async execute(ctx, message) {
    if (!message.guild || !message.member || message.author.bot) return;

    const content = message.content.trim();
    const clockEmoji = ctx.emojis.format(INFO_CLOCK_EMOJI_NAME, "🕒");

    // 1. Perintah ?afk [alasan]
    const match = AFK_COMMAND_REGEX.exec(content);
    if (match) {
      const reason = match[1] ?? "";
      const cleanName = message.member.displayName.replace(/^\[AFK\]\s*/, "");
      const entry = await setMemberAfk(message.member, reason, ctx.logger);

      const card = new ContainerBuilder()
        .setAccentColor(AFK_ACCENT_COLOR)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [
              `🌙 **${cleanName}** sekarang sedang **AFK**`,
              `${clockEmoji} **Alasan:** ${entry.reason}`,
              "-# Status AFK otomatis hilang saat kamu mengirim pesan lagi.",
            ].join("\n"),
          ),
        );

      const afkReply = await message
        .reply({
          components: [card],
          flags: MessageFlags.IsComponentsV2,
          allowedMentions: { repliedUser: false, parse: [] },
        })
        .catch(() => null);

      if (afkReply) {
        setTimeout(() => {
          void afkReply.delete().catch(() => null);
        }, 8_000);
      }
      return;
    }

    // 2. Jika pengirim pesan sebelumnya sedang AFK -> lepas AFK
    const selfAfk = getAfkEntry(message.guild.id, message.author.id);
    if (selfAfk) {
      await clearMemberAfk(message.member, ctx.logger);
      const sinceUnix = Math.floor(new Date(selfAfk.setAt).getTime() / 1000);
      const pingInfo =
        selfAfk.mentions > 0
          ? ` • Kamu mendapat **${selfAfk.mentions}** mention saat AFK.`
          : "";

      const backCard = new ContainerBuilder()
        .setAccentColor(WELCOME_BACK_ACCENT)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [
              `✨ Selamat datang kembali, <@${message.author.id}>! Status **AFK** telah dinonaktifkan.`,
              `-# AFK sejak <t:${sinceUnix}:R>${pingInfo}`,
            ].join("\n"),
          ),
        );

      const replyMsg = await message
        .reply({
          components: [backCard],
          flags: MessageFlags.IsComponentsV2,
          allowedMentions: { repliedUser: false, parse: [] },
        })
        .catch(() => null);

      if (replyMsg) {
        setTimeout(() => {
          void replyMsg.delete().catch(() => null);
        }, 8_000);
      }
    }

    // 3. Jika pesan me-mention member yang sedang AFK
    if (message.mentions.users.size === 0) return;

    const afkLines: string[] = [];
    for (const user of message.mentions.users.values()) {
      if (user.bot || user.id === message.author.id) continue;
      const entry = getAfkEntry(message.guild.id, user.id);
      if (!entry) continue;

      await incrementAfkMention(message.guild.id, user.id);
      const sinceUnix = Math.floor(new Date(entry.setAt).getTime() / 1000);
      const member = message.guild.members.cache.get(user.id);
      const displayName = (member?.displayName ?? user.username).replace(
        /^\[AFK\]\s*/,
        "",
      );
      afkLines.push(
        `🌙 **${displayName}** sedang **AFK** (<t:${sinceUnix}:R>)\n> ${entry.reason}`,
      );

      if (afkLines.length >= 3) break;
    }

    if (afkLines.length > 0) {
      const noticeCard = new ContainerBuilder()
        .setAccentColor(AFK_ACCENT_COLOR)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(afkLines.join("\n\n")),
        );

      const noticeReply = await message
        .reply({
          components: [noticeCard],
          flags: MessageFlags.IsComponentsV2,
          allowedMentions: { repliedUser: false, parse: [] },
        })
        .catch(() => null);

      if (noticeReply) {
        setTimeout(() => {
          void noticeReply.delete().catch(() => null);
        }, 10_000);
      }
    }
  },
});

import { Events } from "discord.js";
import { defineEvent } from "../../../core/types.js";
import { handleAutoModMessage } from "../automod.service.js";
import {
  buildStaffLogCard,
  getStaffLogData,
  sendStaffLog,
  truncateText,
} from "../stafflog.service.js";

function isInsideLogChannel(guildId: string, channelId: string, parentId?: string | null): boolean {
  const { log } = getStaffLogData(guildId);
  if (!log.targetChannelId) return false;
  return (
    channelId === log.targetChannelId ||
    parentId === log.targetChannelId ||
    Object.values(log.forumThreadIds).includes(channelId)
  );
}

export const staffLogMessageCreateEvent = defineEvent({
  name: Events.MessageCreate,
  async execute(ctx, message) {
    if (!message.guild || message.author.bot) return;
    await handleAutoModMessage(message, ctx);
  },
});

export const staffLogMessageDeleteEvent = defineEvent({
  name: Events.MessageDelete,
  async execute(ctx, message) {
    if (!message.guild) return;
    if (message.author?.bot) return;
    if (
      isInsideLogChannel(
        message.guild.id,
        message.channelId,
        message.channel.isThread() ? message.channel.parentId : null,
      )
    ) {
      return;
    }

    const authorLine = message.author
      ? `<@${message.author.id}> (\`${message.author.tag}\`)`
      : "*Tidak tersimpan di cache*";

    const attachments = message.attachments.size
      ? `\n**Lampiran (${message.attachments.size}):** ${message.attachments.map((a) => `[${a.name}](${a.url})`).join(", ")}`
      : "";

    const content = message.content
      ? truncateText(message.content, 900).replace(/\r?\n/g, "\n> ")
      : "*[tidak ada teks / tidak di-cache]*";

    const card = buildStaffLogCard({
      guildName: message.guild.name,
      category: "messages",
      accentColor: 0xf43f5e,
      title: "🗑️ Pesan Dihapus",
      lines: [
        `**Pengirim:** ${authorLine}`,
        `**Channel:** <#${message.channelId}>`,
      ],
      extraBlock: `**Isi Pesan:**\n> ${content}${attachments}`,
      footer: `ID Pesan: ${message.id}`,
    });

    await sendStaffLog({
      guild: message.guild,
      category: "messages",
      card,
      logger: ctx.logger,
    });
  },
});

export const staffLogMessageUpdateEvent = defineEvent({
  name: Events.MessageUpdate,
  async execute(ctx, oldMessage, newMessage) {
    if (!newMessage.guild) return;
    if (newMessage.author?.bot) return;
    if (
      isInsideLogChannel(
        newMessage.guild.id,
        newMessage.channelId,
        newMessage.channel.isThread() ? newMessage.channel.parentId : null,
      )
    ) {
      return;
    }

    const before = oldMessage.content ?? "";
    const after = newMessage.content ?? "";
    if (!before && !after) return;
    if (before === after) return;

    const authorLine = newMessage.author
      ? `<@${newMessage.author.id}> (\`${newMessage.author.tag}\`)`
      : "*Tidak diketahui*";

    const card = buildStaffLogCard({
      guildName: newMessage.guild.name,
      category: "messages",
      accentColor: 0x38bdf8,
      title: "✏️ Pesan Diedit",
      lines: [
        `**Pengirim:** ${authorLine}`,
        `**Channel:** <#${newMessage.channelId}> • [Lompat ke pesan](${newMessage.url})`,
      ],
      extraBlock: [
        "**Sebelum:**",
        `> ${truncateText(before, 450).replace(/\r?\n/g, "\n> ")}`,
        "**Sesudah:**",
        `> ${truncateText(after, 450).replace(/\r?\n/g, "\n> ")}`,
      ].join("\n"),
      footer: `ID Pesan: ${newMessage.id}`,
    });

    await sendStaffLog({
      guild: newMessage.guild,
      category: "messages",
      card,
      logger: ctx.logger,
    });
  },
});

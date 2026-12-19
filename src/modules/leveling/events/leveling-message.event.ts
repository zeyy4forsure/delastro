import { Events } from "discord.js";
import { defineEvent } from "../../../core/types.js";
import { handleChatXpMessage } from "../leveling.service.js";

export const levelingMessageEvent = defineEvent({
  name: Events.MessageCreate,
  async execute(ctx, message) {
    if (!message.guild || message.author.bot || message.webhookId) return;
    if (!message.member) return;
    // Abaikan pesan yang hanya berisi command prefix singkat (misal ?afk)
    if (message.content.trim().startsWith("?")) return;

    await handleChatXpMessage({
      guild: message.guild,
      member: message.member,
      channelId: message.channelId,
      ctx,
    });
  },
});

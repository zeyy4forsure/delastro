import { Events } from "discord.js";
import { defineEvent } from "../../../core/types.js";
import { isGoodbyeEnabled, sendGoodbyeMessage } from "../welcome.service.js";

export const guildMemberRemoveEvent = defineEvent({
  name: Events.GuildMemberRemove,
  async execute(ctx, member) {
    if (!isGoodbyeEnabled(member.guild.id)) {
      return;
    }

    const resolved = await sendGoodbyeMessage(
      member,
      ctx.logger,
      ctx.config.welcome.defaultChannelId,
      ctx.emojis,
    );

    if (resolved) {
      ctx.logger.info(
        `Pesan goodbye untuk ${member.user.username} (${member.id}) dikirim ke #${resolved.channel.name} (sumber: ${resolved.source})`,
      );
    }
  },
});

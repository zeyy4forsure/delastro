import { Events } from "discord.js";
import { defineEvent } from "../../../core/types.js";
import {
  sendGeneralWelcomeMessage,
  sendWelcomeMessage,
} from "../welcome.service.js";

export const guildMemberAddEvent = defineEvent({
  name: Events.GuildMemberAdd,
  async execute(ctx, member) {
    const [welcomeResult, generalResult] = await Promise.allSettled([
      sendWelcomeMessage(
        member,
        ctx.logger,
        ctx.config.welcome.defaultChannelId,
        ctx.emojis,
      ),
      sendGeneralWelcomeMessage(member, ctx.logger, ctx.emojis),
    ]);

    if (welcomeResult.status === "fulfilled" && welcomeResult.value) {
      ctx.logger.info(
        `Pesan welcome untuk ${member.user.username} (${member.id}) dikirim ke #${welcomeResult.value.channel.name} (sumber: ${welcomeResult.value.source})`,
      );
    } else if (welcomeResult.status === "rejected") {
      ctx.logger.error(
        `Gagal mengirim kartu welcome untuk ${member.user.username}`,
        welcomeResult.reason,
      );
    }

    if (generalResult.status === "fulfilled" && generalResult.value) {
      ctx.logger.info(
        `Sapaan one-line general untuk ${member.user.username} (${member.id}) dikirim ke #${generalResult.value.name}`,
      );
    } else if (generalResult.status === "rejected") {
      ctx.logger.error(
        `Gagal mengirim sapaan general untuk ${member.user.username}`,
        generalResult.reason,
      );
    }
  },
});

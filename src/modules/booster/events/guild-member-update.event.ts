import { Events } from "discord.js";
import { defineEvent } from "../../../core/types.js";
import {
  deleteBoosterRole,
  getBoosterGuildConfig,
  getMemberBoosterRecord,
  isBoosterEligible,
  sendBoostAnnouncement,
} from "../booster.service.js";

export const boosterMemberUpdateEvent = defineEvent({
  name: Events.GuildMemberUpdate,
  async execute(ctx, oldMember, newMember) {
    const wasBooster = Boolean(oldMember.premiumSince);
    const isNowBooster = Boolean(newMember.premiumSince);

    // 1. Member JUST started boosting -> send cosmic V2 boost announcement!
    if (!wasBooster && isNowBooster) {
      const sentChannel = await sendBoostAnnouncement({
        member: newMember,
        logger: ctx.logger,
        emojis: ctx.emojis,
      });
      if (sentChannel) {
        ctx.logger.info(
          `Boost announcement untuk ${newMember.user.username} dikirim ke #${sentChannel.name}`,
        );
      }
      return;
    }

    // 2. Member stopped boosting -> auto-cleanup custom role if enabled
    if (wasBooster && !isNowBooster) {
      const config = getBoosterGuildConfig(newMember.guild.id);
      if (config?.autoCleanup === false) return;

      const existing = getMemberBoosterRecord(newMember.guild.id, newMember.id);
      if (!existing) return;

      if (isBoosterEligible(newMember, config)) return;

      await deleteBoosterRole({
        guild: newMember.guild,
        userId: newMember.id,
        reason: "Masa Server Boost berakhir (auto-cleanup)",
        logger: ctx.logger,
      });
    }
  },
});

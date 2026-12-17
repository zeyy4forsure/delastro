import { GatewayIntentBits } from "discord.js";
import { defineModule } from "../../core/types.js";
import { modCommand } from "./commands/mod.command.js";
import { moderationAuditLogEvent } from "./events/audit-log.event.js";
import {
  closeModerationBannerResources,
  prewarmModerationBanners,
} from "./moderation-banner.renderer.js";
import { initModerationStore } from "./moderation.service.js";

export const moderationModule = defineModule({
  name: "moderation",
  description:
    "Sistem moderasi & pengumuman punishment publik Delastro (Warn, Timeout, Kick, Ban, Purge + Banner V2 + Auto-Track Audit Log).",
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildModeration,
  ],
  commands: [modCommand],
  events: [moderationAuditLogEvent],
  async onInit(ctx) {
    await Promise.all([initModerationStore(), prewarmModerationBanners()]);
    ctx.logger.debug("Moderation store & Ban/Kick banner cache berhasil dimuat.");
  },
  async onShutdown() {
    await closeModerationBannerResources();
  },
});

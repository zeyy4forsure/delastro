import { GatewayIntentBits } from "discord.js";
import { defineModule } from "../../core/types.js";
import { goodbyeCommand } from "./commands/goodbye.command.js";
import { welcomeCommand } from "./commands/welcome.command.js";
import { guildMemberAddEvent } from "./events/guild-member-add.event.js";
import { guildMemberRemoveEvent } from "./events/guild-member-remove.event.js";
import {
  closeWelcomeBannerResources,
  prewarmWelcomeBanner,
} from "./welcome-banner.renderer.js";
import { initWelcomeStore } from "./welcome.service.js";

export const welcomeModule = defineModule({
  name: "welcome",
  description:
    "Kartu welcome & goodbye visual (Components V2 + cosmic banner) & konfigurasi per server.",
  intents: [GatewayIntentBits.GuildMembers],
  commands: [welcomeCommand, goodbyeCommand],
  events: [guildMemberAddEvent, guildMemberRemoveEvent],
  async onInit(ctx) {
    await Promise.all([initWelcomeStore(), prewarmWelcomeBanner()]);
    ctx.logger.debug("Welcome store & banner template cache berhasil dimuat.");
  },
  async onShutdown() {
    await closeWelcomeBannerResources();
  },
});

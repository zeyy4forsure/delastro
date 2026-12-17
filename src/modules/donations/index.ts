import { GatewayIntentBits } from "discord.js";
import { defineModule } from "../../core/types.js";
import { donateCommand } from "./commands/donate.command.js";
import {
  closeDonationBannerResources,
  prewarmDonationBanner,
} from "./donation-banner.renderer.js";
import { initDonationsStore } from "./donations.service.js";
import { SaweriaWebhookServer } from "./saweria.server.js";

const saweriaServer = new SaweriaWebhookServer();

export const donationsModule = defineModule({
  name: "donations",
  description:
    "Delastro Starlight Donation — pengumuman donasi Saweria V2 + banner profil donatur, auto-tier role, & siap leaderboard.",
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
  commands: [donateCommand],
  async onInit(ctx) {
    await Promise.all([initDonationsStore(), prewarmDonationBanner()]);
    await saweriaServer.start(ctx);
    ctx.logger.debug("Donations store & Supporter banner cache berhasil dimuat.");
  },
  async onShutdown() {
    await Promise.all([saweriaServer.stop(), closeDonationBannerResources()]);
  },
});

import { GatewayIntentBits } from "discord.js";
import { defineModule } from "../../core/types.js";
import {
  closeBoosterBannerResources,
  prewarmBoosterBanner,
} from "./booster-banner.renderer.js";
import { initBoosterStore } from "./booster.service.js";
import { boosterCommand } from "./commands/booster.command.js";
import {
  boosterDeleteButton,
  boosterDeleteCancelButton,
  boosterDeleteConfirmButton,
  boosterEditButton,
  boosterEditModal,
  boosterIconButton,
  boosterIconModal,
  boosterShareButton,
  boosterShareUserSelect,
  boosterStatusButton,
} from "./components/booster.handlers.js";
import { boosterMemberUpdateEvent } from "./events/guild-member-update.event.js";

export const boosterModule = defineModule({
  name: "booster",
  description:
    "Delastro Booster Perks — panel custom role pribadi (nama, 1–2 warna gradasi, icon, share ke teman, cek status, & auto-cleanup).",
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
  commands: [boosterCommand],
  buttons: [
    boosterEditButton,
    boosterIconButton,
    boosterShareButton,
    boosterStatusButton,
    boosterDeleteButton,
    boosterDeleteConfirmButton,
    boosterDeleteCancelButton,
  ],
  userSelectMenus: [boosterShareUserSelect],
  modals: [boosterEditModal, boosterIconModal],
  events: [boosterMemberUpdateEvent],
  async onInit(ctx) {
    await Promise.all([initBoosterStore(), prewarmBoosterBanner()]);
    ctx.logger.debug("Booster store & panel/announce banner cache berhasil dimuat.");
  },
  async onShutdown() {
    await closeBoosterBannerResources();
  },
});

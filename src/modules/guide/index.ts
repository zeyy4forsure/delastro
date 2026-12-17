import { GatewayIntentBits } from "discord.js";
import { defineModule } from "../../core/types.js";
import { guideCommand } from "./commands/guide.command.js";
import {
  guideAdminEditSelectHandler,
  guideAdminRemoveSelectHandler,
  guideAdminToggleSelectHandler,
  guidePublicSelectHandler,
  guideUpsertModalHandler,
} from "./components/guide.handlers.js";
import { prewarmGuideBanner } from "./guide-banner.renderer.js";
import { initGuideStore } from "./guide.service.js";

export const guideModule = defineModule({
  name: "guide",
  description:
    "Delastro Server Guide — pusat informasi & panduan lengkap member V2 dengan banner kosmik, dropdown interaktif, & editor modal.",
  intents: [GatewayIntentBits.Guilds],
  commands: [guideCommand],
  selectMenus: [
    guidePublicSelectHandler,
    guideAdminEditSelectHandler,
    guideAdminToggleSelectHandler,
    guideAdminRemoveSelectHandler,
  ],
  modals: [guideUpsertModalHandler],
  async onInit(ctx) {
    await Promise.all([initGuideStore(), prewarmGuideBanner()]);
    ctx.logger.debug("Guide store & Server Guide banner cache berhasil dimuat.");
  },
});

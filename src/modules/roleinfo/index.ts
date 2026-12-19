import { GatewayIntentBits } from "discord.js";
import { defineModule } from "../../core/types.js";
import { roleInfoCommand } from "./commands/roleinfo.command.js";
import {
  roleInfoAdminEditSelectHandler,
  roleInfoAdminRemoveSelectHandler,
  roleInfoAdminToggleSelectHandler,
  roleInfoPublicSelectHandler,
  roleInfoUpsertModalHandler,
} from "./components/roleinfo.handlers.js";
import { prewarmRoleInfoBanner } from "./roleinfo-banner.renderer.js";
import { initRoleInfoStore } from "./roleinfo.service.js";

export const roleInfoModule = defineModule({
  name: "roleinfo",
  description:
    "Delastro Role Info — panel pusat informasi role server V2 dengan banner kosmik, dropdown interaktif, & editor modal.",
  intents: [GatewayIntentBits.Guilds],
  commands: [roleInfoCommand],
  selectMenus: [
    roleInfoPublicSelectHandler,
    roleInfoAdminEditSelectHandler,
    roleInfoAdminToggleSelectHandler,
    roleInfoAdminRemoveSelectHandler,
  ],
  modals: [roleInfoUpsertModalHandler],
  async onInit(ctx) {
    await Promise.all([initRoleInfoStore(), prewarmRoleInfoBanner()]);
    ctx.logger.debug("Role Info store & banner cache berhasil dimuat.");
  },
});

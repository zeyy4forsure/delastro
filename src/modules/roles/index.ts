import { GatewayIntentBits } from "discord.js";
import { defineModule } from "../../core/types.js";
import { rolesCommand } from "./commands/roles.command.js";
import { roleHubSelectHandler } from "./components/role-select.handler.js";
import { prewarmRoleBanner } from "./role-banner.renderer.js";
import { initRoleStore } from "./role.service.js";

export const rolesModule = defineModule({
  name: "roles",
  description:
    "Delastro Role Hub — self-role dropdown (Region, Umur, Jam Aktif, Game, Ping) dengan auto-refresh panel.",
  intents: [GatewayIntentBits.Guilds],
  commands: [rolesCommand],
  selectMenus: [roleHubSelectHandler],
  async onInit(ctx) {
    await Promise.all([initRoleStore(), prewarmRoleBanner()]);
    ctx.logger.debug("Role Hub store & panel banner cache berhasil dimuat.");
  },
});

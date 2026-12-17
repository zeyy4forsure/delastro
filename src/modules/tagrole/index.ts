import { GatewayIntentBits } from "discord.js";
import { defineModule } from "../../core/types.js";
import { tagRoleCommand } from "./commands/tagrole.command.js";
import {
  tagRoleClaimButton,
  tagRoleHowToButton,
} from "./components/tagrole.handlers.js";
import {
  tagRoleMemberAddEvent,
  tagRoleMemberUpdateEvent,
  tagRoleUserUpdateEvent,
} from "./events/tagrole.events.js";
import { prewarmVerifiedBanner } from "./tagrole-banner.renderer.js";
import { initTagRoleStore } from "./tagrole.service.js";

export const tagRoleModule = defineModule({
  name: "tagrole",
  description:
    "Dashboard Verified V2 + autorole otomatis & ucapan terima kasih untuk pemakai Server Tag DELASTRO'S.",
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
  commands: [tagRoleCommand],
  buttons: [tagRoleClaimButton, tagRoleHowToButton],
  events: [
    tagRoleUserUpdateEvent,
    tagRoleMemberUpdateEvent,
    tagRoleMemberAddEvent,
  ],
  async onInit(ctx) {
    await Promise.all([initTagRoleStore(), prewarmVerifiedBanner()]);
    ctx.logger.debug("TagRole store & Verified Dashboard banner cache berhasil dimuat.");
  },
});

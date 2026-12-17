import { GatewayIntentBits } from "discord.js";
import { defineModule } from "../../core/types.js";
import { staffCommand } from "./commands/staff.command.js";
import {
  staffMemberRemoveEvent,
  staffMemberUpdateEvent,
  staffPresenceUpdateEvent,
} from "./events/staff-sync.event.js";
import { prewarmStaffBanner } from "./staff-banner.renderer.js";
import {
  clearPendingStaffRefreshes,
  initStaffStore,
} from "./staff.service.js";

export const staffModule = defineModule({
  name: "staff",
  description:
    "Delastro Staff Directory — panel daftar staf V2 dengan banner kosmik, status Online/Offline + waktu terakhir online, & auto-update.",
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildPresences,
  ],
  commands: [staffCommand],
  events: [
    staffMemberUpdateEvent,
    staffMemberRemoveEvent,
    staffPresenceUpdateEvent,
  ],
  async onInit(ctx) {
    await Promise.all([initStaffStore(), prewarmStaffBanner()]);
    ctx.logger.debug("Staff store & Staff Directory banner cache berhasil dimuat.");
  },
  onShutdown() {
    clearPendingStaffRefreshes();
  },
});

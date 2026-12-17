import { GatewayIntentBits } from "discord.js";
import { defineModule } from "../../core/types.js";
import { autoModCommand } from "./commands/automod.command.js";
import { staffLogCommand } from "./commands/stafflog.command.js";
import {
  staffLogChannelCreateEvent,
  staffLogChannelDeleteEvent,
  staffLogMemberUpdateEvent,
  staffLogRoleCreateEvent,
  staffLogRoleDeleteEvent,
} from "./events/member-server-events.js";
import {
  staffLogMessageCreateEvent,
  staffLogMessageDeleteEvent,
  staffLogMessageUpdateEvent,
} from "./events/message-events.js";
import { staffLogVoiceStateEvent } from "./events/voice-events.js";
import { initStaffLogStore } from "./stafflog.service.js";

export const staffLogModule = defineModule({
  name: "stafflog",
  description:
    "Internal Staff Log (support Forum Channel auto-thread & Text Channel) + Delastro Auto-Mod.",
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildModeration,
  ],
  commands: [staffLogCommand, autoModCommand],
  events: [
    staffLogMessageCreateEvent,
    staffLogMessageDeleteEvent,
    staffLogMessageUpdateEvent,
    staffLogVoiceStateEvent,
    staffLogMemberUpdateEvent,
    staffLogChannelCreateEvent,
    staffLogChannelDeleteEvent,
    staffLogRoleCreateEvent,
    staffLogRoleDeleteEvent,
  ],
  async onInit(ctx) {
    await initStaffLogStore();
    ctx.logger.debug("StaffLog & Auto-Mod store berhasil dimuat.");
  },
});

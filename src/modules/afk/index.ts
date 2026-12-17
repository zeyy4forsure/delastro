import { GatewayIntentBits } from "discord.js";
import { defineModule } from "../../core/types.js";
import { initAfkStore } from "./afk.service.js";
import { afkMessageEvent } from "./events/afk-message.event.js";

export const afkModule = defineModule({
  name: "afk",
  description: "Delastro AFK System — aktifkan dengan perintah ?afk [alasan].",
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  events: [afkMessageEvent],
  async onInit(ctx) {
    await initAfkStore();
    ctx.logger.debug("AFK store berhasil dimuat.");
  },
});

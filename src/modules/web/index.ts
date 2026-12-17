import { GatewayIntentBits } from "discord.js";
import { defineModule } from "../../core/types.js";
import { WebStudioServer } from "./web.server.js";

let studioServer: WebStudioServer | null = null;

export const webModule = defineModule({
  name: "web",
  description:
    "Delastro Web Studio (localhost) — full-feature Embed & Components V2 builder + Forum sender.",
  intents: [GatewayIntentBits.Guilds],
  async onInit(ctx) {
    if (!ctx.config.webStudio.enabled) {
      ctx.logger.info("Web Studio dinonaktifkan melalui WEB_STUDIO_ENABLED.");
      return;
    }

    studioServer = new WebStudioServer(ctx, ctx.config.webStudio.port);
    await studioServer.start();
  },
  async onShutdown() {
    if (studioServer) {
      await studioServer.stop();
      studioServer = null;
    }
  },
});

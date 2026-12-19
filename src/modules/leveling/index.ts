import { GatewayIntentBits } from "discord.js";
import { defineModule } from "../../core/types.js";
import { leaderboardCommand } from "./commands/leaderboard.command.js";
import { levelCommand } from "./commands/level.command.js";
import { rankCommand } from "./commands/rank.command.js";
import { leaderboardButtonHandler } from "./components/leaderboard.handler.js";
import { levelingMessageEvent } from "./events/leveling-message.event.js";
import {
  initLevelingStore,
  startVoiceXpTicker,
  stopVoiceXpTicker,
} from "./leveling.service.js";

export const levelingModule = defineModule({
  name: "leveling",
  description:
    "Delastro Dual Leveling — sistem XP & level terpisah untuk Chat dan Voice dengan Rank Card Canvas, Leaderboard interaktif, Booster 2x XP, & Stack Role Rewards.",
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
  ],
  commands: [rankCommand, leaderboardCommand, levelCommand],
  buttons: [leaderboardButtonHandler],
  events: [levelingMessageEvent],
  async onInit(ctx) {
    await initLevelingStore();
    startVoiceXpTicker(ctx);
    ctx.logger.debug("Leveling store & Voice XP ticker berhasil dimulai.");
  },
  onShutdown() {
    stopVoiceXpTicker();
  },
});

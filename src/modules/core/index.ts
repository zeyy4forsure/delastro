import { GatewayIntentBits } from "discord.js";
import { defineModule } from "../../core/types.js";
import { modulesCommand } from "./commands/modules.command.js";
import { pingCommand } from "./commands/ping.command.js";

export const coreModule = defineModule({
  name: "core",
  description: "Utilitas inti bot (health check & inspeksi modul).",
  intents: [GatewayIntentBits.Guilds],
  commands: [pingCommand, modulesCommand],
});

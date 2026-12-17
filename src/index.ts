import { loadConfig } from "./config/env.js";
import { DelastroBot } from "./core/client.js";
import { modules } from "./modules/index.js";

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const bot = new DelastroBot(config, modules);

  let shuttingDown = false;
  const handleShutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    await bot.stop(signal);
    process.exit(0);
  };

  process.once("SIGINT", () => void handleShutdown("SIGINT"));
  process.once("SIGTERM", () => void handleShutdown("SIGTERM"));

  await bot.start();
}

bootstrap().catch((error) => {
  console.error("[delastro] Fatal error saat startup:", error);
  process.exit(1);
});

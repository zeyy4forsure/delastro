import type { BotModule } from "../core/types.js";
import { afkModule } from "./afk/index.js";
import { boosterModule } from "./booster/index.js";
import { coreModule } from "./core/index.js";
import { donationsModule } from "./donations/index.js";
import { guideModule } from "./guide/index.js";
import { levelingModule } from "./leveling/index.js";
import { moderationModule } from "./moderation/index.js";
import { recruitmentModule } from "./recruitment/index.js";
import { roleInfoModule } from "./roleinfo/index.js";
import { rolesModule } from "./roles/index.js";
import { staffModule } from "./staff/index.js";
import { staffLogModule } from "./stafflog/index.js";
import { tagRoleModule } from "./tagrole/index.js";
import { ticketsModule } from "./tickets/index.js";
import { webModule } from "./web/index.js";
import { welcomeModule } from "./welcome/index.js";

/**
 * Daftar modul aktif di bot delastro.
 * Untuk menambah fitur baru (moderation, leveling, economy, dll.):
 * 1. Buat folder baru di `src/modules/<nama-fitur>/`
 * 2. Export `defineModule(...)` dari `index.ts`
 * 3. Daftarkan modulnya di array ini.
 */
export const modules: ReadonlyArray<BotModule> = [
  coreModule,
  welcomeModule,
  ticketsModule,
  rolesModule,
  boosterModule,
  recruitmentModule,
  moderationModule,
  staffModule,
  staffLogModule,
  afkModule,
  tagRoleModule,
  donationsModule,
  guideModule,
  roleInfoModule,
  levelingModule,
  webModule,
];

import { GatewayIntentBits } from "discord.js";
import { defineModule } from "../../core/types.js";
import { recruitCommand } from "./commands/recruit.command.js";
import {
  recruitApplyModal,
  recruitApproveButton,
  recruitDivisionSelect,
  recruitIntroModal,
  recruitRejectButton,
} from "./components/recruitment.handlers.js";
import { prewarmRecruitmentBanner } from "./recruitment-banner.renderer.js";
import { initRecruitmentStore } from "./recruitment.service.js";

export const recruitmentModule = defineModule({
  name: "recruitment",
  description:
    "Delastro Open Recruitment — panel Card V2 dengan manajemen divisi manual di Discord, formulir modal, & review staf.",
  intents: [GatewayIntentBits.Guilds],
  commands: [recruitCommand],
  selectMenus: [recruitDivisionSelect],
  modals: [recruitApplyModal, recruitIntroModal],
  buttons: [recruitApproveButton, recruitRejectButton],
  async onInit(ctx) {
    await Promise.all([initRecruitmentStore(), prewarmRecruitmentBanner()]);
    ctx.logger.debug("Recruitment store & panel banner cache berhasil dimuat.");
  },
});

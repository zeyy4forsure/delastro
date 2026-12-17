import { GatewayIntentBits } from "discord.js";
import { defineModule } from "../../core/types.js";
import { ticketCommand } from "./commands/ticket.command.js";
import {
  ticketClaimButton,
  ticketCloseButton,
  ticketCloseCancelButton,
  ticketCloseConfirmButton,
} from "./components/ticket-buttons.handler.js";
import {
  ticketPermResetButton,
  ticketPermRoleSelect,
  ticketPermScopeSelect,
} from "./components/ticket-permissions.handler.js";
import { ticketPanelSelectHandler } from "./components/ticket-select.handler.js";
import {
  closeTicketBannerResources,
  prewarmTicketBanners,
} from "./ticket-banner.renderer.js";
import { initTicketStore } from "./ticket.service.js";

export const ticketsModule = defineModule({
  name: "tickets",
  description:
    "Sistem tiket privat (panel dropdown, banner per-kategori, klaim staf, & HTML transcript).",
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages],
  commands: [ticketCommand],
  selectMenus: [ticketPanelSelectHandler, ticketPermScopeSelect],
  roleSelectMenus: [ticketPermRoleSelect],
  buttons: [
    ticketClaimButton,
    ticketCloseButton,
    ticketCloseConfirmButton,
    ticketCloseCancelButton,
    ticketPermResetButton,
  ],
  async onInit(ctx) {
    await Promise.all([initTicketStore(), prewarmTicketBanners()]);
    ctx.logger.debug("Ticket store & panel banner cache berhasil dimuat.");
  },
  async onShutdown() {
    await closeTicketBannerResources();
  },
});

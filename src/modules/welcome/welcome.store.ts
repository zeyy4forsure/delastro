import { createJsonStore } from "../../core/storage.js";

export interface WelcomeQuickLinks {
  rulesChannelId?: string;
  aboutChannelId?: string;
  rolesChannelId?: string;
  guideChannelId?: string;
  roleInfoChannelId?: string;
}

export interface WelcomeGuildConfig {
  channelId?: string;
  generalChannelId?: string;
  goodbyeChannelId?: string;
  goodbyeEnabled?: boolean;
  links?: WelcomeQuickLinks;
  updatedBy: string;
  updatedAt: string;
}

export const welcomeStore = createJsonStore<WelcomeGuildConfig>("welcome");

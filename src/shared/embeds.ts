import { EmbedBuilder } from "discord.js";
import { BRAND } from "./constants.js";

export function createBaseEmbed(color: number = BRAND.COLORS.PRIMARY): EmbedBuilder {
  return new EmbedBuilder().setColor(color).setTimestamp();
}

export function createSuccessEmbed(
  title: string,
  description: string,
): EmbedBuilder {
  return createBaseEmbed(BRAND.COLORS.SUCCESS)
    .setTitle(title)
    .setDescription(description);
}

export function createErrorEmbed(
  title: string,
  description: string,
): EmbedBuilder {
  return createBaseEmbed(BRAND.COLORS.ERROR)
    .setTitle(title)
    .setDescription(description);
}

export function createInfoEmbed(
  title: string,
  description: string,
): EmbedBuilder {
  return createBaseEmbed(BRAND.COLORS.INFO)
    .setTitle(title)
    .setDescription(description);
}

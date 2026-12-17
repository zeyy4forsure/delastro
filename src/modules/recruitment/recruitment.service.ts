import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ContainerBuilder,
  type Guild,
  type GuildMember,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  type NewsChannel,
  PermissionFlagsBits,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  type TextChannel,
  TextDisplayBuilder,
} from "discord.js";
import type { EmojiRegistry } from "../../core/emoji-sync.js";
import type { Logger } from "../../core/logger.js";
import {
  INFO_CLOCK_EMOJI_NAME,
  INFO_USER_EMOJI_NAME,
  STATUS_JOIN_EMOJI_NAME,
  STATUS_LEAVE_EMOJI_NAME,
} from "../welcome/welcome.service.js";
import { renderRecruitmentBanner } from "./recruitment-banner.renderer.js";
import {
  getOrCreateGuildRecruitmentData,
  type RecruitmentApplication,
  type RecruitmentDivision,
  type RecruitmentGuildData,
  recruitmentStore,
} from "./recruitment.store.js";

export const RECRUIT_EMOJI_NAME = "recruit_galaxy";
const RECRUIT_BANNER_FILENAME = "delastro-recruitment-panel.png";
const RECRUIT_OPEN_COLOR = 0x34d399;
const RECRUIT_CLOSED_COLOR = 0xe85d75;

export const RECRUIT_CUSTOM_IDS = {
  DIVISION_SELECT: "recruit_div_select",
  APPLY_MODAL: "recruit_apply_modal",
  INTRO_MODAL: "recruit_intro_modal",
  APPROVE_BUTTON: "recruit_approve",
  REJECT_BUTTON: "recruit_reject",
  FIELD_NICK_AGE: "nick_age",
  FIELD_ACTIVE: "active_hours",
  FIELD_EXPERIENCE: "experience",
  FIELD_MOTIVATION: "motivation",
  FIELD_INTRO_TEXT: "intro_text",
} as const;

const DEFAULT_INTRO_TEXT = [
  "Tertarik berkontribusi dan tumbuh bareng komunitas **Delastro**? ✦",
  "Kami membuka kesempatan bagi member aktif, komunikatif, dan bertanggung jawab untuk bergabung bersama tim staf kami.",
].join("\n");

export async function initRecruitmentStore(): Promise<void> {
  await recruitmentStore.load();
}

export function slugifyDivisionId(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 32) || "divisi"
  );
}

function parseOptionEmoji(
  raw?: string,
): { id: string; name?: string; animated?: boolean } | string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const customMatch = /^<(a?):([a-zA-Z0-9_]+):(\d+)>$/.exec(trimmed);
  if (customMatch) {
    return {
      animated: customMatch[1] === "a",
      name: customMatch[2],
      id: customMatch[3]!,
    };
  }
  return trimmed;
}

export function getRecruitmentData(guildId: string): RecruitmentGuildData {
  return getOrCreateGuildRecruitmentData(guildId);
}

export function findDivision(
  guildId: string,
  query: string,
): RecruitmentDivision | undefined {
  const data = getOrCreateGuildRecruitmentData(guildId);
  const q = query.trim().toLowerCase();
  const qSlug = slugifyDivisionId(query);
  return data.divisions.find(
    (d) =>
      d.id === q || d.id === qSlug || d.name.toLowerCase() === q,
  );
}

export async function saveRecruitmentSetup(options: {
  guildId: string;
  reviewChannelId?: string;
  reviewerRoleId?: string;
  isOpen?: boolean;
  introText?: string;
  updatedBy: string;
}): Promise<RecruitmentGuildData> {
  const data = getOrCreateGuildRecruitmentData(options.guildId);
  if (options.reviewChannelId !== undefined) {
    data.reviewChannelId = options.reviewChannelId;
  }
  if (options.reviewerRoleId !== undefined) {
    data.reviewerRoleId = options.reviewerRoleId;
  }
  if (options.isOpen !== undefined) {
    data.isOpen = options.isOpen;
  }
  if (options.introText !== undefined) {
    data.introText = options.introText.trim() || undefined;
  }
  data.updatedBy = options.updatedBy;
  data.updatedAt = new Date().toISOString();

  await recruitmentStore.set(options.guildId, data);
  return data;
}

export async function upsertDivision(options: {
  guildId: string;
  name: string;
  description: string;
  slots?: number;
  emoji?: string;
  rewardRoleId?: string;
  updatedBy: string;
}): Promise<{ ok: true; division: RecruitmentDivision; created: boolean } | { ok: false; reason: string }> {
  const data = getOrCreateGuildRecruitmentData(options.guildId);
  const id = slugifyDivisionId(options.name);
  const existingIdx = data.divisions.findIndex(
    (d) => d.id === id || d.name.toLowerCase() === options.name.trim().toLowerCase(),
  );

  if (existingIdx === -1 && data.divisions.length >= 25) {
    return {
      ok: false,
      reason: "Maksimal 25 divisi per panel recruitment.",
    };
  }

  const division: RecruitmentDivision = {
    id,
    name: options.name.trim().slice(0, 80),
    description: options.description.trim().slice(0, 100),
    slots: options.slots && options.slots > 0 ? options.slots : undefined,
    emoji: options.emoji?.trim() || undefined,
    open: existingIdx >= 0 ? data.divisions[existingIdx]!.open : true,
    rewardRoleId: options.rewardRoleId ?? data.divisions[existingIdx]?.rewardRoleId,
  };

  const created = existingIdx === -1;
  if (created) {
    data.divisions.push(division);
  } else {
    data.divisions[existingIdx] = division;
  }

  data.updatedBy = options.updatedBy;
  data.updatedAt = new Date().toISOString();
  await recruitmentStore.set(options.guildId, data);
  return { ok: true, division, created };
}

export async function toggleDivisionOpen(
  guildId: string,
  query: string,
  open: boolean,
  updatedBy: string,
): Promise<RecruitmentDivision | null> {
  const data = getOrCreateGuildRecruitmentData(guildId);
  const q = query.trim().toLowerCase();
  const qSlug = slugifyDivisionId(query);
  const target = data.divisions.find(
    (d) => d.id === q || d.id === qSlug || d.name.toLowerCase() === q,
  );
  if (!target) return null;

  target.open = open;
  data.updatedBy = updatedBy;
  data.updatedAt = new Date().toISOString();
  await recruitmentStore.set(guildId, data);
  return target;
}

export async function removeDivision(
  guildId: string,
  query: string,
  updatedBy: string,
): Promise<RecruitmentDivision | null> {
  const data = getOrCreateGuildRecruitmentData(guildId);
  const q = query.trim().toLowerCase();
  const qSlug = slugifyDivisionId(query);
  const idx = data.divisions.findIndex(
    (d) => d.id === q || d.id === qSlug || d.name.toLowerCase() === q,
  );
  if (idx === -1) return null;

  const [removed] = data.divisions.splice(idx, 1);
  data.updatedBy = updatedBy;
  data.updatedAt = new Date().toISOString();
  await recruitmentStore.set(guildId, data);
  return removed ?? null;
}

export function buildRecruitmentPanelContainer(
  guildName: string,
  guildId: string,
  emojis?: EmojiRegistry,
): ContainerBuilder {
  const data = getOrCreateGuildRecruitmentData(guildId);
  const recruitEmoji = emojis?.format(RECRUIT_EMOJI_NAME, "🌟") ?? "🌟";
  const openIcon = emojis?.format(STATUS_JOIN_EMOJI_NAME, "🟢") ?? "🟢";
  const closedIcon = emojis?.format(STATUS_LEAVE_EMOJI_NAME, "🔴") ?? "🔴";

  const openDivisions = data.divisions.filter((d) => d.open);
  const effectivelyOpen = data.isOpen && openDivisions.length > 0;

  const statusLine = effectivelyOpen
    ? `${openIcon} **Status:** **Sedang Dibuka** (${openDivisions.length} divisi tersedia)`
    : `${closedIcon} **Status:** **Sementara Ditutup**`;

  const divisionLines =
    data.divisions.length > 0
      ? data.divisions.map((d) => {
          const badge = d.open && data.isOpen ? openIcon : closedIcon;
          const slotText =
            d.open && data.isOpen
              ? d.slots
                ? ` *(${d.slots} slot)*`
                : " *(Dibuka)*"
              : " *(Ditutup)*";
          const prefix = d.emoji ? `${d.emoji} ` : "";
          return `${badge} ${prefix}**${d.name}**${slotText}\n-# ↳ ${d.description}`;
        })
      : ["*Belum ada divisi yang ditambahkan. Admin dapat menambah divisi lewat `/recruit division-add`.*"];

  const container = new ContainerBuilder()
    .setAccentColor(effectivelyOpen ? RECRUIT_OPEN_COLOR : RECRUIT_CLOSED_COLOR)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(`attachment://${RECRUIT_BANNER_FILENAME}`)
          .setDescription(`Open Recruitment — ${guildName}`),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## ${recruitEmoji} Open Recruitment — ${guildName}`,
          statusLine,
          "",
          data.introText || DEFAULT_INTRO_TEXT,
        ].join("\n"),
      ),
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        ["### Divisi Tersedia", "", ...divisionLines].join("\n"),
      ),
    );

  if (openDivisions.length > 0) {
    const select = new StringSelectMenuBuilder()
      .setCustomId(RECRUIT_CUSTOM_IDS.DIVISION_SELECT)
      .setPlaceholder(
        effectivelyOpen
          ? "Pilih divisi yang ingin kamu lamar..."
          : "Recruitment sedang ditutup sementara",
      )
      .setDisabled(!effectivelyOpen)
      .addOptions(
        openDivisions.slice(0, 25).map((d) => {
          const opt = new StringSelectMenuOptionBuilder()
            .setLabel(d.name)
            .setValue(d.id)
            .setDescription(d.description);
          const parsedEmoji = parseOptionEmoji(d.emoji);
          if (parsedEmoji) {
            opt.setEmoji(parsedEmoji);
          } else {
            const fallbackBtn = emojis?.forButton(RECRUIT_EMOJI_NAME, "✨");
            if (fallbackBtn) opt.setEmoji(fallbackBtn);
          }
          return opt;
        }),
      );

    container
      .addSeparatorComponents(
        new SeparatorBuilder()
          .setDivider(true)
          .setSpacing(SeparatorSpacingSize.Small),
      )
      .addActionRowComponents(
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select),
      );
  }

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `-# ${guildName} Open Recruitment • Pilih divisi di atas untuk mengisi formulir pendaftaran`,
    ),
  );

  return container;
}

export async function sendRecruitmentPanel(
  channel: TextChannel | NewsChannel,
  emojis?: EmojiRegistry,
): Promise<void> {
  const bannerBuffer = await renderRecruitmentBanner();
  const attachment = new AttachmentBuilder(bannerBuffer, {
    name: RECRUIT_BANNER_FILENAME,
  });
  const container = buildRecruitmentPanelContainer(
    channel.guild.name,
    channel.guild.id,
    emojis,
  );

  const msg = await channel.send({
    components: [container],
    files: [attachment],
    flags: MessageFlags.IsComponentsV2,
  });

  const data = getOrCreateGuildRecruitmentData(channel.guild.id);
  data.panelChannelId = channel.id;
  data.panelMessageId = msg.id;
  await recruitmentStore.set(channel.guild.id, data);
}

export async function refreshLiveRecruitmentPanel(
  guild: Guild,
  emojis?: EmojiRegistry,
  logger?: Logger,
): Promise<boolean> {
  const data = recruitmentStore.get(guild.id);
  if (!data?.panelChannelId || !data.panelMessageId) return false;

  const channel =
    guild.channels.cache.get(data.panelChannelId) ??
    (await guild.channels.fetch(data.panelChannelId).catch(() => null));
  if (
    !channel ||
    (channel.type !== ChannelType.GuildText &&
      channel.type !== ChannelType.GuildAnnouncement)
  ) {
    return false;
  }

  const msg = await channel.messages
    .fetch(data.panelMessageId)
    .catch(() => null);
  if (!msg) return false;

  const container = buildRecruitmentPanelContainer(guild.name, guild.id, emojis);
  await msg
    .edit({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    })
    .catch((err) => {
      logger?.warn("Gagal me-refresh panel Open Recruitment otomatis", err);
    });

  return true;
}

export function buildApplicationReviewContainer(
  app: RecruitmentApplication,
  member: GuildMember | null,
  reviewerRoleId: string | undefined,
  emojis?: EmojiRegistry,
): ContainerBuilder {
  const recruitEmoji = emojis?.format(RECRUIT_EMOJI_NAME, "🌟") ?? "🌟";
  const userEmoji = emojis?.format(INFO_USER_EMOJI_NAME, "👤") ?? "👤";
  const clockEmoji = emojis?.format(INFO_CLOCK_EMOJI_NAME, "🕒") ?? "🕒";
  const openEmoji = emojis?.format(STATUS_JOIN_EMOJI_NAME, "🟢") ?? "🟢";
  const closedEmoji = emojis?.format(STATUS_LEAVE_EMOJI_NAME, "🔴") ?? "🔴";

  const submittedUnix = Math.floor(new Date(app.submittedAt).getTime() / 1000);
  const joinedUnix = member?.joinedTimestamp
    ? Math.floor(member.joinedTimestamp / 1000)
    : null;

  const statusDisplay =
    app.status === "approved"
      ? `${openEmoji} **Diterima** oleh <@${app.reviewedById}>`
      : app.status === "rejected"
        ? `${closedEmoji} **Ditolak** oleh <@${app.reviewedById}>`
        : `🟡 **Menunggu Review Staf**`;

  const accent =
    app.status === "approved"
      ? RECRUIT_OPEN_COLOR
      : app.status === "rejected"
        ? RECRUIT_CLOSED_COLOR
        : 0xfbbf24;

  const container = new ContainerBuilder()
    .setAccentColor(accent)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `-# Lamaran #${app.id}${reviewerRoleId && app.status === "pending" ? ` • <@&${reviewerRoleId}>` : ""}`,
          `## ${recruitEmoji} Lamaran Divisi ${app.divisionName}`,
          [
            `• **Status:** ${statusDisplay}`,
            `${userEmoji} **Pelamar:** <@${app.applicantId}> (\`${app.applicantUsername}\`)`,
            `${clockEmoji} **Dikirim:** <t:${submittedUnix}:R>${joinedUnix ? ` • **Join Server:** <t:${joinedUnix}:R>` : ""}`,
          ].join("\n"),
        ].join("\n"),
      ),
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `**Nama Panggilan & Umur:**\n${app.nicknameAge}`,
          "",
          `**Jam Aktif / Ketersediaan:**\n${app.activeHours}`,
          "",
          `**Pengalaman Terkait:**\n${app.experience}`,
          "",
          `**Alasan & Kontribusi untuk Delastro:**\n${app.motivation}`,
        ].join("\n"),
      ),
    );

  if (app.status === "pending") {
    container
      .addSeparatorComponents(
        new SeparatorBuilder()
          .setDivider(true)
          .setSpacing(SeparatorSpacingSize.Small),
      )
      .addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(`${RECRUIT_CUSTOM_IDS.APPROVE_BUTTON}:${app.id}`)
            .setLabel("Terima Pelamar")
            .setEmoji("✅")
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`${RECRUIT_CUSTOM_IDS.REJECT_BUTTON}:${app.id}`)
            .setLabel("Tolak Pelamar")
            .setEmoji("❌")
            .setStyle(ButtonStyle.Danger),
        ),
      );
  }

  return container;
}

export async function submitApplication(options: {
  guild: Guild;
  member: GuildMember;
  divisionId: string;
  nicknameAge: string;
  activeHours: string;
  experience: string;
  motivation: string;
  logger: Logger;
  emojis?: EmojiRegistry;
}): Promise<
  | { ok: true; app: RecruitmentApplication }
  | { ok: false; reason: string }
> {
  const { guild, member, divisionId, logger, emojis } = options;
  const data = getOrCreateGuildRecruitmentData(guild.id);

  if (!data.isOpen) {
    return { ok: false, reason: "Open Recruitment sedang ditutup sementara." };
  }

  const division = data.divisions.find((d) => d.id === divisionId);
  if (!division || !division.open) {
    return {
      ok: false,
      reason: "Divisi ini sudah tidak tersedia atau sedang ditutup.",
    };
  }

  if (!data.reviewChannelId) {
    return {
      ok: false,
      reason:
        "Channel review belum dikonfigurasi. Admin perlu menjalankan `/recruit setup` terlebih dahulu.",
    };
  }

  // Prevent duplicate pending application for the same division
  const duplicate = Object.values(data.applications).find(
    (a) =>
      a.applicantId === member.id &&
      a.divisionId === division.id &&
      a.status === "pending",
  );
  if (duplicate) {
    return {
      ok: false,
      reason: `Lamaranmu untuk divisi **${division.name}** (#${duplicate.id}) masih dalam proses review. Mohon tunggu keputusan staf ya!`,
    };
  }

  const reviewChannel =
    guild.channels.cache.get(data.reviewChannelId) ??
    (await guild.channels.fetch(data.reviewChannelId).catch(() => null));

  if (!reviewChannel || reviewChannel.type !== ChannelType.GuildText) {
    return {
      ok: false,
      reason:
        "Channel review lamaran tidak ditemukan. Hubungi admin untuk mengecek `/recruit setup`.",
    };
  }

  data.appCounter += 1;
  const appId = String(data.appCounter).padStart(3, "0");

  const app: RecruitmentApplication = {
    id: appId,
    guildId: guild.id,
    applicantId: member.id,
    applicantUsername: member.user.username,
    divisionId: division.id,
    divisionName: division.name,
    nicknameAge: options.nicknameAge.trim(),
    activeHours: options.activeHours.trim(),
    experience: options.experience.trim(),
    motivation: options.motivation.trim(),
    status: "pending",
    submittedAt: new Date().toISOString(),
    reviewChannelId: reviewChannel.id,
  };

  const container = buildApplicationReviewContainer(
    app,
    member,
    data.reviewerRoleId,
    emojis,
  );

  const sent = await reviewChannel.send({
    components: [container],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: {
      roles: data.reviewerRoleId ? [data.reviewerRoleId] : [],
      users: [],
    },
  });

  app.reviewMessageId = sent.id;
  data.applications[appId] = app;
  await recruitmentStore.set(guild.id, data);

  logger.info(
    `Lamaran #${app.id} (${division.name}) dikirim oleh ${member.user.username}`,
  );

  return { ok: true, app };
}

export async function reviewApplication(options: {
  guild: Guild;
  reviewer: GuildMember;
  appId: string;
  decision: "approved" | "rejected";
  logger: Logger;
  emojis?: EmojiRegistry;
}): Promise<
  | { ok: true; app: RecruitmentApplication; roleGranted: boolean; dmSent: boolean }
  | { ok: false; reason: string }
> {
  const { guild, reviewer, appId, decision, logger, emojis } = options;
  const data = recruitmentStore.get(guild.id);
  const app = data?.applications[appId];

  if (!data || !app) {
    return { ok: false, reason: "Data lamaran tidak ditemukan." };
  }

  const isAuthorized =
    reviewer.permissions.has(PermissionFlagsBits.Administrator) ||
    reviewer.permissions.has(PermissionFlagsBits.ManageGuild) ||
    (data.reviewerRoleId && reviewer.roles.cache.has(data.reviewerRoleId));

  if (!isAuthorized) {
    return {
      ok: false,
      reason: "Hanya staf peninjau atau admin yang dapat memproses lamaran ini.",
    };
  }

  if (app.status !== "pending") {
    return {
      ok: false,
      reason: `Lamaran #${app.id} sudah diproses sebelumnya (${app.status}).`,
    };
  }

  app.status = decision;
  app.reviewedById = reviewer.id;
  app.reviewedAt = new Date().toISOString();
  await recruitmentStore.set(guild.id, data);

  const applicantMember = await guild.members
    .fetch(app.applicantId)
    .catch(() => null);
  const division = data.divisions.find((d) => d.id === app.divisionId);

  let roleGranted = false;
  if (decision === "approved" && applicantMember && division?.rewardRoleId) {
    const botMember = guild.members.me;
    const rewardRole = guild.roles.cache.get(division.rewardRoleId);
    if (
      botMember?.permissions.has(PermissionFlagsBits.ManageRoles) &&
      rewardRole &&
      rewardRole.position < botMember.roles.highest.position
    ) {
      await applicantMember.roles
        .add(rewardRole.id, `Open Recruitment #${app.id} diterima`)
        .then(() => {
          roleGranted = true;
        })
        .catch(() => {});
    }
  }

  // Send polite DM notification to applicant
  let dmSent = false;
  if (applicantMember) {
    const dmMessage =
      decision === "approved"
        ? `🎉 **Selamat, ${applicantMember.user.username}!**\nLamaranmu untuk divisi **${app.divisionName}** di **${guild.name}** telah **DITERIMA**!${roleGranted && division?.rewardRoleId ? ` Role divisimu juga sudah otomatis dipasang.` : ""}\nSelamat bergabung bersama kru Delastro ✦`
        : `Halo **${applicantMember.user.username}**, terima kasih sudah melamar untuk divisi **${app.divisionName}** di **${guild.name}**.\nMohon maaf, kali ini lamaranmu belum bisa kami terima. Tetap semangat dan jangan ragu mencoba di kesempatan berikutnya ya!`;

    await applicantMember
      .send(dmMessage)
      .then(() => {
        dmSent = true;
      })
      .catch(() => {});
  }

  // Update review card cleanly in-place
  if (app.reviewChannelId && app.reviewMessageId) {
    const ch =
      guild.channels.cache.get(app.reviewChannelId) ??
      (await guild.channels.fetch(app.reviewChannelId).catch(() => null));
    if (ch && ch.type === ChannelType.GuildText) {
      const msg = await ch.messages.fetch(app.reviewMessageId).catch(() => null);
      if (msg) {
        const updatedContainer = buildApplicationReviewContainer(
          app,
          applicantMember,
          data.reviewerRoleId,
          emojis,
        );
        await msg
          .edit({
            components: [updatedContainer],
            flags: MessageFlags.IsComponentsV2,
          })
          .catch(() => {});
      }
    }
  }

  logger.info(
    `Lamaran #${app.id} (${app.divisionName}) ${decision} oleh ${reviewer.user.username}`,
  );

  return { ok: true, app, roleGranted, dmSent };
}

import {
  ActionRowBuilder,
  AttachmentBuilder,
  ChannelType,
  ContainerBuilder,
  type Guild,
  type GuildMember,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  type NewsChannel,
  PermissionFlagsBits,
  type Role,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  type TextChannel,
  TextDisplayBuilder,
} from "discord.js";
import type { EmojiRegistry } from "../../core/emoji-sync.js";
import type { Logger } from "../../core/logger.js";
import { ROLES_EMOJI_NAME } from "../welcome/welcome.service.js";
import { renderRoleHubBanner } from "./role-banner.renderer.js";
import {
  getRoleGroupMeta,
  PRESET_ROLES_BY_GROUP,
  ROLE_CUSTOM_IDS,
  ROLE_GROUPS,
  type RoleGroupId,
} from "./role.constants.js";
import {
  getOrCreateGuildRoleData,
  type RoleOptionEntry,
  roleStore,
} from "./role.store.js";

const ROLE_BANNER_FILENAME = "delastro-role-hub.png";
const ROLE_HUB_ACCENT_COLOR = 0xa78bfa;
const MAX_OPTIONS_PER_SELECT = 25;

export async function initRoleStore(): Promise<void> {
  await roleStore.load();
}

export function getGroupEntries(
  guildId: string,
  groupId: RoleGroupId,
): RoleOptionEntry[] {
  return roleStore.get(guildId)?.groups[groupId] ?? [];
}

/**
 * Parses a custom emoji string like `<:name:123>` / `<a:name:123>` or a standard Unicode emoji
 * into a format accepted by StringSelectMenuOptionBuilder.setEmoji().
 */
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

/**
 * Auto-creates missing preset Discord roles (Region, Age, Active Hours)
 * without duplicating existing roles that already share the same name.
 */
export async function initPresetRolesForGuild(options: {
  guild: Guild;
  updatedBy: string;
  logger: Logger;
}): Promise<{
  createdCount: number;
  reusedCount: number;
  totalConfigured: number;
}> {
  const { guild, updatedBy, logger } = options;
  const data = getOrCreateGuildRoleData(guild.id);

  await guild.roles.fetch();
  const rolesByLowerName = new Map<string, Role>();
  for (const role of guild.roles.cache.values()) {
    rolesByLowerName.set(role.name.toLowerCase(), role);
  }

  let createdCount = 0;
  let reusedCount = 0;

  for (const groupId of ["region", "age", "active"] as const) {
    const specs = PRESET_ROLES_BY_GROUP[groupId] ?? [];
    const entries: RoleOptionEntry[] = [];

    for (const spec of specs) {
      let role = rolesByLowerName.get(spec.name.toLowerCase());
      if (role) {
        reusedCount += 1;
      } else {
        role = await guild.roles.create({
          name: spec.name,
          colors: { primaryColor: spec.color },
          mentionable: false,
          reason: `Delastro Role Hub preset (${groupId})`,
        });
        rolesByLowerName.set(role.name.toLowerCase(), role);
        createdCount += 1;
      }

      entries.push({
        roleId: role.id,
        label: spec.name,
        description: spec.description,
        emoji: spec.emoji,
      });
    }

    data.groups[groupId] = entries;
  }

  // Ensure game & ping arrays exist without overwriting already-added roles
  data.groups.game ??= [];
  data.groups.ping ??= [];
  data.updatedBy = updatedBy;
  data.updatedAt = new Date().toISOString();

  await roleStore.set(guild.id, data);

  const totalConfigured = ROLE_GROUPS.reduce(
    (sum, g) => sum + (data.groups[g.id]?.length ?? 0),
    0,
  );

  logger.info(
    `Preset Role Hub server "${guild.name}" selesai: ${createdCount} role dibuat, ${reusedCount} role sudah ada.`,
  );

  return { createdCount, reusedCount, totalConfigured };
}

export async function addRoleToGroup(options: {
  guildId: string;
  groupId: RoleGroupId;
  role: Role;
  label?: string;
  description?: string;
  emoji?: string;
  updatedBy: string;
}): Promise<{ ok: true; entry: RoleOptionEntry } | { ok: false; reason: string }> {
  const { guildId, groupId, role, updatedBy } = options;
  const data = getOrCreateGuildRoleData(guildId);
  const list = data.groups[groupId] ?? [];

  const existingIdx = list.findIndex((item) => item.roleId === role.id);
  if (existingIdx === -1 && list.length >= MAX_OPTIONS_PER_SELECT) {
    return {
      ok: false,
      reason: `Grup ini sudah mencapai batas maksimal ${MAX_OPTIONS_PER_SELECT} role per dropdown Discord.`,
    };
  }

  const entry: RoleOptionEntry = {
    roleId: role.id,
    label: (options.label?.trim() || role.name).slice(0, 100),
    description: options.description?.trim().slice(0, 100) || undefined,
    emoji: options.emoji?.trim() || undefined,
  };

  if (existingIdx >= 0) {
    list[existingIdx] = entry;
  } else {
    list.push(entry);
  }

  data.groups[groupId] = list;
  data.updatedBy = updatedBy;
  data.updatedAt = new Date().toISOString();
  await roleStore.set(guildId, data);

  return { ok: true, entry };
}

export async function removeRoleFromGroup(
  guildId: string,
  groupId: RoleGroupId,
  roleId: string,
  updatedBy: string,
): Promise<boolean> {
  const data = roleStore.get(guildId);
  const list = data?.groups[groupId];
  if (!data || !list) return false;

  const before = list.length;
  data.groups[groupId] = list.filter((item) => item.roleId !== roleId);
  if (data.groups[groupId]!.length === before) {
    return false;
  }

  data.updatedBy = updatedBy;
  data.updatedAt = new Date().toISOString();
  await roleStore.set(guildId, data);
  return true;
}

export function buildRoleHubContainer(
  guildName: string,
  guildId: string,
  emojis?: EmojiRegistry,
): ContainerBuilder {
  const data = getOrCreateGuildRoleData(guildId);
  const titleEmoji = emojis?.format(ROLES_EMOJI_NAME, "🎭") ?? "🎭";

  const overviewLines = ROLE_GROUPS.map((group) => {
    const entries = data.groups[group.id] ?? [];
    const icon =
      emojis?.format(group.emojiName, group.fallbackEmoji) ??
      group.fallbackEmoji;
    const countLabel = entries.length > 0 ? `(\`${entries.length}\`)` : "*(segera hadir)*";
    return `${icon} **${group.label}** ${countLabel} — *${group.panelHint}*`;
  });

  const container = new ContainerBuilder()
    .setAccentColor(ROLE_HUB_ACCENT_COLOR)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(`attachment://${ROLE_BANNER_FILENAME}`)
          .setDescription("Delastro Identity Orbit — Role Hub"),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## ${titleEmoji} Delastro Role Hub`,
          "*Sesuaikan wilayah, kelompok umur, jam aktif, minat game, dan notifikasi ping kamu lewat dropdown di bawah ini.*",
        ].join("\n"),
      ),
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(overviewLines.join("\n")),
    );

  const selectRows: ActionRowBuilder<StringSelectMenuBuilder>[] = [];

  for (const group of ROLE_GROUPS) {
    const entries = data.groups[group.id] ?? [];
    if (entries.length === 0) continue;

    const select = new StringSelectMenuBuilder()
      .setCustomId(`${ROLE_CUSTOM_IDS.SELECT_PREFIX}:${group.id}`)
      .setPlaceholder(group.placeholder)
      .setMinValues(1)
      .setMaxValues(group.mode === "single" ? 1 : entries.length)
      .addOptions(
        entries.slice(0, MAX_OPTIONS_PER_SELECT).map((item) => {
          const opt = new StringSelectMenuOptionBuilder()
            .setLabel(item.label)
            .setValue(item.roleId);

          if (item.description) {
            opt.setDescription(item.description);
          }

          const parsedEmoji = parseOptionEmoji(item.emoji);
          if (parsedEmoji) {
            opt.setEmoji(parsedEmoji);
          } else {
            const groupEmoji = emojis?.forButton(
              group.emojiName,
              group.fallbackEmoji,
            );
            if (groupEmoji) {
              opt.setEmoji(groupEmoji);
            }
          }

          return opt;
        }),
      );

    selectRows.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select),
    );
  }

  for (const row of selectRows) {
    container.addActionRowComponents(row);
  }

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `-# ${guildName} • Klik pilihan di atas kapan saja untuk memasang atau melepas role`,
    ),
  );

  return container;
}

export async function sendRoleHubPanel(
  channel: TextChannel | NewsChannel,
  emojis?: EmojiRegistry,
): Promise<void> {
  const bannerBuffer = await renderRoleHubBanner();
  const attachment = new AttachmentBuilder(bannerBuffer, {
    name: ROLE_BANNER_FILENAME,
  });
  const container = buildRoleHubContainer(
    channel.guild.name,
    channel.guild.id,
    emojis,
  );

  const message = await channel.send({
    components: [container],
    files: [attachment],
    flags: MessageFlags.IsComponentsV2,
  });

  const data = getOrCreateGuildRoleData(channel.guild.id);
  data.panelChannelId = channel.id;
  data.panelMessageId = message.id;
  await roleStore.set(channel.guild.id, data);
}

/**
 * Refreshes the live Role Hub panel message in-place whenever roles are added/removed.
 */
export async function refreshLiveRoleHubPanel(
  guild: Guild,
  emojis?: EmojiRegistry,
  logger?: Logger,
): Promise<boolean> {
  const data = roleStore.get(guild.id);
  if (!data?.panelChannelId || !data.panelMessageId) {
    return false;
  }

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

  const container = buildRoleHubContainer(guild.name, guild.id, emojis);
  await msg
    .edit({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    })
    .catch((err) => {
      logger?.warn("Gagal me-refresh panel Role Hub secara otomatis", err);
    });

  return true;
}

export interface RoleApplyOutcome {
  ok: true;
  groupLabel: string;
  added: string[];
  removed: string[];
  currentInGroup: string[];
  skippedUnmanageable: string[];
}

export async function applyRoleSelection(options: {
  guild: Guild;
  member: GuildMember;
  groupId: RoleGroupId;
  selectedRoleIds: string[];
}): Promise<RoleApplyOutcome | { ok: false; reason: string }> {
  const { guild, member, groupId, selectedRoleIds } = options;

  const meta = getRoleGroupMeta(groupId);
  if (!meta) {
    return { ok: false, reason: "Grup role tidak ditemukan." };
  }

  const entries = getGroupEntries(guild.id, groupId);
  const allowedIds = new Set(entries.map((e) => e.roleId));
  const validSelected = selectedRoleIds.filter((id) => allowedIds.has(id));

  if (validSelected.length === 0) {
    return {
      ok: false,
      reason: "Role yang dipilih sudah tidak terdaftar di grup ini.",
    };
  }

  const botMember = guild.members.me;
  if (!botMember?.permissions.has(PermissionFlagsBits.ManageRoles)) {
    return {
      ok: false,
      reason:
        "Bot tidak memiliki izin **Manage Roles**. Mohon beri izin tersebut di pengaturan server.",
    };
  }

  const botTopPos = botMember.roles.highest.position;
  const added: string[] = [];
  const removed: string[] = [];
  const skippedUnmanageable: string[] = [];

  const isManageable = (roleId: string): boolean => {
    const role = guild.roles.cache.get(roleId);
    if (!role || role.managed) return false;
    return role.position < botTopPos;
  };

  if (meta.mode === "single") {
    const chosenId = validSelected[0]!;
    const alreadyHasChosen = member.roles.cache.has(chosenId);

    // Collect all other roles in the same single-select group that the member currently has
    const otherGroupRoles = entries
      .map((e) => e.roleId)
      .filter((id) => id !== chosenId && member.roles.cache.has(id));

    if (alreadyHasChosen) {
      // Clicking the same active role again removes it cleanly
      if (isManageable(chosenId)) {
        await member.roles.remove(chosenId, `Delastro Role Hub (${groupId})`);
        removed.push(chosenId);
      } else {
        skippedUnmanageable.push(chosenId);
      }
    } else {
      // Swap: remove old role(s) in this group, add new chosen role
      for (const oldId of otherGroupRoles) {
        if (isManageable(oldId)) {
          await member.roles.remove(oldId, `Delastro Role Hub swap (${groupId})`);
          removed.push(oldId);
        } else {
          skippedUnmanageable.push(oldId);
        }
      }

      if (isManageable(chosenId)) {
        await member.roles.add(chosenId, `Delastro Role Hub (${groupId})`);
        added.push(chosenId);
      } else {
        skippedUnmanageable.push(chosenId);
      }
    }
  } else {
    // Multi-select toggle mode: selected roles not owned -> add; already owned -> remove
    const toAdd: string[] = [];
    const toRemove: string[] = [];

    for (const id of validSelected) {
      if (!isManageable(id)) {
        skippedUnmanageable.push(id);
        continue;
      }
      if (member.roles.cache.has(id)) {
        toRemove.push(id);
      } else {
        toAdd.push(id);
      }
    }

    if (toRemove.length > 0) {
      await member.roles.remove(toRemove, `Delastro Role Hub toggle (${groupId})`);
      removed.push(...toRemove);
    }
    if (toAdd.length > 0) {
      await member.roles.add(toAdd, `Delastro Role Hub toggle (${groupId})`);
      added.push(...toAdd);
    }
  }

  // Compute current active roles in this group after mutation
  const currentSet = new Set(
    entries
      .map((e) => e.roleId)
      .filter((id) => member.roles.cache.has(id)),
  );
  for (const id of added) currentSet.add(id);
  for (const id of removed) currentSet.delete(id);

  return {
    ok: true,
    groupLabel: meta.label,
    added,
    removed,
    currentInGroup: Array.from(currentSet),
    skippedUnmanageable,
  };
}

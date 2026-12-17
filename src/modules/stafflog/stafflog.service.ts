import {
  ChannelType,
  ContainerBuilder,
  type ForumChannel,
  type Guild,
  MessageFlags,
  type NewsChannel,
  SeparatorBuilder,
  SeparatorSpacingSize,
  type TextChannel,
  TextDisplayBuilder,
  type ThreadChannel,
} from "discord.js";
import type { Logger } from "../../core/logger.js";
import {
  LOG_CATEGORY_META,
  type LogCategory,
  type StaffLogGuildData,
  getOrCreateStaffLogData,
  staffLogStore,
} from "./stafflog.store.js";

type LogDestination = TextChannel | NewsChannel | ThreadChannel;

/** Mencegah pembuatan thread Forum ganda saat 2 event masuk bersamaan */
const threadCreationLocks = new Map<string, Promise<ThreadChannel | null>>();

export async function initStaffLogStore(): Promise<void> {
  await staffLogStore.load();
}

export function getStaffLogData(guildId: string): StaffLogGuildData {
  return getOrCreateStaffLogData(guildId);
}

export async function saveStaffLogData(
  guildId: string,
  data: StaffLogGuildData,
): Promise<void> {
  await staffLogStore.set(guildId, data);
}

export function truncateText(raw: string, max = 900): string {
  const clean = raw.trim();
  if (!clean) return "*[kosong]*";
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

export function buildStaffLogCard(options: {
  readonly guildName: string;
  readonly category: LogCategory;
  readonly title: string;
  readonly lines: string[];
  readonly extraBlock?: string;
  readonly footer?: string;
  readonly accentColor?: number;
}): ContainerBuilder {
  const meta = LOG_CATEGORY_META[options.category];
  const nowUnix = Math.floor(Date.now() / 1000);

  const container = new ContainerBuilder()
    .setAccentColor(options.accentColor ?? meta.color)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `-# ${options.guildName} • ${meta.label}`,
          `### ${options.title}`,
          ...options.lines,
        ].join("\n"),
      ),
    );

  if (options.extraBlock) {
    container
      .addSeparatorComponents(
        new SeparatorBuilder()
          .setDivider(true)
          .setSpacing(SeparatorSpacingSize.Small),
      )
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(options.extraBlock),
      );
  }

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `-# ${options.footer ? `${options.footer} • ` : ""}<t:${nowUnix}:f>`,
    ),
  );

  return container;
}

async function getOrCreateForumThread(
  guild: Guild,
  forum: ForumChannel,
  category: LogCategory,
  logger: Logger,
): Promise<ThreadChannel | null> {
  const lockKey = `${guild.id}:${category}`;
  const inFlight = threadCreationLocks.get(lockKey);
  if (inFlight) return inFlight;

  const task = (async (): Promise<ThreadChannel | null> => {
    const data = getOrCreateStaffLogData(guild.id);
    const savedThreadId = data.log.forumThreadIds[category];

    if (savedThreadId) {
      const existing =
        forum.threads.cache.get(savedThreadId) ??
        (await forum.threads.fetch(savedThreadId).catch(() => null)) ??
        (await guild.channels.fetch(savedThreadId).catch(() => null));

      if (
        existing &&
        existing.isThread() &&
        existing.parentId === forum.id
      ) {
        if (existing.archived) {
          await existing.setArchived(false).catch(() => null);
        }
        return existing;
      }
    }

    // Cek apakah sudah ada thread aktif dengan nama yang sama agar tidak dobel
    const activeThreads = await forum.threads.fetchActive().catch(() => null);
    const meta = LOG_CATEGORY_META[category];
    const matched = activeThreads?.threads.find(
      (t) => t.name === meta.threadName,
    );

    if (matched) {
      await saveStaffLogData(guild.id, {
        ...data,
        log: {
          ...data.log,
          forumThreadIds: {
            ...data.log.forumThreadIds,
            [category]: matched.id,
          },
        },
      });
      return matched;
    }

    // Buat thread baru di dalam Forum Channel
    try {
      const introCard = new ContainerBuilder()
        .setAccentColor(meta.color)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [
              `-# ${guild.name} • Delastro Staff Log`,
              `### ${meta.threadName}`,
              meta.description,
              "-# Thread ini dibuat dan dikelola otomatis oleh bot Delastro.",
            ].join("\n"),
          ),
        );

      const created = await forum.threads.create({
        name: meta.threadName,
        message: {
          components: [introCard],
          flags: MessageFlags.IsComponentsV2,
          allowedMentions: { parse: [] },
        },
      });

      const latest = getOrCreateStaffLogData(guild.id);
      await saveStaffLogData(guild.id, {
        ...latest,
        log: {
          ...latest.log,
          forumThreadIds: {
            ...latest.log.forumThreadIds,
            [category]: created.id,
          },
        },
      });

      return created;
    } catch (error) {
      logger.error(
        `Gagal membuat thread Forum "${meta.threadName}" di #${forum.name}`,
        error,
      );
      return null;
    }
  })();

  threadCreationLocks.set(lockKey, task);
  try {
    return await task;
  } finally {
    threadCreationLocks.delete(lockKey);
  }
}

export async function resolveLogDestination(
  guild: Guild,
  category: LogCategory,
  logger: Logger,
): Promise<LogDestination | null> {
  const data = getOrCreateStaffLogData(guild.id);
  const targetId = data.log.targetChannelId;
  if (!targetId) return null;

  const channel =
    guild.channels.cache.get(targetId) ??
    (await guild.channels.fetch(targetId).catch(() => null));

  if (!channel) return null;

  if (channel.type === ChannelType.GuildForum) {
    return getOrCreateForumThread(guild, channel, category, logger);
  }

  if (
    channel.type === ChannelType.GuildText ||
    channel.type === ChannelType.GuildAnnouncement
  ) {
    return channel;
  }

  return null;
}

export async function sendStaffLog(params: {
  guild: Guild;
  category: LogCategory;
  card: ContainerBuilder;
  logger: Logger;
  force?: boolean;
}): Promise<boolean> {
  const { guild, category, card, logger, force } = params;
  const data = getOrCreateStaffLogData(guild.id);

  if (!data.log.targetChannelId) return false;
  if (!force && !data.log.categories[category]) return false;

  const destination = await resolveLogDestination(guild, category, logger);
  if (!destination) return false;

  try {
    await destination.send({
      components: [card],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
    return true;
  } catch (error) {
    logger.error(
      `Gagal mengirim Staff Log (${category}) ke #${destination.name}`,
      error,
    );
    return false;
  }
}

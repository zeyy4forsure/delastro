import { type Message, PermissionFlagsBits } from "discord.js";
import type { BotContext } from "../../core/types.js";
import {
  buildStaffLogCard,
  getStaffLogData,
  sendStaffLog,
  truncateText,
} from "./stafflog.service.js";

const URL_REGEX = /https?:\/\/[^\s<>()]+/gi;

/**
 * Domain resmi yang selalu di-whitelist (tidak akan pernah terkena false-positive filter link).
 */
export const WHITELISTED_LINK_DOMAINS: ReadonlyArray<string> = [
  "youtube.com",
  "youtu.be",
  "youtube-nocookie.com",
  "spotify.com",
  "spoti.fi",
  "instagram.com",
  "instagr.am",
  "ig.me",
  "tiktok.com",
];

function isWhitelistedUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
    return WHITELISTED_LINK_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`),
    );
  } catch {
    return false;
  }
}

/** Menghapus URL yang masuk whitelist sebelum dicek oleh filter phishing/link berbahaya */
function stripWhitelistedUrls(content: string): string {
  return content.replace(URL_REGEX, (url) =>
    isWhitelistedUrl(url) ? " " : url,
  );
}

const INVITE_REGEX =
  /(?:https?:\/\/)?(?:www\.)?(?:discord\.gg|discord\.com\/invite|discordapp\.com\/invite)\/([a-zA-Z0-9-]{2,32})/i;

const PHISHING_REGEX =
  /(?:https?:\/\/)?(?:www\.)?(?:grabify\.link|iplogger\.org|iplogger\.com|2no\.co|yip\.su|blasze\.tk|steamcommunily|stearncommunity|discorcl\.|dlscord\.|discord-nitro|free-nitro)/i;

const SPAM_WINDOW_MS = 5_000;
const SPAM_MAX_MESSAGES = 5;
const MENTION_LIMIT = 5;
const CAPS_MIN_LETTERS = 15;
const CAPS_RATIO_THRESHOLD = 0.8;

/** key: guildId:userId -> array of message timestamps within SPAM_WINDOW_MS */
const spamBuckets = new Map<string, number[]>();

interface AutoModViolation {
  readonly rule: string;
  readonly reason: string;
  readonly timeoutMs?: number;
  readonly notice: string;
}

function isBypassed(message: Message, bypassRoleIds: string[], bypassChannelIds: string[]): boolean {
  if (!message.guild || !message.member) return true;
  if (message.author.bot || message.webhookId) return true;

  if (
    message.member.permissions.has(PermissionFlagsBits.Administrator) ||
    message.member.permissions.has(PermissionFlagsBits.ManageMessages) ||
    message.member.permissions.has(PermissionFlagsBits.ModerateMembers)
  ) {
    return true;
  }

  if (bypassChannelIds.includes(message.channelId)) return true;
  if (
    message.channel.isThread() &&
    message.channel.parentId &&
    bypassChannelIds.includes(message.channel.parentId)
  ) {
    return true;
  }

  if (bypassRoleIds.some((id) => message.member?.roles.cache.has(id))) {
    return true;
  }

  return false;
}

function checkSpamBucket(guildId: string, userId: string): boolean {
  const key = `${guildId}:${userId}`;
  const now = Date.now();
  const prev = spamBuckets.get(key) ?? [];
  const recent = prev.filter((ts) => now - ts <= SPAM_WINDOW_MS);
  recent.push(now);

  if (spamBuckets.size > 1000) {
    // Bersihkan bucket lama agar memori tetap ringan
    for (const [k, list] of spamBuckets) {
      if (list.every((ts) => now - ts > SPAM_WINDOW_MS)) {
        spamBuckets.delete(k);
      }
    }
  }

  if (recent.length >= SPAM_MAX_MESSAGES) {
    spamBuckets.set(key, []);
    return true;
  }

  spamBuckets.set(key, recent);
  return false;
}

function isExcessiveCaps(content: string): boolean {
  const letters = content.replace(/[^a-zA-Z]/g, "");
  if (letters.length < CAPS_MIN_LETTERS) return false;
  const upper = letters.replace(/[^A-Z]/g, "").length;
  return upper / letters.length >= CAPS_RATIO_THRESHOLD;
}

async function detectViolation(
  message: Message,
): Promise<AutoModViolation | null> {
  if (!message.guild) return null;
  const { automod } = getStaffLogData(message.guild.id);
  if (!automod.enabled) return null;
  if (isBypassed(message, automod.bypassRoleIds, automod.bypassChannelIds)) {
    return null;
  }

  const content = message.content ?? "";
  const sanitizedForLinkCheck = stripWhitelistedUrls(content);

  // 1. Anti-Phishing / Link Berbahaya (prioritas tertinggi; URL whitelist sudah dikecualikan)
  if (automod.antiPhishing && PHISHING_REGEX.test(sanitizedForLinkCheck)) {
    return {
      rule: "Anti-Phishing / Link Berbahaya",
      reason: "Mengirim tautan mencurigakan / phishing / IP logger.",
      timeoutMs: 10 * 60_000,
      notice:
        "⚠️ Tautan yang kamu kirim terdeteksi mencurigakan/berbahaya dan langsung dihapus otomatis.",
    };
  }

  // 2. Anti-Invite Link server lain
  if (automod.antiInvite) {
    const match = INVITE_REGEX.exec(content);
    if (match) {
      const code = match[1]?.toLowerCase() ?? "";
      const isOwnVanity =
        message.guild.vanityURLCode?.toLowerCase() === code;
      const isOwnInvite = message.guild.invites.cache.has(match[1] ?? "");

      if (!isOwnVanity && !isOwnInvite) {
        return {
          rule: "Anti-Invite Link",
          reason: `Mengirim invite link server lain (\`discord.gg/${match[1]}\`).`,
          notice:
            "🚫 Dilarang mengirim invite link server Discord lain tanpa izin staf.",
        };
      }
    }
  }

  // 3. Anti-Mention Spam
  if (automod.antiMentionSpam) {
    const totalMentions =
      message.mentions.users.size + message.mentions.roles.size;
    if (totalMentions > MENTION_LIMIT) {
      return {
        rule: "Anti-Mention Spam",
        reason: `Melakukan ping massal (\`${totalMentions}\` mention dalam 1 pesan, batas \`${MENTION_LIMIT}\`).`,
        timeoutMs: 5 * 60_000,
        notice: `🚫 Jangan melakukan mention massal lebih dari **${MENTION_LIMIT}** orang/role sekaligus.`,
      };
    }
  }

  // 4. Anti-Spam / Flood
  if (automod.antiSpam && checkSpamBucket(message.guild.id, message.author.id)) {
    return {
      rule: "Anti-Spam / Flood",
      reason: `Mengirim \`${SPAM_MAX_MESSAGES}+\` pesan berturut-turut dalam \`${SPAM_WINDOW_MS / 1000}\` detik.`,
      timeoutMs: 5 * 60_000,
      notice:
        "⏳ Terdeteksi spam pesan beruntun. Mohon pelan-pelan saat mengirim pesan (auto-timeout 5 menit).",
    };
  }

  // 5. Anti-Caps (opsional)
  if (automod.antiCaps && isExcessiveCaps(content)) {
    return {
      rule: "Anti-Caps Berlebihan",
      reason: "Menggunakan huruf kapital (CAPS LOCK) berlebihan.",
      notice: "🔠 Mohon kurangi penggunaan CAPS LOCK berlebihan ya.",
    };
  }

  return null;
}

export async function handleAutoModMessage(
  message: Message,
  ctx: BotContext,
): Promise<boolean> {
  if (!message.guild || !message.member) return false;

  const violation = await detectViolation(message);
  if (!violation) return false;

  // Hapus pesan pelanggaran
  const deleted = await message
    .delete()
    .then(() => true)
    .catch(() => false);

  // Terapkan timeout singkat jika ada
  let timedOut = false;
  if (violation.timeoutMs && message.member.moderatable) {
    timedOut = await message.member
      .timeout(violation.timeoutMs, `[Delastro Auto-Mod] ${violation.rule}`)
      .then(() => true)
      .catch(() => false);
  }

  // Beri peringatan singkat di channel lalu hapus otomatis setelah 6 detik
  if (message.channel.isSendable()) {
    const warnMsg = await message.channel
      .send({
        content: `<@${message.author.id}> ${violation.notice}`,
      })
      .catch(() => null);

    if (warnMsg) {
      setTimeout(() => {
        void warnMsg.delete().catch(() => null);
      }, 6_000);
    }
  }

  // Kirim laporan ke Staff Log (Forum thread 🛡️ Auto-Mod Logs / Text channel)
  const actionsTaken = [
    deleted ? "Pesan dihapus" : "Gagal hapus pesan",
    ...(timedOut && violation.timeoutMs
      ? [`Timeout ${Math.round(violation.timeoutMs / 60_000)} menit`]
      : []),
  ].join(" • ");

  const shieldEmoji = ctx.emojis.format("mod_shield_galaxy", "🛡️");
  const card = buildStaffLogCard({
    guildName: message.guild.name,
    category: "automod",
    title: `${shieldEmoji} Auto-Mod: ${violation.rule}`,
    lines: [
      `**Member:** <@${message.author.id}> (\`${message.author.tag}\`)`,
      `**Channel:** <#${message.channelId}>`,
      `**Alasan:** ${violation.reason}`,
      `**Tindakan:** ${actionsTaken}`,
    ],
    extraBlock: `**Isi Pesan:**\n> ${truncateText(message.content, 700).replace(/\r?\n/g, "\n> ")}`,
    footer: `ID User: ${message.author.id}`,
  });

  await sendStaffLog({
    guild: message.guild,
    category: "automod",
    card,
    logger: ctx.logger,
  });

  return true;
}

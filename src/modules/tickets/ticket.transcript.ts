import type { Message, TextChannel } from "discord.js";
import type { TicketCategoryMeta } from "./ticket.constants.js";
import type { TicketRecord } from "./ticket.store.js";

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatDate(date: Date): string {
  return date.toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

async function fetchRecentMessages(
  channel: TextChannel,
  limit = 200,
): Promise<Message[]> {
  const collected: Message[] = [];
  let beforeId: string | undefined;

  while (collected.length < limit) {
    const batchSize = Math.min(100, limit - collected.length);
    const batch = await channel.messages.fetch({
      limit: batchSize,
      ...(beforeId ? { before: beforeId } : {}),
    });

    if (batch.size === 0) break;

    for (const msg of batch.values()) {
      collected.push(msg);
    }

    beforeId = batch.last()?.id;
    if (batch.size < batchSize) break;
  }

  return collected.reverse();
}

export async function generateHtmlTranscript(options: {
  channel: TextChannel;
  ticket: TicketRecord;
  category: TicketCategoryMeta;
  closedByTag: string;
}): Promise<{ buffer: Buffer; messageCount: number; filename: string }> {
  const { channel, ticket, category, closedByTag } = options;
  const messages = await fetchRecentMessages(channel, 200);

  const rowsHtml = messages
    .map((msg) => {
      const author = escapeHtml(msg.author.username);
      const badge = msg.author.bot
        ? '<span class="bot-tag">BOT</span>'
        : "";
      const time = escapeHtml(formatDate(msg.createdAt));
      const content = msg.content
        ? escapeHtml(msg.content).replaceAll("\n", "<br/>")
        : msg.attachments.size > 0 || msg.components.length > 0
          ? '<em class="muted">[Lampiran / Komponen]</em>'
          : '<em class="muted">[Pesan kosong]</em>';

      const attachmentsHtml =
        msg.attachments.size > 0
          ? `<div class="attachments">${Array.from(msg.attachments.values())
              .map(
                (att) =>
                  `<a href="${escapeHtml(att.url)}" target="_blank" rel="noreferrer">📎 ${escapeHtml(att.name)}</a>`,
              )
              .join("")}</div>`
          : "";

      return `
        <div class="msg">
          <div class="msg-head">
            <span class="author">${author}</span>${badge}
            <span class="time">${time}</span>
          </div>
          <div class="msg-body">${content}</div>
          ${attachmentsHtml}
        </div>`;
    })
    .join("\n");

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Transcript Ticket #${escapeHtml(ticket.id)} — Delastro</title>
  <style>
    body { margin: 0; font-family: "Segoe UI", system-ui, sans-serif; background: #131522; color: #e2e8f0; }
    .wrap { max-width: 860px; margin: 28px auto; padding: 0 18px 40px; }
    .header { background: linear-gradient(135deg, #1b1f38, #14172b); border: 1px solid #2e3459; border-radius: 14px; padding: 20px 24px; margin-bottom: 20px; }
    .header h1 { margin: 0 0 8px; font-size: 20px; color: #f8fafc; }
    .meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 8px 16px; font-size: 13px; color: #cbd5e1; }
    .meta strong { color: #a5b4fc; }
    .msg { background: #1a1e33; border: 1px solid #262b47; border-radius: 10px; padding: 12px 16px; margin-bottom: 10px; }
    .msg-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; font-size: 13px; }
    .author { font-weight: 700; color: #f1f5f9; }
    .bot-tag { background: #5865f2; color: #fff; font-size: 10px; font-weight: 700; padding: 1px 5px; border-radius: 4px; }
    .time { color: #94a3b8; font-size: 11px; margin-left: auto; }
    .msg-body { font-size: 14px; line-height: 1.5; word-break: break-word; }
    .muted { color: #94a3b8; }
    .attachments { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 8px; }
    .attachments a { color: #93c5fd; font-size: 12px; text-decoration: none; background: #111426; padding: 4px 8px; border-radius: 6px; border: 1px solid #2c3358; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="header">
      <h1>DELASTRO • Transcript Ticket #${escapeHtml(ticket.id)} (${escapeHtml(category.label)})</h1>
      <div class="meta">
        <div><strong>Channel:</strong> #${escapeHtml(channel.name)}</div>
        <div><strong>Pembuat:</strong> ${escapeHtml(ticket.openerUsername)} (${escapeHtml(ticket.openerId)})</div>
        <div><strong>Diklaim oleh:</strong> ${ticket.claimedById ? escapeHtml(ticket.claimedById) : "Belum diklaim"}</div>
        <div><strong>Ditutup oleh:</strong> ${escapeHtml(closedByTag)}</div>
        <div><strong>Dibuka:</strong> ${escapeHtml(formatDate(new Date(ticket.openedAt)))}</div>
        <div><strong>Ditutup:</strong> ${escapeHtml(formatDate(new Date()))}</div>
      </div>
    </div>
    ${rowsHtml || '<div class="msg"><em class="muted">Tidak ada pesan tercatat.</em></div>'}
  </div>
</body>
</html>`;

  return {
    buffer: Buffer.from(html, "utf8"),
    messageCount: messages.length,
    filename: `transcript-${channel.name}.html`,
  };
}

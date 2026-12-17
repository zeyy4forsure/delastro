import {
  type APIActionRowComponent,
  type APIButtonComponentWithURL,
  type APIComponentInContainer,
  type APIComponentInMessageActionRow,
  type APIEmbed,
  type APIMessageComponentEmoji,
  type APIMessageTopLevelComponent,
  ButtonStyle,
  ComponentType,
  type Message,
  MessageFlags,
  SeparatorSpacingSize,
} from "discord.js";

/* ------------------------------------------------------------------ */
/* Studio document format (shared contract with web/studio/app.js)     */
/* ------------------------------------------------------------------ */

export interface StudioButton {
  label?: string;
  url: string;
  emoji?: string;
}

export interface StudioEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface StudioEmbed {
  color?: string;
  authorName?: string;
  authorUrl?: string;
  authorIcon?: string;
  title?: string;
  url?: string;
  description?: string;
  fields?: StudioEmbedField[];
  thumbnail?: string;
  image?: string;
  footerText?: string;
  footerIcon?: string;
  /** "" = no timestamp, "now" = send time, otherwise ISO date string */
  timestamp?: string;
}

export type StudioV2Block =
  | { type: "text"; content: string }
  | {
      type: "section";
      content: string;
      thumbnailUrl?: string;
      thumbnailDescription?: string;
    }
  | {
      type: "media";
      items: { url: string; description?: string; spoiler?: boolean }[];
    }
  | { type: "separator"; divider?: boolean; spacing?: "small" | "large" }
  | { type: "buttons"; buttons: StudioButton[] };

export interface StudioDocument {
  mode: "classic" | "v2";
  classic: {
    content: string;
    embeds: StudioEmbed[];
    buttons: StudioButton[];
  };
  v2: {
    headerText: string;
    useContainer: boolean;
    accentColor?: string | null;
    spoiler?: boolean;
    blocks: StudioV2Block[];
  };
}

export interface BuiltMessagePayload {
  content?: string;
  embeds?: APIEmbed[];
  components: APIMessageTopLevelComponent[];
  isComponentsV2: boolean;
}

export class StudioValidationError extends Error {}

const LIMITS = {
  CONTENT: 2000,
  EMBEDS: 10,
  EMBED_TOTAL_CHARS: 6000,
  FIELDS: 25,
  BUTTONS_CLASSIC: 25,
  V2_COMPONENTS: 40,
  V2_TEXT_CHARS: 4000,
  MEDIA_ITEMS: 10,
} as const;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function cleanMultiline(value: unknown): string {
  return typeof value === "string" ? value.replace(/\r\n/g, "\n").trimEnd() : "";
}

export function parseHexColor(value: unknown): number | undefined {
  const raw = clean(value).replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) return undefined;
  return Number.parseInt(raw, 16);
}

function toHexColor(value: number | null | undefined): string | undefined {
  if (value === null || value === undefined) return undefined;
  return `#${value.toString(16).padStart(6, "0")}`;
}

export function parseComponentEmoji(
  raw: unknown,
): APIMessageComponentEmoji | undefined {
  const value = clean(raw);
  if (!value) return undefined;

  const custom = /^<(a?):([a-zA-Z0-9_~]+):(\d+)>$/.exec(value);
  if (custom) {
    return {
      animated: custom[1] === "a",
      name: custom[2],
      id: custom[3],
    };
  }

  return { name: value };
}

function formatComponentEmoji(
  emoji: APIMessageComponentEmoji | undefined,
): string | undefined {
  if (!emoji) return undefined;
  if (emoji.id) {
    return `<${emoji.animated ? "a" : ""}:${emoji.name ?? "emoji"}:${emoji.id}>`;
  }
  return emoji.name ?? undefined;
}

function isValidUrl(value: string, allowAttachment = true): boolean {
  if (allowAttachment && value.startsWith("attachment://")) {
    return value.length > "attachment://".length;
  }
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function buildLinkButton(
  button: StudioButton,
  where: string,
): APIButtonComponentWithURL {
  const url = clean(button.url);
  const label = clean(button.label).slice(0, 80);
  const emoji = parseComponentEmoji(button.emoji);

  if (!isValidUrl(url, false)) {
    throw new StudioValidationError(
      `${where}: URL tombol "${label || url || "(kosong)"}" tidak valid (wajib diawali https://).`,
    );
  }
  if (!label && !emoji) {
    throw new StudioValidationError(
      `${where}: tombol wajib punya label atau emoji.`,
    );
  }

  return {
    type: ComponentType.Button,
    style: ButtonStyle.Link,
    url,
    ...(label ? { label } : {}),
    ...(emoji ? { emoji } : {}),
  };
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Classic embed builder                                               */
/* ------------------------------------------------------------------ */

function buildApiEmbed(embed: StudioEmbed, index: number): APIEmbed | null {
  const where = `Embed #${index + 1}`;
  const api: APIEmbed = {};

  const color = parseHexColor(embed.color);
  if (color !== undefined) api.color = color;

  const authorName = clean(embed.authorName);
  if (authorName) {
    api.author = { name: authorName.slice(0, 256) };
    const authorUrl = clean(embed.authorUrl);
    const authorIcon = clean(embed.authorIcon);
    if (authorUrl) {
      if (!isValidUrl(authorUrl, false)) {
        throw new StudioValidationError(`${where}: URL author tidak valid.`);
      }
      api.author.url = authorUrl;
    }
    if (authorIcon) {
      if (!isValidUrl(authorIcon)) {
        throw new StudioValidationError(`${where}: icon author tidak valid.`);
      }
      api.author.icon_url = authorIcon;
    }
  }

  const title = clean(embed.title);
  if (title) api.title = title.slice(0, 256);

  const url = clean(embed.url);
  if (url) {
    if (!isValidUrl(url, false)) {
      throw new StudioValidationError(`${where}: URL judul tidak valid.`);
    }
    api.url = url;
  }

  const description = cleanMultiline(embed.description);
  if (description) {
    if (description.length > 4096) {
      throw new StudioValidationError(
        `${where}: deskripsi maksimal 4096 karakter (sekarang ${description.length}).`,
      );
    }
    api.description = description;
  }

  const fields = (embed.fields ?? [])
    .map((f) => ({
      name: clean(f.name),
      value: cleanMultiline(f.value),
      inline: Boolean(f.inline),
    }))
    .filter((f) => f.name || f.value);

  if (fields.length > LIMITS.FIELDS) {
    throw new StudioValidationError(`${where}: maksimal ${LIMITS.FIELDS} field.`);
  }
  if (fields.length > 0) {
    api.fields = fields.map((f, i) => {
      if (!f.name || !f.value) {
        throw new StudioValidationError(
          `${where} field #${i + 1}: nama dan isi field wajib diisi keduanya.`,
        );
      }
      return {
        name: f.name.slice(0, 256),
        value: f.value.slice(0, 1024),
        inline: f.inline,
      };
    });
  }

  const thumbnail = clean(embed.thumbnail);
  if (thumbnail) {
    if (!isValidUrl(thumbnail)) {
      throw new StudioValidationError(`${where}: URL thumbnail tidak valid.`);
    }
    api.thumbnail = { url: thumbnail };
  }

  const image = clean(embed.image);
  if (image) {
    if (!isValidUrl(image)) {
      throw new StudioValidationError(`${where}: URL gambar tidak valid.`);
    }
    api.image = { url: image };
  }

  const footerText = clean(embed.footerText);
  if (footerText) {
    api.footer = { text: footerText.slice(0, 2048) };
    const footerIcon = clean(embed.footerIcon);
    if (footerIcon) {
      if (!isValidUrl(footerIcon)) {
        throw new StudioValidationError(`${where}: icon footer tidak valid.`);
      }
      api.footer.icon_url = footerIcon;
    }
  }

  const timestamp = clean(embed.timestamp);
  if (timestamp === "now") {
    api.timestamp = new Date().toISOString();
  } else if (timestamp) {
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) {
      throw new StudioValidationError(`${where}: format timestamp tidak valid.`);
    }
    api.timestamp = date.toISOString();
  }

  const hasVisible =
    api.title ||
    api.description ||
    api.author ||
    api.fields?.length ||
    api.image ||
    api.thumbnail ||
    api.footer;

  return hasVisible ? api : null;
}

function embedCharCount(embed: APIEmbed): number {
  return (
    (embed.title?.length ?? 0) +
    (embed.description?.length ?? 0) +
    (embed.author?.name.length ?? 0) +
    (embed.footer?.text.length ?? 0) +
    (embed.fields ?? []).reduce((s, f) => s + f.name.length + f.value.length, 0)
  );
}

function buildClassicPayload(doc: StudioDocument): BuiltMessagePayload {
  const content = cleanMultiline(doc.classic?.content);
  if (content.length > LIMITS.CONTENT) {
    throw new StudioValidationError(
      `Content maksimal ${LIMITS.CONTENT} karakter (sekarang ${content.length}).`,
    );
  }

  const rawEmbeds = doc.classic?.embeds ?? [];
  if (rawEmbeds.length > LIMITS.EMBEDS) {
    throw new StudioValidationError(`Maksimal ${LIMITS.EMBEDS} embed per pesan.`);
  }

  const embeds = rawEmbeds
    .map((e, i) => buildApiEmbed(e, i))
    .filter((e): e is APIEmbed => e !== null);

  const totalChars = embeds.reduce((s, e) => s + embedCharCount(e), 0);
  if (totalChars > LIMITS.EMBED_TOTAL_CHARS) {
    throw new StudioValidationError(
      `Total karakter semua embed maksimal ${LIMITS.EMBED_TOTAL_CHARS} (sekarang ${totalChars}).`,
    );
  }

  const buttons = (doc.classic?.buttons ?? []).filter(
    (b) => clean(b.url) || clean(b.label),
  );
  if (buttons.length > LIMITS.BUTTONS_CLASSIC) {
    throw new StudioValidationError(
      `Maksimal ${LIMITS.BUTTONS_CLASSIC} tombol link per pesan.`,
    );
  }

  const components: APIMessageTopLevelComponent[] = chunk(
    buttons.map((b, i) => buildLinkButton(b, `Tombol #${i + 1}`)),
    5,
  ).map(
    (row): APIActionRowComponent<APIComponentInMessageActionRow> => ({
      type: ComponentType.ActionRow,
      components: row,
    }),
  );

  if (!content && embeds.length === 0) {
    throw new StudioValidationError(
      "Pesan masih kosong. Isi content atau minimal 1 embed.",
    );
  }

  return {
    content: content || undefined,
    embeds,
    components,
    isComponentsV2: false,
  };
}

/* ------------------------------------------------------------------ */
/* Components V2 builder                                               */
/* ------------------------------------------------------------------ */

function countComponents(components: readonly unknown[]): number {
  let total = 0;
  for (const comp of components) {
    total += 1;
    const c = comp as {
      components?: unknown[];
      accessory?: unknown;
      items?: unknown[];
    };
    if (Array.isArray(c.components)) total += countComponents(c.components);
    if (c.accessory) total += 1;
  }
  return total;
}

function buildV2Block(
  block: StudioV2Block,
  index: number,
  textBudget: { used: number },
): APIComponentInContainer | null {
  const where = `Blok #${index + 1}`;

  const consumeText = (text: string): void => {
    textBudget.used += text.length;
    if (textBudget.used > LIMITS.V2_TEXT_CHARS) {
      throw new StudioValidationError(
        `Total teks Components V2 maksimal ${LIMITS.V2_TEXT_CHARS} karakter.`,
      );
    }
  };

  switch (block.type) {
    case "text": {
      const content = cleanMultiline(block.content);
      if (!content) return null;
      consumeText(content);
      return { type: ComponentType.TextDisplay, content };
    }

    case "section": {
      const content = cleanMultiline(block.content);
      const thumb = clean(block.thumbnailUrl);
      if (!content) return null;
      consumeText(content);

      if (!thumb) {
        return { type: ComponentType.TextDisplay, content };
      }
      if (!isValidUrl(thumb)) {
        throw new StudioValidationError(`${where}: URL thumbnail tidak valid.`);
      }

      const description = clean(block.thumbnailDescription);
      return {
        type: ComponentType.Section,
        components: [{ type: ComponentType.TextDisplay, content }],
        accessory: {
          type: ComponentType.Thumbnail,
          media: { url: thumb },
          ...(description ? { description: description.slice(0, 1024) } : {}),
        },
      };
    }

    case "media": {
      const items = (block.items ?? []).filter((it) => clean(it.url));
      if (items.length === 0) return null;
      if (items.length > LIMITS.MEDIA_ITEMS) {
        throw new StudioValidationError(
          `${where}: galeri maksimal ${LIMITS.MEDIA_ITEMS} gambar.`,
        );
      }
      return {
        type: ComponentType.MediaGallery,
        items: items.map((it, i) => {
          const url = clean(it.url);
          if (!isValidUrl(url)) {
            throw new StudioValidationError(
              `${where} gambar #${i + 1}: URL tidak valid.`,
            );
          }
          const description = clean(it.description);
          return {
            media: { url },
            ...(description ? { description: description.slice(0, 1024) } : {}),
            ...(it.spoiler ? { spoiler: true } : {}),
          };
        }),
      };
    }

    case "separator":
      return {
        type: ComponentType.Separator,
        divider: block.divider !== false,
        spacing:
          block.spacing === "large"
            ? SeparatorSpacingSize.Large
            : SeparatorSpacingSize.Small,
      };

    case "buttons": {
      const buttons = (block.buttons ?? []).filter(
        (b) => clean(b.url) || clean(b.label),
      );
      if (buttons.length === 0) return null;
      if (buttons.length > 5) {
        throw new StudioValidationError(
          `${where}: 1 baris tombol maksimal 5 tombol (tambah blok baru untuk baris berikutnya).`,
        );
      }
      return {
        type: ComponentType.ActionRow,
        components: buttons.map((b, i) =>
          buildLinkButton(b, `${where} tombol #${i + 1}`),
        ),
      };
    }

    default:
      return null;
  }
}

function buildV2Payload(doc: StudioDocument): BuiltMessagePayload {
  const v2 = doc.v2;
  const textBudget = { used: 0 };

  const inner = (v2?.blocks ?? [])
    .map((b, i) => buildV2Block(b, i, textBudget))
    .filter((b): b is APIComponentInContainer => b !== null);

  const top: APIMessageTopLevelComponent[] = [];

  const headerText = cleanMultiline(v2?.headerText);
  if (headerText) {
    textBudget.used += headerText.length;
    top.push({ type: ComponentType.TextDisplay, content: headerText });
  }

  if (v2?.useContainer !== false) {
    if (inner.length > 0) {
      const accent = parseHexColor(v2?.accentColor);
      top.push({
        type: ComponentType.Container,
        components: inner,
        ...(accent !== undefined ? { accent_color: accent } : {}),
        ...(v2?.spoiler ? { spoiler: true } : {}),
      });
    }
  } else {
    top.push(...(inner as APIMessageTopLevelComponent[]));
  }

  if (top.length === 0) {
    throw new StudioValidationError(
      "Kartu Components V2 masih kosong. Tambahkan minimal 1 blok.",
    );
  }

  if (textBudget.used > LIMITS.V2_TEXT_CHARS) {
    throw new StudioValidationError(
      `Total teks Components V2 maksimal ${LIMITS.V2_TEXT_CHARS} karakter.`,
    );
  }

  const total = countComponents(top);
  if (total > LIMITS.V2_COMPONENTS) {
    throw new StudioValidationError(
      `Components V2 maksimal ${LIMITS.V2_COMPONENTS} komponen (sekarang ${total}).`,
    );
  }

  return { components: top, isComponentsV2: true };
}

export function buildMessagePayload(doc: StudioDocument): BuiltMessagePayload {
  if (!doc || (doc.mode !== "classic" && doc.mode !== "v2")) {
    throw new StudioValidationError("Mode dokumen tidak dikenali.");
  }
  return doc.mode === "v2" ? buildV2Payload(doc) : buildClassicPayload(doc);
}

/* ------------------------------------------------------------------ */
/* Reverse conversion: existing Discord message -> studio document     */
/* ------------------------------------------------------------------ */

function emptyDocument(mode: "classic" | "v2"): StudioDocument {
  return {
    mode,
    classic: { content: "", embeds: [], buttons: [] },
    v2: { headerText: "", useContainer: true, accentColor: null, blocks: [] },
  };
}

function createAttachmentResolver(message: Message): (url?: string) => string {
  const byBaseUrl = new Map<string, string>();
  for (const att of message.attachments.values()) {
    byBaseUrl.set(att.url.split("?")[0]!, `attachment://${att.name}`);
    byBaseUrl.set(att.proxyURL.split("?")[0]!, `attachment://${att.name}`);
  }
  return (url?: string) => {
    if (!url) return "";
    return byBaseUrl.get(url.split("?")[0]!) ?? url;
  };
}

function apiButtonsToStudio(
  components: readonly { type: number; style?: number; url?: string; label?: string; emoji?: APIMessageComponentEmoji }[],
): StudioButton[] {
  return components
    .filter(
      (c) =>
        c.type === ComponentType.Button && c.style === ButtonStyle.Link && c.url,
    )
    .map((c) => ({
      label: c.label ?? "",
      url: c.url ?? "",
      emoji: formatComponentEmoji(c.emoji) ?? "",
    }));
}

type LooseComponent = {
  type: number;
  content?: string;
  components?: LooseComponent[];
  accessory?: { type: number; media?: { url: string }; description?: string };
  items?: { media: { url: string }; description?: string; spoiler?: boolean }[];
  divider?: boolean;
  spacing?: number;
  accent_color?: number | null;
  spoiler?: boolean;
  style?: number;
  url?: string;
  label?: string;
  emoji?: APIMessageComponentEmoji;
};

function looseToBlock(
  comp: LooseComponent,
  resolve: (url?: string) => string,
): StudioV2Block | null {
  switch (comp.type) {
    case ComponentType.TextDisplay:
      return { type: "text", content: comp.content ?? "" };
    case ComponentType.Section: {
      const text = (comp.components ?? [])
        .filter((c) => c.type === ComponentType.TextDisplay)
        .map((c) => c.content ?? "")
        .join("\n");
      if (comp.accessory?.type === ComponentType.Thumbnail) {
        return {
          type: "section",
          content: text,
          thumbnailUrl: resolve(comp.accessory.media?.url),
          thumbnailDescription: comp.accessory.description ?? "",
        };
      }
      return { type: "text", content: text };
    }
    case ComponentType.MediaGallery:
      return {
        type: "media",
        items: (comp.items ?? []).map((it) => ({
          url: resolve(it.media.url),
          description: it.description ?? "",
          spoiler: Boolean(it.spoiler),
        })),
      };
    case ComponentType.Separator:
      return {
        type: "separator",
        divider: comp.divider !== false,
        spacing: comp.spacing === SeparatorSpacingSize.Large ? "large" : "small",
      };
    case ComponentType.ActionRow: {
      const buttons = apiButtonsToStudio(comp.components ?? []);
      return buttons.length > 0 ? { type: "buttons", buttons } : null;
    }
    default:
      return null;
  }
}

export function messageToStudioDocument(message: Message): StudioDocument {
  const resolve = createAttachmentResolver(message);

  if (message.flags.has(MessageFlags.IsComponentsV2)) {
    const doc = emptyDocument("v2");
    const top = message.components.map(
      (c) => c.toJSON() as unknown as LooseComponent,
    );

    const container = top.find((c) => c.type === ComponentType.Container);
    const headerParts: string[] = [];

    if (container) {
      doc.v2.useContainer = true;
      doc.v2.accentColor = toHexColor(container.accent_color) ?? null;
      doc.v2.spoiler = Boolean(container.spoiler);

      const containerIndex = top.indexOf(container);
      for (const c of top.slice(0, containerIndex)) {
        if (c.type === ComponentType.TextDisplay) headerParts.push(c.content ?? "");
      }

      doc.v2.blocks = (container.components ?? [])
        .map((c) => looseToBlock(c, resolve))
        .filter((b): b is StudioV2Block => b !== null);
    } else {
      doc.v2.useContainer = false;
      doc.v2.blocks = top
        .map((c) => looseToBlock(c, resolve))
        .filter((b): b is StudioV2Block => b !== null);
    }

    doc.v2.headerText = headerParts.join("\n");
    return doc;
  }

  const doc = emptyDocument("classic");
  doc.classic.content = message.content ?? "";
  doc.classic.embeds = message.embeds.map((e) => {
    const data = e.toJSON();
    return {
      color: toHexColor(data.color) ?? "",
      authorName: data.author?.name ?? "",
      authorUrl: data.author?.url ?? "",
      authorIcon: resolve(data.author?.icon_url),
      title: data.title ?? "",
      url: data.url ?? "",
      description: data.description ?? "",
      fields: (data.fields ?? []).map((f) => ({
        name: f.name,
        value: f.value,
        inline: Boolean(f.inline),
      })),
      thumbnail: resolve(data.thumbnail?.url),
      image: resolve(data.image?.url),
      footerText: data.footer?.text ?? "",
      footerIcon: resolve(data.footer?.icon_url),
      timestamp: data.timestamp ?? "",
    };
  });

  doc.classic.buttons = message.components.flatMap((row) => {
    const json = row.toJSON() as unknown as LooseComponent;
    return json.type === ComponentType.ActionRow
      ? apiButtonsToStudio(json.components ?? [])
      : [];
  });

  return doc;
}

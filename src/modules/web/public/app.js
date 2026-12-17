(() => {
  const SWATCHES = ["#8fa3ff", "#a78bfa", "#e5e7eb", "#38bdf8", "#fbbf24", "#f43f5e"];

  const state = {
    meta: null,
    selectedGuildId: "",
    selectedChannelId: "",
    selectedForumTags: new Set(),
    editMessageId: "",
    files: [], // [{ name, dataUrl }]
    activeInput: null,
    activePicker: null,
    doc: {
      mode: "classic",
      classic: {
        content: "",
        embeds: [createEmptyEmbed()],
        buttons: [],
      },
      v2: {
        headerText: "",
        useContainer: true,
        accentColor: "#8fa3ff",
        blocks: [
          {
            type: "text",
            content: "## Judul Kartu Delastro\nTulis pengumuman atau informasi kamu di sini ✦",
          },
        ],
      },
    },
  };

  function createEmptyEmbed() {
    return {
      color: "#8fa3ff",
      authorName: "",
      authorUrl: "",
      authorIcon: "",
      title: "",
      url: "",
      description: "",
      fields: [],
      thumbnail: "",
      image: "",
      footerText: "delastro ✦ every star has its own orbit",
      footerIcon: "",
      timestamp: "",
    };
  }

  const $ = (id) => document.getElementById(id);

  function showToast(msg, type = "info", linkUrl = "") {
    const el = $("toast");
    el.className = `toast ${type}`;
    el.innerHTML = escapeHtml(msg) + (linkUrl ? ` — <a href="${escapeAttr(linkUrl)}" target="_blank" style="color:#93c5fd">Buka di Discord ↗</a>` : "");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add("hidden"), 5500);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  }

  function escapeAttr(str) {
    return escapeHtml(str).replaceAll('"', "&quot;");
  }

  function getCurrentGuild() {
    return state.meta?.guilds?.find((g) => g.id === state.selectedGuildId) || null;
  }

  function getCurrentChannel() {
    return getCurrentGuild()?.channels?.find((c) => c.id === state.selectedChannelId) || null;
  }

  function getAllEmojis() {
    const app = state.meta?.appEmojis || [];
    const guild = getCurrentGuild()?.serverEmojis || [];
    return [...app, ...guild];
  }

  /* ---------------------------------------------------------------- */
  /* Track active input for formatting toolbar & pickers              */
  /* ---------------------------------------------------------------- */
  document.addEventListener("focusin", (e) => {
    const t = e.target;
    if (
      (t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && t.type === "text")) &&
      !t.closest(".modal") &&
      t.id !== "picker-search"
    ) {
      state.activeInput = t;
    }
  });

  function insertIntoActiveInput(before, after = "", fallbackPlaceholder = "") {
    const el = state.activeInput || (state.doc.mode === "classic" ? $("classic-content") : $("v2-header"));
    if (!el) return;
    el.focus();
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const selected = el.value.slice(start, end) || fallbackPlaceholder;
    const replacement = `${before}${selected}${after}`;
    el.value = el.value.slice(0, start) + replacement + el.value.slice(end);
    const cursor = start + before.length + selected.length;
    el.setSelectionRange(cursor, cursor);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  /* ---------------------------------------------------------------- */
  /* Load bot metadata (guilds, channels, forums, roles, emojis)      */
  /* ---------------------------------------------------------------- */
  async function loadMeta() {
    try {
      const res = await fetch("/api/meta");
      const data = await res.json();
      state.meta = data;

      if (data.bot) {
        $("bot-status").textContent = `${data.bot.username} • Online (${data.appEmojis.length} Delastro emojis)`;
        $("preview-bot-name").textContent = data.bot.username;
        $("preview-avatar").src = data.bot.avatarUrl;
      } else {
        $("bot-status").textContent = "Bot sedang login...";
      }

      const guildSel = $("guild-select");
      guildSel.innerHTML = "";
      for (const g of data.guilds || []) {
        const opt = document.createElement("option");
        opt.value = g.id;
        opt.textContent = g.name;
        guildSel.appendChild(opt);
      }

      if (!state.selectedGuildId || !data.guilds.some((g) => g.id === state.selectedGuildId)) {
        state.selectedGuildId = data.guilds[0]?.id || "";
      }
      guildSel.value = state.selectedGuildId;
      populateChannels();
      renderPreview();
    } catch (err) {
      $("bot-status").textContent = "Gagal terhubung ke API lokal";
      showToast("Gagal memuat data server dari bot.", "error");
    }
  }

  function populateChannels() {
    const guild = getCurrentGuild();
    const chSel = $("channel-select");
    chSel.innerHTML = "";

    const typeIcon = { text: "#", announcement: "📢", forum: "💬 [Forum]", thread: "🧵 [Thread]" };
    for (const ch of guild?.channels || []) {
      const opt = document.createElement("option");
      opt.value = ch.id;
      const parent = ch.parentName ? ` (${ch.parentName})` : "";
      opt.textContent = `${typeIcon[ch.type] || "#"} ${ch.name}${parent}`;
      chSel.appendChild(opt);
    }

    if (!state.selectedChannelId || !guild?.channels?.some((c) => c.id === state.selectedChannelId)) {
      state.selectedChannelId = guild?.channels?.[0]?.id || "";
    }
    chSel.value = state.selectedChannelId;
    syncForumUI();
  }

  function syncForumUI() {
    const ch = getCurrentChannel();
    const box = $("forum-box");
    const tagsEl = $("forum-tags");

    if (ch && ch.type === "forum") {
      box.classList.remove("hidden");
      tagsEl.innerHTML = "";
      const tags = ch.availableTags || [];
      if (tags.length === 0) {
        tagsEl.innerHTML = '<span class="hint">Forum ini belum memiliki tag.</span>';
      } else {
        for (const tag of tags) {
          const pill = document.createElement("button");
          pill.type = "button";
          pill.className = `tag-pill ${state.selectedForumTags.has(tag.id) ? "active" : ""}`;
          pill.textContent = `${tag.emoji ? `${tag.emoji} ` : ""}${tag.name}`;
          pill.onclick = () => {
            if (state.selectedForumTags.has(tag.id)) {
              state.selectedForumTags.delete(tag.id);
            } else if (state.selectedForumTags.size < 5) {
              state.selectedForumTags.add(tag.id);
            }
            syncForumUI();
            renderPreview();
          };
          tagsEl.appendChild(pill);
        }
      }
      // Forum creates new threads, disable edit mode if active
      if (state.editMessageId) cancelEditMode();
    } else {
      box.classList.add("hidden");
      state.selectedForumTags.clear();
    }
    updateSendButtonLabel();
    renderPreview();
  }

  function updateSendButtonLabel() {
    const ch = getCurrentChannel();
    const btn = $("btn-send");
    if (state.editMessageId) {
      btn.textContent = "💾 Simpan Edit Pesan";
    } else if (ch?.type === "forum") {
      btn.textContent = "💬 Buat Post Forum";
    } else {
      btn.textContent = "🚀 Kirim ke Discord";
    }
  }

  function cancelEditMode() {
    state.editMessageId = "";
    $("edit-banner").classList.add("hidden");
    updateSendButtonLabel();
  }

  /* ---------------------------------------------------------------- */
  /* Attachments helper (upload from PC -> attachment://filename)     */
  /* ---------------------------------------------------------------- */
  function attachFileFromInput(onAttached) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) {
        showToast("Ukuran file maksimal 8 MB.", "error");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const existing = state.files.findIndex((f) => f.name === safeName);
        const item = { name: safeName, dataUrl: String(reader.result) };
        if (existing >= 0) state.files[existing] = item;
        else state.files.push(item);
        renderAttachmentsBar();
        onAttached(`attachment://${safeName}`);
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }

  function resolvePreviewMediaUrl(url) {
    if (!url) return "";
    if (url.startsWith("attachment://")) {
      const name = url.slice("attachment://".length);
      const found = state.files.find((f) => f.name === name);
      return found ? found.dataUrl : "";
    }
    return url;
  }

  function renderAttachmentsBar() {
    const card = $("attachments-card");
    const list = $("attachments-list");
    $("att-count").textContent = String(state.files.length);
    if (state.files.length === 0) {
      card.classList.add("hidden");
      return;
    }
    card.classList.remove("hidden");
    list.innerHTML = "";
    state.files.forEach((f, idx) => {
      const chip = document.createElement("span");
      chip.className = "att-chip";
      chip.innerHTML = `<span>📎 ${escapeHtml(f.name)}</span>`;
      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "btn btn-xs btn-ghost";
      rm.textContent = "✕";
      rm.onclick = () => {
        state.files.splice(idx, 1);
        renderAttachmentsBar();
        renderPreview();
      };
      chip.appendChild(rm);
      list.appendChild(chip);
    });
  }

  /* ---------------------------------------------------------------- */
  /* Render Classic Editor                                            */
  /* ---------------------------------------------------------------- */
  function renderClassicEditor() {
    $("classic-content").value = state.doc.classic.content || "";

    const list = $("embeds-list");
    list.innerHTML = "";

    state.doc.classic.embeds.forEach((emb, idx) => {
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML = `
        <div class="card-head">
          <h3>✨ Embed #${idx + 1}</h3>
          <div class="row-actions">
            <button type="button" class="btn btn-xs btn-ghost" data-dup="${idx}">Duplikat</button>
            <button type="button" class="btn btn-xs btn-danger" data-del="${idx}">Hapus</button>
          </div>
        </div>
        <div class="color-row">
          <span>Warna Garis:</span>
          <input type="color" data-k="color" value="${escapeAttr(emb.color || "#8fa3ff")}" />
          <div class="swatches"></div>
        </div>
        <div class="grid-3">
          <label class="field"><span>Author Name</span><input type="text" data-k="authorName" value="${escapeAttr(emb.authorName || "")}" placeholder="Delastro ✦ Info" /></label>
          <label class="field"><span>Author Icon URL</span><input type="text" data-k="authorIcon" value="${escapeAttr(emb.authorIcon || "")}" placeholder="https://..." /></label>
          <label class="field"><span>Author URL</span><input type="text" data-k="authorUrl" value="${escapeAttr(emb.authorUrl || "")}" placeholder="https://..." /></label>
        </div>
        <div class="grid-2">
          <label class="field"><span>Title</span><input type="text" data-k="title" value="${escapeAttr(emb.title || "")}" placeholder="Judul Embed" /></label>
          <label class="field"><span>Title URL</span><input type="text" data-k="url" value="${escapeAttr(emb.url || "")}" placeholder="https://..." /></label>
        </div>
        <label class="field">
          <span>Description (mendukung Markdown, Role, Channel, Emoji)</span>
          <textarea rows="4" data-k="description" placeholder="Isi embed...">${escapeHtml(emb.description || "")}</textarea>
        </label>
        <div class="field">
          <div class="card-head">
            <span>Fields (${(emb.fields || []).length}/25)</span>
            <button type="button" class="btn btn-xs btn-secondary" data-add-field="${idx}">+ Field</button>
          </div>
          <div class="stack-sm" data-fields-box="${idx}"></div>
        </div>
        <div class="grid-2">
          <label class="field">
            <span>Main Image (URL / Upload)</span>
            <div class="url-upload-row">
              <input type="text" data-k="image" value="${escapeAttr(emb.image || "")}" placeholder="https:// atau upload PC" />
              <button type="button" class="btn btn-xs btn-secondary" data-up="image">📤</button>
            </div>
          </label>
          <label class="field">
            <span>Thumbnail (URL / Upload)</span>
            <div class="url-upload-row">
              <input type="text" data-k="thumbnail" value="${escapeAttr(emb.thumbnail || "")}" placeholder="https:// atau upload PC" />
              <button type="button" class="btn btn-xs btn-secondary" data-up="thumbnail">📤</button>
            </div>
          </label>
        </div>
        <div class="grid-3">
          <label class="field"><span>Footer Text</span><input type="text" data-k="footerText" value="${escapeAttr(emb.footerText || "")}" /></label>
          <label class="field"><span>Footer Icon URL</span><input type="text" data-k="footerIcon" value="${escapeAttr(emb.footerIcon || "")}" /></label>
          <label class="field">
            <span>Timestamp</span>
            <select data-k="timestamp">
              <option value="" ${!emb.timestamp ? "selected" : ""}>Tidak ada</option>
              <option value="now" ${emb.timestamp === "now" ? "selected" : ""}>Saat dikirim (Sekarang)</option>
              ${emb.timestamp && emb.timestamp !== "now" ? `<option value="${escapeAttr(emb.timestamp)}" selected>Custom (${escapeHtml(emb.timestamp.slice(0, 16))})</option>` : ""}
            </select>
          </label>
        </div>
      `;

      // Swatches
      const swBox = card.querySelector(".swatches");
      SWATCHES.forEach((hex) => {
        const s = document.createElement("span");
        s.className = "swatch";
        s.style.background = hex;
        s.onclick = () => {
          emb.color = hex;
          card.querySelector('input[type="color"]').value = hex;
          renderPreview();
        };
        swBox.appendChild(s);
      });

      card.querySelectorAll("[data-k]").forEach((inp) => {
        inp.addEventListener("input", () => {
          emb[inp.dataset.k] = inp.value;
          renderPreview();
        });
      });

      card.querySelectorAll("[data-up]").forEach((btn) => {
        btn.onclick = () => {
          const key = btn.dataset.up;
          attachFileFromInput((attUrl) => {
            emb[key] = attUrl;
            card.querySelector(`[data-k="${key}"]`).value = attUrl;
            renderPreview();
          });
        };
      });

      card.querySelector(`[data-dup="${idx}"]`).onclick = () => {
        state.doc.classic.embeds.splice(idx + 1, 0, JSON.parse(JSON.stringify(emb)));
        renderClassicEditor();
        renderPreview();
      };
      card.querySelector(`[data-del="${idx}"]`).onclick = () => {
        state.doc.classic.embeds.splice(idx, 1);
        renderClassicEditor();
        renderPreview();
      };

      // Fields
      const fBox = card.querySelector(`[data-fields-box="${idx}"]`);
      (emb.fields || []).forEach((f, fIdx) => {
        const row = document.createElement("div");
        row.className = "field-item";
        row.innerHTML = `
          <div class="grid-2">
            <input type="text" data-fk="name" value="${escapeAttr(f.name || "")}" placeholder="Nama Field" />
            <div class="card-head">
              <label class="toggle"><input type="checkbox" data-fk="inline" ${f.inline ? "checked" : ""} /> Inline</label>
              <button type="button" class="btn btn-xs btn-danger">Hapus</button>
            </div>
          </div>
          <textarea rows="2" data-fk="value" placeholder="Isi Field">${escapeHtml(f.value || "")}</textarea>
        `;
        row.querySelector('[data-fk="name"]').oninput = (e) => { f.name = e.target.value; renderPreview(); };
        row.querySelector('[data-fk="value"]').oninput = (e) => { f.value = e.target.value; renderPreview(); };
        row.querySelector('[data-fk="inline"]').onchange = (e) => { f.inline = e.target.checked; renderPreview(); };
        row.querySelector(".btn-danger").onclick = () => { emb.fields.splice(fIdx, 1); renderClassicEditor(); renderPreview(); };
        fBox.appendChild(row);
      });

      card.querySelector(`[data-add-field="${idx}"]`).onclick = () => {
        emb.fields = emb.fields || [];
        emb.fields.push({ name: "", value: "", inline: false });
        renderClassicEditor();
        renderPreview();
      };

      list.appendChild(card);
    });

    // Classic Link Buttons
    renderButtonsEditor($("classic-buttons-list"), state.doc.classic.buttons, () => {
      renderClassicEditor();
      renderPreview();
    });
  }

  function renderButtonsEditor(container, buttonsArr, onChange) {
    container.innerHTML = "";
    if (buttonsArr.length === 0) {
      container.innerHTML = '<span class="hint">Belum ada tombol link.</span>';
      return;
    }
    buttonsArr.forEach((b, idx) => {
      const row = document.createElement("div");
      row.className = "btn-item";
      row.innerHTML = `
        <div class="grid-3">
          <input type="text" data-bk="label" value="${escapeAttr(b.label || "")}" placeholder="Label (misal: Rules)" />
          <input type="text" data-bk="url" value="${escapeAttr(b.url || "")}" placeholder="https://discord.com/channels/..." />
          <div class="url-upload-row">
            <input type="text" data-bk="emoji" value="${escapeAttr(b.emoji || "")}" placeholder="Emoji / <a:nama:id>" />
            <button type="button" class="btn btn-xs btn-danger">✕</button>
          </div>
        </div>
      `;
      row.querySelectorAll("[data-bk]").forEach((inp) => {
        inp.oninput = () => { b[inp.dataset.bk] = inp.value; renderPreview(); };
      });
      row.querySelector(".btn-danger").onclick = () => { buttonsArr.splice(idx, 1); onChange(); };
      container.appendChild(row);
    });
  }

  /* ---------------------------------------------------------------- */
  /* Render Components V2 Editor                                      */
  /* ---------------------------------------------------------------- */
  function renderV2Editor() {
    $("v2-header").value = state.doc.v2.headerText || "";
    $("v2-use-container").checked = state.doc.v2.useContainer !== false;
    $("v2-accent-color").value = state.doc.v2.accentColor || "#8fa3ff";

    const swBox = document.querySelector('[data-target="v2-accent"]');
    swBox.innerHTML = "";
    SWATCHES.forEach((hex) => {
      const s = document.createElement("span");
      s.className = "swatch";
      s.style.background = hex;
      s.onclick = () => {
        state.doc.v2.accentColor = hex;
        $("v2-accent-color").value = hex;
        renderPreview();
      };
      swBox.appendChild(s);
    });

    const list = $("v2-blocks-list");
    list.innerHTML = "";

    const typeTitles = {
      text: "📝 Text Display",
      media: "🖼️ Media Gallery / Banner",
      section: "📰 Section + Thumbnail",
      separator: "➖ Divider / Separator",
      buttons: "🔗 Baris Tombol Link",
    };

    state.doc.v2.blocks.forEach((block, idx) => {
      const wrap = document.createElement("div");
      wrap.className = "card";
      wrap.innerHTML = `
        <div class="card-head">
          <h3>${typeTitles[block.type] || block.type}</h3>
          <div class="row-actions">
            <button type="button" class="btn btn-xs btn-ghost" data-move="-1" ${idx === 0 ? "disabled" : ""}>↑</button>
            <button type="button" class="btn btn-xs btn-ghost" data-move="1" ${idx === state.doc.v2.blocks.length - 1 ? "disabled" : ""}>↓</button>
            <button type="button" class="btn btn-xs btn-danger" data-del-block>Hapus</button>
          </div>
        </div>
        <div class="block-body stack-sm"></div>
      `;

      wrap.querySelectorAll("[data-move]").forEach((btn) => {
        btn.onclick = () => {
          const dir = Number(btn.dataset.move);
          const target = idx + dir;
          const arr = state.doc.v2.blocks;
          [arr[idx], arr[target]] = [arr[target], arr[idx]];
          renderV2Editor();
          renderPreview();
        };
      });
      wrap.querySelector("[data-del-block]").onclick = () => {
        state.doc.v2.blocks.splice(idx, 1);
        renderV2Editor();
        renderPreview();
      };

      const body = wrap.querySelector(".block-body");

      if (block.type === "text") {
        const ta = document.createElement("textarea");
        ta.rows = 4;
        ta.value = block.content || "";
        ta.placeholder = "Tulis teks Markdown (# heading, -# subtext, > quote, role, emoji)...";
        ta.oninput = () => { block.content = ta.value; renderPreview(); };
        body.appendChild(ta);
      } else if (block.type === "section") {
        body.innerHTML = `
          <textarea rows="3" data-sk="content" placeholder="Teks di sisi kiri...">${escapeHtml(block.content || "")}</textarea>
          <div class="url-upload-row">
            <input type="text" data-sk="thumbnailUrl" value="${escapeAttr(block.thumbnailUrl || "")}" placeholder="URL Thumbnail sisi kanan / Upload PC" />
            <button type="button" class="btn btn-xs btn-secondary" data-up-sec>📤 Upload</button>
          </div>
        `;
        body.querySelector('[data-sk="content"]').oninput = (e) => { block.content = e.target.value; renderPreview(); };
        body.querySelector('[data-sk="thumbnailUrl"]').oninput = (e) => { block.thumbnailUrl = e.target.value; renderPreview(); };
        body.querySelector("[data-up-sec]").onclick = () => {
          attachFileFromInput((attUrl) => {
            block.thumbnailUrl = attUrl;
            body.querySelector('[data-sk="thumbnailUrl"]').value = attUrl;
            renderPreview();
          });
        };
      } else if (block.type === "media") {
        block.items = block.items || [];
        block.items.forEach((it, mIdx) => {
          const row = document.createElement("div");
          row.className = "url-upload-row";
          row.innerHTML = `
            <input type="text" value="${escapeAttr(it.url || "")}" placeholder="URL gambar/GIF atau upload dari PC" />
            <button type="button" class="btn btn-xs btn-secondary">📤</button>
            <button type="button" class="btn btn-xs btn-danger">✕</button>
          `;
          const inp = row.querySelector("input");
          inp.oninput = () => { it.url = inp.value; renderPreview(); };
          row.querySelector(".btn-secondary").onclick = () => {
            attachFileFromInput((attUrl) => { it.url = attUrl; inp.value = attUrl; renderPreview(); });
          };
          row.querySelector(".btn-danger").onclick = () => { block.items.splice(mIdx, 1); renderV2Editor(); renderPreview(); };
          body.appendChild(row);
        });
        const addBtn = document.createElement("button");
        addBtn.type = "button";
        addBtn.className = "btn btn-xs btn-secondary";
        addBtn.textContent = "+ Tambah Gambar";
        addBtn.onclick = () => { block.items.push({ url: "" }); renderV2Editor(); };
        body.appendChild(addBtn);
      } else if (block.type === "separator") {
        body.innerHTML = `
          <div class="toggles-row">
            <label class="toggle"><input type="checkbox" data-sep="divider" ${block.divider !== false ? "checked" : ""} /> Tampilkan Garis</label>
            <label class="field" style="width:140px">
              <select data-sep="spacing">
                <option value="small" ${block.spacing !== "large" ? "selected" : ""}>Jarak Kecil</option>
                <option value="large" ${block.spacing === "large" ? "selected" : ""}>Jarak Besar</option>
              </select>
            </label>
          </div>
        `;
        body.querySelector('[data-sep="divider"]').onchange = (e) => { block.divider = e.target.checked; renderPreview(); };
        body.querySelector('[data-sep="spacing"]').onchange = (e) => { block.spacing = e.target.value; renderPreview(); };
      } else if (block.type === "buttons") {
        block.buttons = block.buttons || [];
        const box = document.createElement("div");
        box.className = "stack-sm";
        renderButtonsEditor(box, block.buttons, () => { renderV2Editor(); renderPreview(); });
        body.appendChild(box);
        const addBtn = document.createElement("button");
        addBtn.type = "button";
        addBtn.className = "btn btn-xs btn-secondary";
        addBtn.textContent = "+ Tambah Tombol (maks 5)";
        addBtn.onclick = () => {
          if (block.buttons.length < 5) {
            block.buttons.push({ label: "", url: "", emoji: "" });
            renderV2Editor();
          }
        };
        body.appendChild(addBtn);
      }

      list.appendChild(wrap);
    });
  }

  /* ---------------------------------------------------------------- */
  /* Discord Markdown & Mention Live Renderer                         */
  /* ---------------------------------------------------------------- */
  function renderDiscordMarkdown(raw) {
    if (!raw) return "";
    const guild = getCurrentGuild();
    const rolesById = new Map((guild?.roles || []).map((r) => [r.id, r]));
    const chById = new Map((guild?.channels || []).map((c) => [c.id, c]));

    let text = escapeHtml(raw);

    // Code blocks ```...```
    text = text.replace(/```(?:\w+)?\n?([\s\S]*?)```/g, (_, code) => `<pre>${code}</pre>`);

    // Process line-based Discord syntax (#, ##, ###, -#, >)
    const lines = text.split("\n").map((line) => {
      if (line.startsWith("### ")) return `<h3>${line.slice(4)}</h3>`;
      if (line.startsWith("## ")) return `<h2>${line.slice(3)}</h2>`;
      if (line.startsWith("# ")) return `<h1>${line.slice(2)}</h1>`;
      if (line.startsWith("-# ")) return `<span class="dc-subtext">${line.slice(3)}</span>`;
      if (line.startsWith("&gt; ")) return `<blockquote>${line.slice(5)}</blockquote>`;
      return line;
    });
    text = lines.join("<br/>").replace(/(<\/h[123]>|<\/span>|<\/blockquote>)<br\/>/g, "$1");

    // Inline formatting
    text = text.replace(/`([^`\n]+)`/g, "<code>$1</code>");
    text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank">$1</a>');
    text = text.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    text = text.replace(/__(.+?)__/g, "<u>$1</u>");
    text = text.replace(/~~(.+?)~~/g, "<s>$1</s>");
    text = text.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
    text = text.replace(/\|\|(.+?)\|\|/g, '<span class="dc-spoiler">$1</span>');

    // Custom emojis <a:name:id> & <:name:id>
    text = text.replace(/&lt;(a?):([a-zA-Z0-9_~]+):(\d+)&gt;/g, (_, anim, name, id) => {
      const ext = anim ? "gif" : "png";
      return `<img class="dc-emoji" src="https://cdn.discordapp.com/emojis/${id}.${ext}?size=48" alt=":${name}:" title=":${name}:" />`;
    });

    // Role mentions <@&id>
    text = text.replace(/&lt;@&amp;(\d+)&gt;/g, (_, id) => {
      const role = rolesById.get(id);
      const label = role ? `@${escapeHtml(role.name)}` : `@role-${id.slice(-4)}`;
      const style = role ? `style="color:${role.color};background:${role.color}24"` : "";
      return `<span class="dc-mention" ${style}>${label}</span>`;
    });

    // Channel mentions <#id>
    text = text.replace(/&lt;#(\d+)&gt;/g, (_, id) => {
      const ch = chById.get(id);
      return `<span class="dc-mention">#${escapeHtml(ch ? ch.name : id)}</span>`;
    });

    // Timestamps <t:unix:style>
    text = text.replace(/&lt;t:(\d+)(?::([tTdDfFR]))?&gt;/g, (_, unix, style) => {
      const d = new Date(Number(unix) * 1000);
      const formatted = style === "D" ? d.toLocaleDateString("id-ID", { dateStyle: "long" })
        : style === "t" ? d.toLocaleTimeString("id-ID", { timeStyle: "short" })
        : d.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
      return `<span class="dc-ts">${escapeHtml(formatted)}</span>`;
    });

    return text;
  }

  function renderEmojiHtml(raw) {
    if (!raw) return "";
    const m = /^<(a?):([a-zA-Z0-9_~]+):(\d+)>$/.exec(raw.trim());
    if (m) {
      return `<img src="https://cdn.discordapp.com/emojis/${m[3]}.${m[1] ? "gif" : "png"}?size=48" alt="" />`;
    }
    return `<span>${escapeHtml(raw)}</span>`;
  }

  function renderButtonRowHtml(buttons) {
    const valid = (buttons || []).filter((b) => b.label || b.emoji);
    if (valid.length === 0) return "";
    return `<div class="dc-btn-row">${valid
      .map(
        (b) =>
          `<a class="dc-btn" href="${escapeAttr(b.url || "#")}" target="_blank" rel="noreferrer">${renderEmojiHtml(b.emoji)}<span>${escapeHtml(b.label || "Link")}</span> ↗</a>`,
      )
      .join("")}</div>`;
  }

  function renderPreview() {
    const out = $("preview-output");
    $("preview-mode-badge").textContent =
      state.doc.mode === "v2" ? "Components V2 Card" : "Classic Embed";

    // Forum header preview
    const ch = getCurrentChannel();
    const forumChip = $("preview-forum-chip");
    if (ch?.type === "forum") {
      forumChip.classList.remove("hidden");
      const title = $("forum-title").value.trim() || "(Judul Forum Post)";
      const tagsHtml = Array.from(state.selectedForumTags)
        .map((id) => ch.availableTags?.find((t) => t.id === id))
        .filter(Boolean)
        .map((t) => `<span class="dc-forum-tag">${escapeHtml((t.emoji ? `${t.emoji} ` : "") + t.name)}</span>`)
        .join("");
      forumChip.innerHTML = `<strong>💬 ${escapeHtml(title)}</strong><div>${tagsHtml}</div>`;
    } else {
      forumChip.classList.add("hidden");
    }

    if (state.doc.mode === "classic") {
      let html = "";
      if (state.doc.classic.content) {
        html += `<div class="dc-md">${renderDiscordMarkdown(state.doc.classic.content)}</div>`;
      }

      for (const emb of state.doc.classic.embeds) {
        const thumb = resolvePreviewMediaUrl(emb.thumbnail);
        const img = resolvePreviewMediaUrl(emb.image);
        const authorIcon = resolvePreviewMediaUrl(emb.authorIcon);
        const footerIcon = resolvePreviewMediaUrl(emb.footerIcon);
        const hasBody =
          emb.authorName || emb.title || emb.description || (emb.fields || []).length || thumb || img || emb.footerText;
        if (!hasBody) continue;

        const fieldsHtml = (emb.fields || [])
          .filter((f) => f.name || f.value)
          .map(
            (f) => `<div class="dc-embed-field ${f.inline ? "inline" : ""}">
              <div class="dc-embed-field-name">${renderDiscordMarkdown(f.name)}</div>
              <div class="dc-md">${renderDiscordMarkdown(f.value)}</div>
            </div>`,
          )
          .join("");

        const tsText = emb.timestamp === "now" ? " • Hari ini" : emb.timestamp ? ` • ${emb.timestamp.slice(0, 10)}` : "";

        html += `
          <div class="dc-embed" style="border-left-color:${escapeAttr(emb.color || "#5865f2")}">
            <div>
              ${emb.authorName ? `<div class="dc-embed-author">${authorIcon ? `<img src="${escapeAttr(authorIcon)}" />` : ""}<span>${escapeHtml(emb.authorName)}</span></div>` : ""}
              ${emb.title ? `<div class="dc-embed-title">${escapeHtml(emb.title)}</div>` : ""}
              ${emb.description ? `<div class="dc-md">${renderDiscordMarkdown(emb.description)}</div>` : ""}
              ${fieldsHtml ? `<div class="dc-embed-fields">${fieldsHtml}</div>` : ""}
            </div>
            ${thumb ? `<img class="dc-embed-thumb" src="${escapeAttr(thumb)}" />` : ""}
            ${img ? `<img class="dc-embed-img" src="${escapeAttr(img)}" />` : ""}
            ${emb.footerText || tsText ? `<div class="dc-embed-footer">${footerIcon ? `<img src="${escapeAttr(footerIcon)}" />` : ""}<span>${escapeHtml(emb.footerText || "")}${escapeHtml(tsText)}</span></div>` : ""}
          </div>
        `;
      }

      html += renderButtonRowHtml(state.doc.classic.buttons);
      out.innerHTML = html || '<span class="hint">Mulai ketik untuk melihat live preview...</span>';
      return;
    }

    // Components V2 Preview
    let html = "";
    if (state.doc.v2.headerText) {
      html += `<div class="dc-md">${renderDiscordMarkdown(state.doc.v2.headerText)}</div>`;
    }

    const innerHtml = state.doc.v2.blocks
      .map((b) => {
        if (b.type === "text" && b.content) {
          return `<div class="dc-md">${renderDiscordMarkdown(b.content)}</div>`;
        }
        if (b.type === "section" && b.content) {
          const thumb = resolvePreviewMediaUrl(b.thumbnailUrl);
          return `<div class="dc-v2-section"><div class="dc-md">${renderDiscordMarkdown(b.content)}</div>${thumb ? `<img src="${escapeAttr(thumb)}" />` : ""}</div>`;
        }
        if (b.type === "media") {
          const imgs = (b.items || []).map((it) => resolvePreviewMediaUrl(it.url)).filter(Boolean);
          if (imgs.length === 0) return "";
          return `<div class="dc-v2-gallery ${imgs.length > 1 ? "cols-2" : ""}">${imgs.map((u) => `<img src="${escapeAttr(u)}" />`).join("")}</div>`;
        }
        if (b.type === "separator") {
          return b.divider !== false ? `<hr class="dc-v2-sep ${b.spacing === "large" ? "large" : ""}" />` : '<div style="height:8px"></div>';
        }
        if (b.type === "buttons") {
          return renderButtonRowHtml(b.buttons);
        }
        return "";
      })
      .join("");

    if (innerHtml) {
      if (state.doc.v2.useContainer !== false) {
        html += `<div class="dc-v2-container" style="border-left-color:${escapeAttr(state.doc.v2.accentColor || "#8fa3ff")}">${innerHtml}</div>`;
      } else {
        html += innerHtml;
      }
    }

    out.innerHTML = html || '<span class="hint">Tambahkan blok Components V2 untuk melihat preview...</span>';
  }

  /* ---------------------------------------------------------------- */
  /* Formatting Toolbar & Live Pickers (Role, Channel, Emoji, Time)   */
  /* ---------------------------------------------------------------- */
  const FORMAT_MAP = {
    bold: ["**", "**", "teks tebal"],
    italic: ["*", "*", "teks miring"],
    underline: ["__", "__", "garis bawah"],
    strike: ["~~", "~~", "coret"],
    code: ["`", "`", "kode"],
    codeblock: ["```\n", "\n```", "kode"],
    quote: ["> ", "", "kutipan"],
    spoiler: ["||", "||", "rahasia"],
    h1: ["# ", "", "Judul Besar"],
    h2: ["## ", "", "Subjudul"],
    h3: ["### ", "", "Judul Kecil"],
    subtext: ["-# ", "", "catatan kecil"],
    link: ["[", "](https://)", "teks link"],
  };

  $("format-toolbar").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-fmt]");
    if (!btn) return;
    const spec = FORMAT_MAP[btn.dataset.fmt];
    if (spec) insertIntoActiveInput(spec[0], spec[1], spec[2]);
  });

  function openPicker(kind) {
    if (state.activePicker === kind) {
      closePicker();
      return;
    }
    state.activePicker = kind;
    $("picker-popover").classList.remove("hidden");
    $("picker-search").value = "";
    $("picker-search").focus();
    renderPickerItems("");
  }

  function closePicker() {
    state.activePicker = null;
    $("picker-popover").classList.add("hidden");
  }

  function renderPickerItems(query) {
    const list = $("picker-list");
    list.innerHTML = "";
    const q = query.trim().toLowerCase();
    const guild = getCurrentGuild();

    if (state.activePicker === "role") {
      const roles = (guild?.roles || []).filter((r) => r.name.toLowerCase().includes(q));
      if (roles.length === 0) {
        list.innerHTML = '<span class="hint">Role tidak ditemukan.</span>';
        return;
      }
      for (const r of roles) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "pick-item";
        b.innerHTML = `<span class="role-dot" style="background:${r.color}"></span><span>@${escapeHtml(r.name)}</span>`;
        b.onclick = () => { insertIntoActiveInput(`<@&${r.id}>`); closePicker(); };
        list.appendChild(b);
      }
      return;
    }

    if (state.activePicker === "channel") {
      const channels = (guild?.channels || []).filter((c) => c.name.toLowerCase().includes(q));
      for (const c of channels) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "pick-item";
        b.textContent = `#${c.name}`;
        b.onclick = () => { insertIntoActiveInput(`<#${c.id}>`); closePicker(); };
        list.appendChild(b);
      }
      return;
    }

    if (state.activePicker === "emoji") {
      const emojis = getAllEmojis().filter((e) => e.name.toLowerCase().includes(q));
      if (emojis.length === 0) {
        list.innerHTML = '<span class="hint">Belum ada custom emoji tersinkron.</span>';
        return;
      }
      for (const e of emojis) {
        const token = `<${e.animated ? "a" : ""}:${e.name}:${e.id}>`;
        const b = document.createElement("button");
        b.type = "button";
        b.className = "pick-item";
        b.innerHTML = `<img src="${escapeAttr(e.url)}" /><span>:${escapeHtml(e.name)}:</span>`;
        b.onclick = () => { insertIntoActiveInput(token); closePicker(); };
        list.appendChild(b);
      }
    }
  }

  /* ---------------------------------------------------------------- */
  /* Import / Export JSON (Discohook & Studio format)                 */
  /* ---------------------------------------------------------------- */
  function exportCurrentJson() {
    if (state.doc.mode === "classic") {
      const embeds = state.doc.classic.embeds.map((e) => {
        const o = {};
        if (e.color) o.color = parseInt(e.color.replace("#", ""), 16);
        if (e.authorName) o.author = { name: e.authorName, ...(e.authorIcon ? { icon_url: e.authorIcon } : {}), ...(e.authorUrl ? { url: e.authorUrl } : {}) };
        if (e.title) o.title = e.title;
        if (e.url) o.url = e.url;
        if (e.description) o.description = e.description;
        if (e.fields?.length) o.fields = e.fields.filter((f) => f.name || f.value);
        if (e.thumbnail) o.thumbnail = { url: e.thumbnail };
        if (e.image) o.image = { url: e.image };
        if (e.footerText) o.footer = { text: e.footerText, ...(e.footerIcon ? { icon_url: e.footerIcon } : {}) };
        if (e.timestamp === "now") o.timestamp = new Date().toISOString();
        else if (e.timestamp) o.timestamp = e.timestamp;
        return o;
      });
      return JSON.stringify({ content: state.doc.classic.content || null, embeds }, null, 2);
    }
    return JSON.stringify(state.doc, null, 2);
  }

  function importJsonString(raw) {
    const parsed = JSON.parse(raw);

    // Native Delastro Studio document
    if (parsed && (parsed.mode === "classic" || parsed.mode === "v2") && (parsed.classic || parsed.v2)) {
      state.doc = parsed;
      setMode(state.doc.mode);
      renderClassicEditor();
      renderV2Editor();
      renderPreview();
      return;
    }

    // Discohook / Discord Webhook JSON ({ content, embeds, components } or { messages: [{ data: ... }] })
    const payload = Array.isArray(parsed?.messages) ? parsed.messages[0]?.data || parsed.messages[0] : parsed;
    if (!payload || typeof payload !== "object") {
      throw new Error("Struktur JSON tidak dikenali.");
    }

    state.doc.mode = "classic";
    state.doc.classic.content = typeof payload.content === "string" ? payload.content : "";
    state.doc.classic.embeds = Array.isArray(payload.embeds)
      ? payload.embeds.map((e) => ({
          color: typeof e.color === "number" ? `#${e.color.toString(16).padStart(6, "0")}` : (e.color || "#8fa3ff"),
          authorName: e.author?.name || "",
          authorUrl: e.author?.url || "",
          authorIcon: e.author?.icon_url || "",
          title: e.title || "",
          url: e.url || "",
          description: e.description || "",
          fields: Array.isArray(e.fields) ? e.fields.map((f) => ({ name: f.name || "", value: f.value || "", inline: Boolean(f.inline) })) : [],
          thumbnail: e.thumbnail?.url || "",
          image: e.image?.url || "",
          footerText: e.footer?.text || "",
          footerIcon: e.footer?.icon_url || "",
          timestamp: e.timestamp || "",
        }))
      : [createEmptyEmbed()];

    setMode("classic");
    renderClassicEditor();
    renderPreview();
  }

  /* ---------------------------------------------------------------- */
  /* Mode Switching & Templates                                       */
  /* ---------------------------------------------------------------- */
  function setMode(mode) {
    state.doc.mode = mode;
    document.querySelectorAll(".tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.mode === mode);
    });
    $("classic-editor").classList.toggle("hidden", mode !== "classic");
    $("v2-editor").classList.toggle("hidden", mode !== "v2");
    renderPreview();
  }

  async function refreshTemplatesList() {
    const res = await fetch("/api/templates");
    const data = await res.json();
    const box = $("templates-list");
    box.innerHTML = "";
    if (!data.templates?.length) {
      box.innerHTML = '<span class="hint">Belum ada template tersimpan.</span>';
      return;
    }
    for (const tpl of data.templates) {
      const row = document.createElement("div");
      row.className = "tpl-row";
      row.innerHTML = `
        <div>
          <strong>${escapeHtml(tpl.name)}</strong>
          <div class="hint">${tpl.document.mode === "v2" ? "Components V2" : "Classic Embed"} • ${escapeHtml(tpl.savedAt.slice(0, 10))}</div>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-xs btn-secondary">Muat</button>
          <button type="button" class="btn btn-xs btn-danger">Hapus</button>
        </div>
      `;
      row.querySelector(".btn-secondary").onclick = () => {
        state.doc = JSON.parse(JSON.stringify(tpl.document));
        setMode(state.doc.mode);
        renderClassicEditor();
        renderV2Editor();
        renderPreview();
        $("modal-templates").classList.add("hidden");
        showToast(`Template "${tpl.name}" dimuat.`, "success");
      };
      row.querySelector(".btn-danger").onclick = async () => {
        await fetch(`/api/templates?name=${encodeURIComponent(tpl.name)}`, { method: "DELETE" });
        await refreshTemplatesList();
      };
      box.appendChild(row);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Wire Events                                                      */
  /* ---------------------------------------------------------------- */
  $("guild-select").onchange = (e) => {
    state.selectedGuildId = e.target.value;
    state.selectedChannelId = "";
    populateChannels();
  };
  $("channel-select").onchange = (e) => {
    state.selectedChannelId = e.target.value;
    syncForumUI();
  };
  $("forum-title").oninput = () => renderPreview();
  $("btn-refresh-meta").onclick = () => loadMeta();
  $("btn-cancel-edit").onclick = () => cancelEditMode();

  document.querySelectorAll(".tab").forEach((tab) => {
    tab.onclick = () => setMode(tab.dataset.mode);
  });

  $("classic-content").oninput = (e) => { state.doc.classic.content = e.target.value; renderPreview(); };
  $("btn-add-embed").onclick = () => { state.doc.classic.embeds.push(createEmptyEmbed()); renderClassicEditor(); renderPreview(); };
  $("btn-add-classic-btn").onclick = () => { state.doc.classic.buttons.push({ label: "", url: "", emoji: "" }); renderClassicEditor(); };

  $("v2-header").oninput = (e) => { state.doc.v2.headerText = e.target.value; renderPreview(); };
  $("v2-use-container").onchange = (e) => { state.doc.v2.useContainer = e.target.checked; renderPreview(); };
  $("v2-accent-color").oninput = (e) => { state.doc.v2.accentColor = e.target.value; renderPreview(); };

  document.querySelectorAll("[data-add-block]").forEach((btn) => {
    btn.onclick = () => {
      const type = btn.dataset.addBlock;
      if (type === "text") state.doc.v2.blocks.push({ type: "text", content: "" });
      if (type === "media") state.doc.v2.blocks.push({ type: "media", items: [{ url: "" }] });
      if (type === "section") state.doc.v2.blocks.push({ type: "section", content: "", thumbnailUrl: "" });
      if (type === "separator") state.doc.v2.blocks.push({ type: "separator", divider: true, spacing: "small" });
      if (type === "buttons") state.doc.v2.blocks.push({ type: "buttons", buttons: [{ label: "", url: "", emoji: "" }] });
      renderV2Editor();
      renderPreview();
    };
  });

  $("btn-clear-atts").onclick = () => { state.files = []; renderAttachmentsBar(); renderPreview(); };

  // Pickers
  $("btn-pick-role").onclick = () => openPicker("role");
  $("btn-pick-channel").onclick = () => openPicker("channel");
  $("btn-pick-emoji").onclick = () => openPicker("emoji");
  $("btn-close-picker").onclick = () => closePicker();
  $("picker-search").oninput = (e) => renderPickerItems(e.target.value);

  $("btn-pick-time").onclick = () => {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    $("ts-datetime").value = now.toISOString().slice(0, 16);
    $("modal-time").classList.remove("hidden");
  };
  $("btn-insert-ts").onclick = () => {
    const val = $("ts-datetime").value;
    if (!val) return;
    const unix = Math.floor(new Date(val).getTime() / 1000);
    const style = $("ts-style").value;
    insertIntoActiveInput(`<t:${unix}:${style}>`);
    $("modal-time").classList.add("hidden");
  };

  // JSON modal
  $("btn-json").onclick = () => {
    $("json-textarea").value = exportCurrentJson();
    $("modal-json").classList.remove("hidden");
  };
  $("btn-copy-json").onclick = async () => {
    await navigator.clipboard.writeText($("json-textarea").value);
    showToast("JSON berhasil disalin!", "success");
  };
  $("btn-download-json").onclick = () => {
    const blob = new Blob([$("json-textarea").value], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "delastro-embed.json";
    a.click();
  };
  $("json-file-input").onchange = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    f.text().then((txt) => { $("json-textarea").value = txt; });
  };
  $("btn-apply-json").onclick = () => {
    try {
      importJsonString($("json-textarea").value);
      $("modal-json").classList.add("hidden");
      showToast("JSON berhasil diimpor ke editor!", "success");
    } catch (err) {
      showToast(`JSON tidak valid: ${err.message}`, "error");
    }
  };

  // Templates modal
  $("btn-templates").onclick = async () => {
    $("modal-templates").classList.remove("hidden");
    await refreshTemplatesList();
  };
  $("btn-save-template").onclick = async () => {
    const name = $("template-name-input").value.trim();
    if (!name) return showToast("Isi nama template terlebih dahulu.", "error");
    const res = await fetch("/api/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, document: state.doc }),
    });
    const data = await res.json();
    if (!data.ok) return showToast(data.error || "Gagal menyimpan.", "error");
    $("template-name-input").value = "";
    await refreshTemplatesList();
    showToast(`Template "${name}" tersimpan!`, "success");
  };

  // Load existing message modal
  $("btn-load-msg").onclick = () => $("modal-load-msg").classList.remove("hidden");
  $("btn-fetch-msg").onclick = async () => {
    const messageLink = $("load-msg-link").value.trim();
    const messageId = $("load-msg-id").value.trim();
    const res = await fetch("/api/fetch-message", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        channelId: state.selectedChannelId,
        messageId,
        messageLink,
      }),
    });
    const data = await res.json();
    if (!data.ok) return showToast(data.error || "Gagal memuat pesan.", "error");

    state.doc = data.document;
    if (data.guildId) state.selectedGuildId = data.guildId;
    populateChannels();
    if (data.channelId) {
      state.selectedChannelId = data.channelId;
      $("channel-select").value = data.channelId;
      syncForumUI();
    }
    if (data.isBotAuthor) {
      state.editMessageId = data.messageId;
      $("edit-msg-id").textContent = data.messageId;
      $("edit-banner").classList.remove("hidden");
    } else {
      cancelEditMode();
      showToast("Pesan dimuat sebagai duplikat (bukan milik bot sehingga akan dikirim baru).", "info");
    }
    setMode(state.doc.mode);
    renderClassicEditor();
    renderV2Editor();
    renderPreview();
    updateSendButtonLabel();
    $("modal-load-msg").classList.add("hidden");
    showToast("Pesan berhasil dimuat ke editor!", "success");
  };

  // Close modals
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.onclick = () => btn.closest(".modal").classList.add("hidden");
  });

  // SEND TO DISCORD
  $("btn-send").onclick = async () => {
    const btn = $("btn-send");
    btn.disabled = true;
    try {
      const res = await fetch("/api/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guildId: state.selectedGuildId,
          channelId: state.selectedChannelId,
          editMessageId: state.editMessageId || undefined,
          forumTitle: $("forum-title").value.trim() || undefined,
          forumTagIds: Array.from(state.selectedForumTags),
          allowRoleMentions: $("opt-allow-roles").checked,
          allowEveryone: $("opt-allow-everyone").checked,
          pinMessage: $("opt-pin").checked,
          document: state.doc,
          files: state.files,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        showToast(data.error || "Gagal mengirim pesan.", "error");
        return;
      }
      const msgMap = {
        sent: "Pesan berhasil dikirim ke Discord!",
        edited: "Pesan berhasil diperbarui!",
        forum_created: "Post Forum baru berhasil dibuat!",
      };
      showToast(msgMap[data.action] || "Berhasil!", "success", data.url);
    } catch (err) {
      showToast(`Gagal mengirim: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
    }
  };

  // Initial render
  renderClassicEditor();
  renderV2Editor();
  loadMeta();
})();

# delastro Discord Bot

Bot Discord multi-fungsi untuk server **delastro**, dibangun dengan TypeScript, Node.js, dan `discord.js` menggunakan arsitektur **Core + Feature Modules**.

## Arsitektur Proyek

```text
src/
├── index.ts                          # Bootstrap & graceful shutdown (SIGINT/SIGTERM)
├── config/
│   └── env.ts                        # Validasi & parsing konfigurasi environment
├── core/                             # Framework inti bot (independen dari fitur)
│   ├── client.ts                     # DelastroBot: loader modul, intent aggregation, lifecycle
│   ├── types.ts                      # Kontrak tipe: BotModule, SlashCommand, BotEvent, BotContext
│   ├── storage.ts                    # Persistent JSON key-value store (atomic write, per modul)
│   ├── interaction-router.ts         # Router slash command + guard + error handling terpusat
│   ├── command-sync.ts               # Smart auto-sync slash commands (hash diffing + anti-duplikat)
│   └── logger.ts                     # Scoped structured logger
├── shared/                           # Helper lintas modul
│   ├── constants.ts                  # Warna & konstanta brand delastro
│   └── embeds.ts                     # Factory embed standar (base, success, info, error)
└── modules/                          # Setiap fitur berdiri sendiri di sini
    ├── index.ts                      # Registry modul aktif (tambah / nonaktifkan modul di sini)
    ├── core/                         # Modul utilitas inti (/ping, /modules)
    │   ├── index.ts
    │   └── commands/
    │       ├── ping.command.ts
    │       └── modules.command.ts
    └── welcome/                      # Modul welcome message
        ├── index.ts
        ├── welcome.store.ts          # Persistensi konfigurasi welcome per server (data/welcome.json)
        ├── welcome.service.ts        # Business logic welcome message
        ├── events/
        │   └── guild-member-add.event.ts
        └── commands/
            └── welcome.command.ts    # /welcome (set-channel, status, reset, test)
```

## Slash Commands Tersedia
- `/ping` — Cek status bot, latensi WebSocket, jumlah modul aktif & total commands.
- `/modules` *(Manage Server)* — Lihat daftar modul yang sedang aktif.
- `/welcome set-channel <channel>` *(Manage Server)* — Atur channel tujuan pesan welcome untuk server ini (tersimpan permanen di `data/welcome.json`).
- `/welcome status` *(Manage Server)* — Cek channel welcome yang aktif dan sumber konfigurasinya.
- `/welcome reset` *(Manage Server)* — Hapus pengaturan channel custom server ini.
- `/welcome test` *(Manage Server)* — Kirim simulasi pesan welcome menggunakan profilmu.

## Sistem Auto-Sync Slash Commands
- Setiap startup (`ClientReady`), bot menghitung **SHA-256 hash** dari seluruh definisi slash command dan menyimpannya di `data/.command-sync.json`.
- Jika kamu menambah, mengubah, atau menghapus command lalu bot restart, slash command **otomatis ter-sync secara instan** ke server.
- Jika definisi command tidak berubah, bot **melewati API sync** supaya aman dari rate limit Discord.
- Saat bot masuk ke server baru (`GuildCreate`), slash command otomatis disinkronkan ke server tersebut.
- Bot otomatis membersihkan command lama saat berpindah scope (`guild` ↔ `global`) supaya tidak terjadi command duplikat.

## Cara Setup & Menjalankan

1. **Discord Developer Portal**
   - Buat aplikasi baru di https://discord.com/developers/applications.
   - Masuk ke tab **Bot** → aktifkan **SERVER MEMBERS INTENT** *(dibutuhkan modul `welcome`)*.
   - Salin token bot.

2. **Invite Bot**
   - Buka **OAuth2 → URL Generator** → centang scope `bot` & `applications.commands`.
   - Centang permission minimal: `View Channels`, `Send Messages`, `Embed Links`.

3. **Konfigurasi `.env`**
   ```powershell
   Copy-Item .env.example .env
   ```
   Cukup isi `DISCORD_TOKEN` — sisanya opsional! Channel welcome bisa langsung diatur dari Discord pakai `/welcome set-channel`.

4. **Jalankan Bot**
   ```powershell
   npm run dev        # Development (watch mode + auto-sync)
   npm run typecheck  # Cek tipe TypeScript
   npm run build      # Compile ke dist/
   npm start          # Jalankan hasil build
   ```

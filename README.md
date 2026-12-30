# FadhillahGPT

Antarmuka chat AI yang berjalan sepenuhnya di browser. Anda membawa endpoint dan API key sendiri (penyedia apa pun yang kompatibel dengan format OpenAI), dan aplikasi ini menangani percakapan, streaming, riwayat, serta pengaturan model tanpa server perantara.

Tidak ada akun, tidak ada backend, tidak ada `.env`. Untuk penyedia yang tidak mengirim header CORS, tersedia proxy serverless opsional (`api/proxy.ts`).

## Fitur

- **Konfigurasi API dari UI** — isi endpoint (mis. `https://api.openai.com/v1`), API key dengan tombol tampil/sembunyi, lalu uji koneksi.
- **Deteksi model otomatis** lewat `GET /models`; jika endpoint tidak menyediakan daftar model, isi nama model secara manual dan aplikasi tetap bisa dipakai.
- **Streaming** token demi token (SSE), dengan fallback otomatis ke balasan JSON biasa bila penyedia tidak melakukan streaming.
- **Markdown** lengkap dengan GFM (tabel, daftar tugas, tautan otomatis) dan penyorotan sintaks kode.
- **Salin kode** per blok dan **salin jawaban** utuh.
- **Stop generating**, **regenerate**, dan tombol **Kirim** yang berganti menjadi **Stop** saat jawaban sedang dibuat.
- **Riwayat percakapan** di sidebar, dikelompokkan per tanggal (Hari ini, Kemarin, 7 hari terakhir, Lebih lama).
- **Dialog pengaturan** dan konfirmasi hapus memakai `<dialog>` native, dapat ditutup dengan Escape, dan mengembalikan fokus ke pemicu.
- **Tema terang minimalis** ("warm bone + forest ink"), responsif penuh untuk desktop, tablet, dan ponsel.
- **Aksesibilitas**: skip link, fokus keyboard terlihat, atribut ARIA pada elemen interaktif, dan dukungan `prefers-reduced-motion`.

## Menjalankan

```bash
npm install
npm run dev
```

Buka alamat yang ditampilkan Vite, klik **Atur endpoint & API key**, lalu isi:

| Kolom | Contoh |
| --- | --- |
| API Endpoint | `https://api.openai.com/v1` |
| API Key | kunci dari penyedia Anda |
| Model | dipilih otomatis dari daftar, atau isi manual |

## Keamanan API key

- API key **hanya disimpan di browser** dan dikirim langsung dari browser ke endpoint yang Anda tentukan. Tidak ada server FadhillahGPT yang melihat atau menyimpannya.
- Secara default kunci disimpan di `sessionStorage`, artinya hilang saat tab ditutup.
- Kunci baru disimpan di `localStorage` jika Anda mencentang **"Simpan API key di perangkat ini"** di dialog pengaturan.
- Endpoint, nama model, dan preferensi lainnya disimpan di `localStorage`; daftar model di-cache per endpoint di `sessionStorage`.
- Pesan error disaring agar API key tidak pernah muncul di layar, di log, atau di riwayat Git.
- Repository ini tidak memuat `.env`, environment variable, atau secret apa pun.

> Jika aplikasi dibuka dari host yang tidak dipercaya (mis. komputer bersama), biarkan opsi "Simpan API key di perangkat ini" tidak tercentang.

## Catatan CORS dan mode proxy

Karena permintaan dikirim langsung dari browser, penyedia API harus mengizinkan permintaan lintas-origin (CORS) dari alamat tempat aplikasi dibuka. Sebagian besar penyedia populer (OpenAI, DeepSeek, OpenRouter, Groq, dsb.) sudah mengizinkannya.

Bila penyedia tidak mengirim header CORS (misalnya `xrouter.rfnintern.biz.id`), centang **"Gunakan proxy untuk endpoint tanpa CORS"** di dialog pengaturan. Permintaan lalu dikirim ke fungsi serverless `api/proxy` di situs ini, yang meneruskannya ke endpoint tujuan dan mengalirkan balasan (termasuk SSE) kembali ke browser.

- Host yang diizinkan ditetapkan di `api/proxy.ts` (`ALLOWED_HOSTS`, saat ini hanya `xrouter.rfnintern.biz.id`). Host lain ditolak dengan HTTP 400, sehingga fungsi ini bukan proxy terbuka.
- Hanya `GET` dan `POST` ke `https`, body dibatasi 2 MB, redirect tidak diikuti.
- **Konsekuensi privasi:** saat mode proxy aktif, API key melewati server Vercel terlebih dahulu. Fungsi proxy tidak menyimpan, tidak mencatat, dan tidak meneruskan header lain selain `Authorization`, `Content-Type`, dan `Accept`. Nonaktif secara default.
- Di server pengembangan lokal (`npm run dev` / `npm run preview`), plugin Vite memasang handler yang sama sehingga mode proxy bisa diuji tanpa deploy; hanya di sana loopback `http://127.0.0.1` diizinkan.

## Scripts

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Server pengembangan Vite |
| `npm run build` | Type-check (`tsc -b`) lalu build produksi |
| `npm run preview` | Menyajikan hasil build produksi |
| `npm run lint` | Lint dengan oxlint |
| `npm test` | Unit test Vitest (jsdom) |
| `npm run test:watch` | Unit test dalam mode watch |
| `npm run test:e2e` | Build lalu jalankan Playwright dengan mock server OpenAI-compatible lokal |

Untuk menjalankan E2E pertama kali:

```bash
npx playwright install chromium
npm run test:e2e
```

## Struktur

```
api/
  proxy.ts      Fungsi serverless opsional untuk endpoint tanpa CORS (allowlist host)
src/
  lib/          api.ts (fetch, SSE, error), storage.ts, utils.ts
  hooks/        useApiConfig, useChat, useModalDialog, useMediaQuery
  components/   Sidebar, TopBar, ChatView, MessageItem, MarkdownContent,
                CodeBlock, Composer, EmptyState, SettingsDialog, ConfirmDialog, Toast
  App.tsx       orkestrasi state & dialog
e2e/            pengujian browser dengan server tiruan
```

## Batasan

- Tidak ada login, sinkronisasi antar perangkat, atau penyimpanan di server. Riwayat hidup di `localStorage` browser yang Anda pakai.
- Tidak ada unggah berkas, gambar, atau suara. Ini antarmuka teks.
- Aplikasi tidak melakukan deployment otomatis; build `dist/` dapat disajikan oleh host statis apa pun.

## Lisensi

Belum ditetapkan.

# TokenWise — Smart AI Request Optimizer

**TokenWise** adalah platform **Intelligent AI Request Gateway & Optimization Workbench** untuk mengoptimalkan penggunaan API AI (khususnya Anthropic / Claude API serta agen coding seperti **Claude Code di VS Code**).

TokenWise tidak hanya memantau penggunaan token, tetapi juga secara aktif:
- Melindungi kuota **Rolling Window Request** (contoh: **500 request per 5 jam**).
- Menyimpan dan melayani ulang request identik lewat **Intelligent Request Cache** (`0` upstream token & `0` kuota terpakai saat *Cache Hit*).
- Mengoptimalkan prompt sebelum dikirim lewat **Smart Prompt Optimizer** tanpa mengubah instruksi penting atau blok kode.
- Mengelola percakapan panjang dengan **Context Manager** berbasis persetujuan pengguna (*pin* instruksi penting & ringkas pesan lama).
- Mencatat seluruh telemetry, biaya USD aktual vs *avoided cost*, dan audit payload ke **PostgreSQL**.

---

## Prasyarat

Pastikan perangkat Anda sudah memiliki:
- **Node.js 20+** (direkomendasikan v22+) dan **npm**
- **Docker Desktop** (untuk menjalankan PostgreSQL lokal dengan 1 perintah) — atau instance **PostgreSQL 16** eksternal
- **API Key Anthropic** atau URL & API Key dari provider yang kompatibel dengan format Anthropic Messages API (`/v1/messages`)

---

## Panduan Instalasi (Dari Nol Setelah Clone)

### 1. Clone Repository & Install Dependensi
```bash
git clone https://github.com/pinaaa23/Token-Wise.git
cd Token-Wise
npm install
```

### 2. Siapkan File Environment (`.env`)
Jalankan perintah berikut untuk membuat file `.env` secara otomatis dari `.env.example` beserta `TOKENWISE_ENCRYPTION_KEY` acak (32-byte hex untuk enkripsi AES-256-GCM):

```bash
npm run setup:env
```

Isi default `.env`:
```env
DATABASE_URL="postgresql://tokenwise:tokenwise_dev_password@localhost:5432/tokenwise?schema=public"
TOKENWISE_ENCRYPTION_KEY="<otomatis-diisi-32-byte-hex>"
```

> Jika Anda menggunakan **PostgreSQL eksternal** (tidak memakai Docker), ubah `DATABASE_URL` di `.env` agar mengarah ke database PostgreSQL Anda.

### 3. Jalankan PostgreSQL & Inisialisasi Database
Pastikan **Docker Desktop** sudah menyala, lalu jalankan:

```bash
docker compose up -d
npm run db:generate
npm run db:setup
```

Perintah di atas akan:
1. Menjalankan container PostgreSQL 16 (`tokenwise-postgres`) di port `5432`.
2. Menghasilkan Prisma Client.
3. Membuat seluruh tabel database (`prisma db push`) dan mengisi katalog tarif model Claude serta pengaturan cache awal (`prisma/seed.ts`).

*(Opsional: jika Anda ingin membuat folder riwayat migrasi SQL lokal, Anda bisa menjalankan `npm run db:migrate`.)*

### 4. Jalankan TokenWise
Mode development:
```bash
npm run dev
```

Atau mode production:
```bash
npm run build
npm run start
```

Buka browser dan akses: **`http://localhost:3000`**

---

## Panduan Pemakaian Pertama Kali

### Langkah 1 — Tambahkan API Provider (`/providers`)
1. Buka menu **API Providers** (`http://localhost:3000/providers`).
2. Klik **Tambah Provider**.
3. Isi konfigurasi provider Anda:
   - **Nama Provider:** mis. `Claude Primary`
   - **Tipe Provider:** `Anthropic Official` atau `Anthropic Compatible`
   - **API Base URL:** `https://api.anthropic.com` (atau URL proxy kompatibel Anda)
   - **API Key:** masukkan API Key Anda *(akan dienkripsi AES-256-GCM di server dan tidak pernah dikirim kembali ke browser)*
   - **Rolling Window Request Limit:** mis. `500`
   - **Durasi Rolling Window (Jam):** mis. `5` (untuk kuota 500 request / 5 jam)
4. Klik **Simpan Provider**, lalu klik **Test Connection** untuk memastikan koneksi berhasil.

### Langkah 2 — Jalankan Request di AI Workbench (`/workbench`)
1. Buka **AI Workbench** (`http://localhost:3000/workbench`).
2. Pilih **Provider**, **Model**, dan (opsional) **Context Thread**.
3. Klik **Optimize Prompt** untuk melihat pratinjau penghematan token (duplikasi instruksi & kata pengisi akan dirapikan sementara blok kode & constraint tetap dilindungi), lalu klik **Apply Optimized** bila sesuai.
4. Klik **Execute Request**.
5. Coba kirim prompt deterministik yang sama sekali lagi: respons akan dilayani sebagai **CACHE HIT** (`0` token upstream, `0` kuota terpakai). Centang **Force Fresh** jika ingin memaksa request baru ke API.

### Langkah 3 — Kelola Cache, Optimizer, & Konteks
- **Prompt Optimizer (`/optimizer`):** Analisis prompt secara mandiri dengan *line diff viewer* sebelum digunakan di project lain.
- **Request Cache (`/cache`):** Atur **Default TTL (detik)**, **Max Cacheable Temperature**, aktifkan/nonaktifkan **Bypass Real-Time Intent** (otomatis melewati cache untuk kata seperti *hari ini*, *sekarang*, *latest*, *live*), tambah kata kunci bypass kustom, atau klik **Clear Expired** / **Clear All Cache**.
- **Context Manager (`/context`):** Buat thread percakapan, **Pin** instruksi penting agar tidak pernah terpotong, deteksi blok konteks yang duplikat, lalu klik **Analyze & Propose Trim** untuk meninjau dan menyetujui ringkasan sebelum konteks dipangkas.

### Langkah 4 — Pantau Riwayat & Analitik (`/`, `/history`, `/analytics`)
- **Dashboard (`/`):** Menampilkan total API requests, input/output tokens, estimasi biaya USD, cache hit rate, total tokens saved, grafik timeline, perbandingan *Before vs After Optimization*, serta sisa kuota *rolling window* setiap provider.
- **Request History (`/history`):** Pencarian, filter status (`api_success`, `cache_hit`, `quota_blocked`, `rate_limited`, `error`), dan **Detail Inspector** untuk memeriksa payload request & respons lengkap.
- **Usage Analytics (`/analytics`):** Statistik harian, rekap bulanan, breakdown per model, serta *avoided cost*.

---

## Menghubungkan ke Claude Code (VS Code) & Klien Eksternal

TokenWise menyediakan endpoint gateway yang kompatibel dengan Anthropic Messages API:
- `POST /v1/messages` dan `POST /api/v1/messages` (mendukung JSON & **SSE streaming `stream: true`** serta `tools`, `tool_use`, `tool_result`)
- `POST /v1/messages/count_tokens` dan `POST /api/v1/messages/count_tokens`

### Menjalankan Claude Code via TokenWise

Atur environment variable `ANTHROPIC_BASE_URL` sebelum menjalankan Claude Code atau pada konfigurasi terminal VS Code Anda:

**Windows (PowerShell):**
```powershell
$env:ANTHROPIC_BASE_URL="http://localhost:3000"
```

**Windows (CMD):**
```cmd
set ANTHROPIC_BASE_URL=http://localhost:3000
```

**macOS / Linux (bash / zsh):**
```bash
export ANTHROPIC_BASE_URL="http://localhost:3000"
```

### Header Opsional untuk Klien API
- `x-tokenwise-provider-id: <provider-uuid>` — memilih provider tertentu jika Anda menyimpan lebih dari satu provider aktif.
- `x-tokenwise-force-fresh: true` — melewati cache untuk request tersebut.

> **Catatan:** Integrasi `ANTHROPIC_BASE_URL` bekerja penuh jika Claude Code / klien Anda terhubung menggunakan API Key atau proxy yang kompatibel dengan endpoint `/v1/messages`. Untuk request yang membawa `tools` agentic, TokenWise otomatis melewati *response cache* (`tools_present`) agar tidak menghasilkan jawaban basi terhadap file workspace, namun tetap melakukan *in-flight deduplication*, pencatatan telemetry, dan perlindungan kuota `500 req / 5 jam`.

---

## Daftar Perintah NPM

| Perintah | Fungsi |
| :--- | :--- |
| `npm run dev` | Menjalankan development server Next.js (`http://localhost:3000`) |
| `npm run build` | Build aplikasi untuk mode produksi |
| `npm run start` | Menjalankan hasil build produksi |
| `npm run setup:env` | Membuat `.env` otomatis dengan kunci enkripsi acak 32-byte |
| `npm run db:generate` | Generate Prisma Client dari `prisma/schema.prisma` |
| `npm run db:setup` | Push skema ke PostgreSQL dan jalankan seed data awal |
| `npm run db:migrate` | Membuat & menerapkan migrasi Prisma formal |
| `npm run db:seed` | Menjalankan seed tarif model & pengaturan cache default |
| `npm test` | Menjalankan seluruh unit test (Vitest) |
| `npm run lint` | Menjalankan pemeriksaan ESLint |

---

## Troubleshooting

- **Status Topbar menampilkan `DB Offline (Run Docker)`:**
  Pastikan Docker Desktop sudah berjalan, lalu jalankan `docker compose up -d`, `npm run db:setup`, dan refresh halaman.
- **Error `TOKENWISE_ENCRYPTION_KEY must be a 64-character hex string`:**
  Jalankan `npm run setup:env` atau pastikan nilai `TOKENWISE_ENCRYPTION_KEY` di `.env` berisi 64 karakter hex valid.
- **Mendapat error `429 rolling_window_quota_exhausted`:**
  Kuota request upstream dalam jendela waktu Anda (mis. 500 request / 5 jam) telah tercapai. Buka `/providers` untuk melihat waktu pemulihan slot tertua (`nextSlotRecoveryAt`). Request non-tool yang sudah ada di cache tetap dapat dilayani tanpa mengurangi kuota.
- **Health Check Endpoint:**
  Buka `GET http://localhost:3000/api/health` untuk memeriksa status enkripsi dan koneksi PostgreSQL.

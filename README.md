# TokenWise — Smart AI Request Optimizer

Platform **Intelligent AI Request Gateway & Optimization Workbench** untuk mengoptimalkan penggunaan API AI (khususnya Anthropic / Claude API & agen seperti Claude Code di VS Code) — lengkap dengan **Rolling Window Request Quota Guard (mis. 500 req / 5 jam)**, **Intelligent Request Cache**, **Smart Prompt Optimizer**, **Context Manager**, **Request History**, dan **Usage Analytics**.

---

## Fitur Utama

- **Dashboard & Usage Analytics (`/`, `/analytics`):** Total API requests, input/output tokens, estimasi biaya USD, cache hit rate, penghematan token aktual, grafik harian/bulanan, serta perbandingan *Before vs After Optimization*.
- **AI Workbench (`/workbench`):** Composer terintegrasi untuk menguji Context Thread + Smart Prompt Optimizer + Intelligent Cache sebelum request dikirim.
- **Smart Prompt Optimizer (`/optimizer`):** Deduplikasi instruksi, reduksi filler basa-basi (EN/ID), proteksi blok kode & constraint wajib, dengan diff viewer dan estimasi penghematan token.
- **Intelligent Request Cache (`/cache`):** Canonical SHA-256 caching dengan TTL expiration, auto-bypass untuk query real-time / temperature tinggi / `tools`, serta kontrol clear cache.
- **Context Manager (`/context`):** Deteksi konteks berulang, pin/protect instruksi kritis, dan proposal pemangkasan/ringkasan dengan persetujuan pengguna.
- **API Providers (`/providers`):** Enkripsi API Key AES-256-GCM server-side, **Test Connection** nyata, dan pelacakan kuota rolling window (`500 req / 5 jam`).
- **Claude Code Compatible Gateway (`/v1/messages` & `/v1/messages/count_tokens`):** Mendukung SSE streaming (`stream: true`), `tools`, `tool_use`, `tool_result`, serta in-flight request deduplication.

---

## Cara Mengaktifkan Setelah Clone dari GitHub

Prasyarat: **Node.js 20+** (disarankan v22+) dan **Docker Desktop** (atau PostgreSQL 16 eksternal).

### 1. Install dependensi & siapkan `.env`
```bash
npm install
npm run setup:env
```
> `npm run setup:env` otomatis menyalin `.env.example` ke `.env` dan menghasilkan `TOKENWISE_ENCRYPTION_KEY` acak (32-byte hex). Jika memakai PostgreSQL eksternal (bukan Docker), ubah `DATABASE_URL` di `.env`.

### 2. Jalankan PostgreSQL & sinkronkan skema database
```bash
docker compose up -d
npm run db:generate
npm run db:setup
```
*(Jika ingin membuat file migrasi formal di lokal, jalankan `npm run db:migrate` alih-alih `db:push`.)*

### 3. Jalankan aplikasi
```bash
npm run dev
```
Buka `http://localhost:3000`, lalu masuk ke `/providers` untuk menambahkan API Key provider dan mengatur kuota rolling window (mis. `500` request per `5` jam).

---

## Menghubungkan ke Claude Code (VS Code)

Atur environment variable `ANTHROPIC_BASE_URL` ke server TokenWise:

**Windows (PowerShell):**
```powershell
$env:ANTHROPIC_BASE_URL="http://localhost:3000"
```

**macOS / Linux (bash/zsh):**
```bash
export ANTHROPIC_BASE_URL="http://localhost:3000"
```

TokenWise mendukung baik `http://localhost:3000` (`/v1/messages`) maupun `http://localhost:3000/api` (`/api/v1/messages`).

---

## Verifikasi & Testing

```bash
npm test       # Unit tests (Vitest)
npm run lint   # ESLint
npm run build  # Production build
```

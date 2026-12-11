# PROJECT HANDOVER — Website & SIM HIMATIFA UMSURA

> **Jenis dokumen:** Technical Project Handover (hasil audit repository)
> **Tanggal audit:** 2026-12-09
> **Commit yang diaudit:** `04eb09f` (`fix:bug deploy chatbot`) pada branch `main`, working tree bersih
> **Remote:** `origin` → `github.com/HIMATIFA/himatifa`
> **Pembaruan 2026-12-10:** temuan audit ini sudah ditindaklanjuti di branch `security/enterprise-hardening`. Lihat **[§0](#0-pembaruan-pasca-hardening-2026-12-10)** untuk status terkini, beserta [`SECURITY.md`](SECURITY.md) dan [`docs/SECURITY_RUNBOOK.md`](docs/SECURITY_RUNBOOK.md). Bagian lain mencerminkan kondisi **saat audit**, kecuali yang berlabel **[DIPERBARUI]**.
> **Metode:** audit statis terhadap source code, konfigurasi, dependency, dan riwayat Git. Tidak ada kode yang dijalankan, tidak ada koneksi ke database/Supabase production, tidak ada pemanggilan layanan eksternal.

### Konvensi penandaan

| Label | Arti |
|---|---|
| **[FAKTA]** | Terbukti langsung dari file di repository (path disebutkan). |
| **[TEMUAN]** | Kesimpulan audit yang ditarik dari beberapa fakta. |
| **[INFERENSI]** | Dugaan kuat, tetapi tidak dapat dibuktikan dari repository saja. |
| **[BELUM TERVERIFIKASI]** | Memerlukan akses ke Supabase Dashboard, environment production, atau pengujian runtime. |
| **[REKOMENDASI]** / **[PLANNED]** / **[PROPOSED]** | Saran atau rancangan, **bukan** kondisi saat ini. |

> ⚠️ **Keterbatasan terbesar audit ini:** repository **tidak berisi schema database, migration, RLS policy, maupun definisi storage bucket** (folder `supabase/` hanya berisi `config.toml`). Seluruh dokumentasi database di bawah ini **direkonstruksi dari query di source code**, bukan dari schema aktual. *(Sudah ditangani: skema kini direkonstruksi menjadi migration di `supabase/migrations/`; lihat §0.)*

---

## Daftar Isi

0. [Pembaruan Pasca-Hardening (2026-12-10)](#0-pembaruan-pasca-hardening-2026-12-10)
1. [Project Overview](#1-project-overview)
2. [Project Background & Business Context](#2-project-background--business-context)
3. [Project Scope](#3-project-scope)
4. [Technical Stack](#4-technical-stack)
5. [System Architecture](#5-system-architecture)
6. [Feature Inventory](#6-feature-inventory)
7. [Page & Route Inventory](#7-page--route-inventory)
8. [Codebase Structure](#8-codebase-structure)
9. [Database Documentation](#9-database-documentation)
10. [API Documentation](#10-api-documentation)
11. [Authentication & Authorization](#11-authentication--authorization)
12. [External Integrations](#12-external-integrations)
13. [Development Progress](#13-development-progress)
14. [Remaining Tasks](#14-remaining-tasks)
15. [Risk Assessment](#15-risk-assessment)
16. [UML & System Diagrams](#16-uml--system-diagrams)
17. [Environment Setup](#17-environment-setup)
18. [Development Workflow](#18-development-workflow)
19. [Testing & Verification](#19-testing--verification)
20. [Deployment Guide](#20-deployment-guide)
21. [Technical Debt & Known Limitations](#21-technical-debt--known-limitations)
22. [Recommended Development Roadmap](#22-recommended-development-roadmap)
23. [Handover Checklist](#23-handover-checklist)

---

## 0. Pembaruan Pasca-Hardening (2026-12-10)

> **[DIPERBARUI]** Ringkasan tindak lanjut audit di branch `security/enterprise-hardening`. Langkah rilis ke produksi ada di [`docs/SECURITY_RUNBOOK.md`](docs/SECURITY_RUNBOOK.md); kebijakan & arsitektur keamanan ada di [`SECURITY.md`](SECURITY.md).

### 0.1 Status risiko (§15)

| Risiko | Status | Implementasi |
|---|---|---|
| R1 Otorisasi server | ✅ Ditangani | <ul><li>`proxy.ts` di root me-refresh sesi dan menggerbangi dashboard.</li><li>`requireStaff`/`requireRole` dipanggil di setiap layout segmen (`lib/auth/staff.ts`).</li><li>Role hanya dibaca dari `profiles`; fallback `user_metadata` dihapus.</li><li>RLS ditulis ulang dengan prinsip *deny-by-default*.</li></ul> |
| R2 Integritas pesanan | ✅ Ditangani | `createOrderAction` → RPC `create_ekraf_order`. Harga, total, biaya admin, dan stok dihitung trigger dari `ekraf_products`. |
| R3 Paparan PII | ✅ Ditangani | <ul><li>Data aspirasi publik lewat RPC tanpa nama/NIM.</li><li>Pesanan dilacak dengan token acak di fragmen URL dan dicocokkan *exact* di server; PII dimasking.</li><li>Bucket `sekum-arsip` privat + signed URL.</li><li>Grant per kolom, misalnya `bph_members.nim` tidak terbaca anon.</li></ul> |
| R4 Schema tidak diversikan | ✅ Ditangani | 7 migration idempoten di `supabase/migrations/` beserta 97 test database/RLS (PGlite). Karena migration direkonstruksi dari kode, **wajib gladi di staging** dulu. |
| R5 Chatbot | ✅ Ditangani | Same-origin check, validasi zod, batas body 64 KB, rate limit per IP + kuota harian global, timeout 20 detik, guardrail prompt. Riwayat chat dari browser tidak pernah diberi role `model`, sehingga balasan CS palsu tidak bisa dipakai untuk prompt injection (temuan CodeQL `js/system-prompt-injection`). |
| R6 Rate limit login | ✅ Ditangani | Rate limit di database (key IP/email di-HMAC), lockout progresif per akun & IP, ditambah TOTP MFA. |
| R7 Build error disembunyikan | ✅ Ditangani | `ignoreBuildErrors` dihapus; `tsc`, ESLint, test, dan build berjalan di CI. |
| R8 Signup terbuka | ⚠️ **Perlu aksi di Dashboard** | `config.toml` lokal sudah mematikan signup; di produksi harus dimatikan manual (runbook §4.1). |
| R9 Kode bentrok | ✅ Ditangani | Kode acak CSPRNG (Crockford base32) + constraint UNIQUE + pencocokan exact. |
| R10 Stok | ✅ Ditangani | Trigger `ekraf_orders_apply_stock`. |
| R11 Upload tanpa validasi server | ✅ Ditangani | Batas ukuran & MIME per bucket + policy per role. Bukti bayar divalidasi *magic bytes* di server. |
| R12 Fitur palsu | ✅ Ditangani | <ul><li>Form kontak → `contact_messages` + inbox `/admin/pesan`.</li><li>Upload bukti bayar berfungsi sungguhan.</li><li>Halaman `/presensi/[code]` tersedia.</li><li>Pendaftaran agenda di `/events` tersimpan ke database (kuota, cegah NIM ganda) dan bisa dikelola admin.</li></ul> |
| R13 Maintenance overlay | ⏳ Tetap | Masih berupa overlay di klien, dipakai sebagai pemberitahuan (bukan kontrol akses). |
| R14 Data hard-coded | ⚠️ Sebagian | Kontak, alamat, jam pelayanan, dan media sosial (footer & `/contact`) kini dari Admin → Pengaturan (`site_settings.site_profile`). Rekening, WA admin Ekraf, dan FAQ masih di kode. |
| R15 Cookie sesi | ℹ️ Disengaja | Sesi berakhir saat browser ditutup; didokumentasikan di `lib/supabase/config.ts`. |
| R16 Maintainability | ⏳ Tetap | File besar belum dipecah. |
| R17 Artefak repo | ✅ Ditangani | `.idea/` dan `tsconfig.tsbuildinfo` dikeluarkan dari Git; SRS di-rename menjadi `.docx`. |
| R18 Test & CI | ✅ Ditangani | 199 test (102 unit + 97 database/RLS) ditambah uji E2E browser lokal; workflow CI & Security. |

### 0.2 Status pekerjaan tertunda (§13.2)

| # | Pekerjaan | Status |
|---|---|---|
| 1 | Payment gateway | ⚠️ Sebagian: **QRIS dinamis** (nominal otomatis dari total pesanan di database, dibangkitkan server dari QRIS HIMATIFA, `lib/payments/`). Konfirmasi tetap manual (bukti bayar + cek admin) karena belum ada API PJP/aggregator. |
| 2 | Hardening chatbot | ✅ (R5) |
| 3–6 | Pengisian data (foto pengurus, kas, surat, produk) | Tugas operasional pengurus. Katalog statis hanya untuk tampilan; produk tanpa ID database tidak bisa dipesan. |
| 7 | RBAC server-side | ✅ (R1) |
| 8 | Schema/RLS/storage ke migration | ✅ (R4) |
| 9 | Check-in presensi | ✅ `/presensi/[code]` + RPC `presensi_checkin` |
| 10 | Form kontak | ✅ |
| 11 | Pencatat `page_views` & `views` berita | ✅ `/api/track` + RPC `track_page_view` (tanpa cookie, hormati DNT/GPC); `views` berita naik sekali per pengunjung per 12 jam; dashboard memakai RPC `get_site_analytics`. |
| 12 | `events` vs `agenda` | ✅ Overview & analytics membaca `agenda`. |
| 13 | Media library & kategori | ✅ Media Library di bucket Storage `media`; kategori di tabel `content_categories` (rename otomatis merambat ke berita/agenda). |
| 14 | Simpan pengaturan umum/sosial | ✅ Profil situs, media sosial, dan sakelar pendaftaran acara tersimpan di `site_settings` dan dipakai footer/kontak/events. Tab Branding hanya informasi (logo diganti lewat file di `public/`). |
| 15 | Link `#` & gambar showcase | ⏳ Konten: `showcase-1..3.jpg` belum ada, UI menampilkan placeholder. |
| 16 | Badge sidebar | ✅ Angka hard-coded dihapus; badge pesan kontak dihitung dari data nyata (realtime). |
| 17 | Stok/`sales_count` | ✅ (R10) |
| 18 | `ignoreBuildErrors` | ✅ (R7) |
| 19 | Test otomatis | ✅ (R18) |
| 20 | Dokumentasi deploy & `.env.example` | ✅ Runbook, `.env.example`, `README.md`, `SECURITY.md` |

### 0.3 Tambahan di luar daftar audit

- **Header & CSP:** CSP berbasis nonce + header keamanan lengkap; laporan pelanggaran ke `/api/csp-report`.
- **MFA:** TOTP yang dapat diwajibkan untuk seluruh staf, dengan halaman `/login/mfa` dan `/login/mfa/setup`.
- **Audit log:** append-only, dengan viewer di `/admin/audit`.
- **Inbox pesan kontak:** `/admin/pesan` (realtime).
- **Ekspor data:** escape *CSV formula injection* di semua ekspor CSV.
- **SEO:**
  - Halaman detail berita `/news/[slug]` dengan SSR, metadata, dan JSON-LD `NewsArticle`.
  - Daftar berita di-render di server.
  - Sitemap memuat berita (ISR 1 jam).
  - URL eksternal berita hanya http(s).
- **Aset:** foto BPI dari ±32 MB menjadi < 100 KB (WebP); `bg.webp` dikompres.
- **Dependency:**
  - Next.js 16.3.3 → 16.4.6 (menambal CVE kritis, termasuk RCE).
  - Lockfile di-refresh dalam range semver.
  - `pnpm audit` 0 temuan.
  - `shadcn` dipindah ke devDependencies.
- **Halaman error:** detail teknis tidak tampil di produksi (hanya Digest ID).
- **Supply chain:** CI (typecheck, lint, test, build), Security (gitleaks, audit dependency, CodeQL), dan Dependabot; semua GitHub Actions di-pin ke commit SHA.

### 0.4 Masih perlu aksi manusia (produksi)

1. Backup dan gladi migrasi di staging, lalu jalankan `supabase db push` (runbook §3).
2. Isi env Vercel: `SUPABASE_SECRET_KEY`, `RATE_LIMIT_SECRET`, dan lainnya (runbook §3.3).
3. Di Dashboard Supabase: matikan signup, atur kebijakan password, aktifkan TOTP, dan cek bucket privat (runbook §4.1).
4. Di GitHub: aktifkan branch protection + required checks, dan *private vulnerability reporting* (runbook §4.3).
5. Seluruh staf mendaftarkan MFA, lalu aktifkan "Wajibkan MFA" (runbook §6.2).
6. Anggap dokumen `sekum-arsip` yang dulu publik sudah terekspos, dan tinjau isinya.
7. Uji QRIS dinamis dengan satu transaksi kecil sungguhan dan pastikan dana masuk ke merchant HIMATIFA (runbook §5.3).
8. Opsional: jadwalkan `purge_page_views()` dan `purge_audit_log()` lewat pg_cron (runbook §8).
9. Kompres `public/oscar.mp4` (±10 MB). Ini belum dikerjakan karena lingkungan pengerjaan tidak memiliki ffmpeg.

### 0.5 Utang teknis yang tersisa

- **Warning ESLint:** 66 warning, tanpa error. Mayoritas `react-hooks/set-state-in-effect` (pola fetch di `useEffect`) dan `@next/next/no-img-element` (karena `images.unoptimized: true`).
- **Fetch di browser:** halaman publik lain (beranda, events, departement, aspirasi) masih mengambil data di browser. Pola SSR dari `/news` bisa diterapkan bertahap.
- **Lainnya:** R13, R14, R16, dan butir ⏳ di §0.2.

---

## 1. Project Overview

| Atribut | Nilai | Sumber |
|---|---|---|
| Nama produk | Website Resmi HIMATIFA UMSURA + "SIM HIMATIFA" (dashboard internal) | `app/layout.tsx`, `app/(dashboard)/layout.tsx` |
| Organisasi | HIMATIFA — Himpunan Mahasiswa (Teknik) Informatika, Universitas Muhammadiyah Surabaya (UMSURA) | `app/layout.tsx`, `app/api/cs-chat/route.ts` |
| Domain produksi (dikonfigurasi di kode) | `https://himatifa.or.id` | `app/layout.tsx` (`metadataBase`), `app/sitemap.ts`, `app/robots.ts` |
| Nama package | `my-project` v0.1.0 (nama default, belum diganti) | `package.json` |
| Tipe aplikasi | Monolit Next.js (App Router) full-stack; backend utama = Supabase (BaaS) diakses langsung dari browser | seluruh `app/` |
| Ukuran kode sumber | ±24.250 baris di `app/`, `components/`, `lib/` (77 file) | hitungan `wc -l` |
| Riwayat Git | 52 commit, 2026-09-25 s.d. 2026-12-08, satu branch (`main`) | `git log` |

**Ringkasan [TEMUAN]:** sistem terdiri dari tiga bagian besar dalam satu aplikasi Next.js:

1. **Portal publik** — profil organisasi, departemen & pengurus, agenda, berita, kontak, layanan akademik, aspirasi mahasiswa, showcase karya.
2. **Ekraf Store** — toko produk digital (akun premium), merchandise, dan jasa IT milik Departemen Ekonomi Kreatif; checkout manual (transfer/QRIS statis) + CS chatbot berbasis Google Gemini.
3. **Dashboard internal (SIM)** — panel per-role: `admin`, `sekum` (Sekretaris Umum), `bendum` (Bendahara Umum), `adminekraf`.

---

## 2. Project Background & Business Context

**[FAKTA]** Konteks organisasi diambil dari isi kode:

- Organisasi memiliki **5 departemen**: PSDM, MEDKOMINFO, EKRAF, KEPSOS, DEPLU (`app/(public)/departement/page.tsx`), plus BPH Inti (Ketua, Wakil, Sekretaris, Bendahara — `app/data.ts`).
- Sekretariat berada di **Gedung F Lt. 3** (`app/api/cs-chat/route.ts`; commit `99e2455` mengganti "Gedung G" → "F").
- Branding resmi menggunakan singkatan **UMSURA** (commit `8f36063`, `99e2455`).

**Kebutuhan bisnis yang dilayani [TEMUAN]:**

| Stakeholder | Kebutuhan | Modul |
|---|---|---|
| Mahasiswa / publik | Informasi organisasi, agenda, berita | Portal publik |
| Mahasiswa | Menyampaikan aspirasi (bisa anonim) dan melihat tanggapan | `/aspirasi` |
| Pembeli (mahasiswa) | Membeli akun premium/merchandise/jasa IT | Ekraf Store |
| Sekretaris Umum | Arsip surat (PDF), LPJ, notulensi rapat, presensi pengurus | `/sekum/*` |
| Bendahara Umum | Pencatatan kas masuk/keluar & grafik | `/bendum/kas` |
| Admin Ekraf | Kelola produk, stok, pesanan, laporan penjualan | `/adminekraf` |
| Kepala Departemen Medkominfo | Berita (menyetujui naskah staf), agenda, kategori, media, aspirasi, pesan kontak, analitik, media sosial | `/admin/berita` dst., `/medkom/*` |
| Staf Medkominfo | Menulis berita (Draft / Menunggu Review), unggah media | `/admin/berita`, `/admin/media` |
| Admin (Ketua Himpunan) | Seluruh modul + struktur BPH, pengaturan, maintenance, audit log | `/admin/*` |

**Dokumen pendukung di repository [FAKTA]:**

| File | Kondisi |
|---|---|
| `Product Requirement Document.docx` | Dokumen Word (tidak diaudit isinya — format biner). |
| `rancangan arsitektur web.docx` | Dokumen Word (tidak diaudit isinya). |
| `Software Requirements Specification.md` | ⚠️ **Sebenarnya file Word (.docx) yang diberi ekstensi `.md`** (`file` → "Microsoft Word 2007+"). Tidak bisa dibaca sebagai Markdown. Ganti ekstensinya menjadi `.docx` untuk membukanya. |
| `design.md` | Design system (palet warna, token, tipografi) — valid dan berguna untuk konsistensi UI. |

Tidak ditemukan `README.md`.

---

## 3. Project Scope

### In-scope (ada di kode)

- Portal publik 9 halaman + Ekraf Store 4 halaman + login.
- Dashboard 16 halaman untuk 4 role.
- 1 API route (`POST /api/cs-chat`), 2 Server Action (`loginAction`, `logoutAction`).
- Integrasi: Supabase (Auth, Postgres, Storage, Realtime), Google Gemini, Vercel Analytics.
- SEO: metadata per halaman, `sitemap.xml`, `robots.txt`, JSON-LD, verifikasi Google Search Console.

### Out-of-scope / belum ada di kode

- Payment gateway (Midtrans/Xendit/dsb.) — **tidak ada**.
- Halaman check-in presensi untuk pengurus (`/presensi/[code]`) — **direferensikan oleh QR tetapi tidak ada**.
- Manajemen user/role dari aplikasi (registrasi, reset password, invite) — **tidak ada**; akun dikelola langsung di Supabase.
- Pengiriman email/WhatsApp otomatis — **tidak ada** (hanya link `wa.me`).
- Pencatatan `page_views` (analytics internal) — **tidak ada penulis data**.
- Automated test, CI/CD pipeline, linting script — **tidak ada**.

---

## 4. Technical Stack

Versi diambil dari `package.json` (range semver). Versi terpasang aktual ada di `pnpm-lock.yaml`.

### 4.1 Programming Language

| Teknologi | Versi | Kegunaan | Lokasi |
|---|---|---|---|
| TypeScript | `5.7.3` | Bahasa utama seluruh aplikasi | `app/**`, `components/**`, `lib/**`; `tsconfig.json` (`strict: true`, alias `@/*` → `./*`) |
| CSS | — | Styling global & efek grid | `app/globals.css`, `app/feed.css`, `app/(public)/feed.css` |

### 4.2 Frontend & Backend Framework

| Teknologi | Versi | Kegunaan | Lokasi / Modul |
|---|---|---|---|
| Next.js (App Router) | `16.3.3` | Routing, SSR/RSC, Server Actions, Route Handler, Metadata API | seluruh `app/` |
| React / React DOM | `^19` | UI; `useActionState` untuk form login | seluruh komponen |

> **[TEMUAN]** Hampir semua halaman adalah **Client Component** (`'use client'`) yang memanggil Supabase langsung dari browser. Logika server hanya ada di `app/actions/auth.ts`, `app/api/cs-chat/route.ts`, dan `app/(dashboard)/layout.tsx`.

### 4.3 Database, Auth, Storage, Realtime

| Teknologi | Versi | Kegunaan | Lokasi |
|---|---|---|---|
| Supabase (Postgres) | Postgres major 17 (config lokal) | Database seluruh modul | `supabase/config.toml`; query di 25+ file |
| `@supabase/ssr` | `^0.12.7` | `createBrowserClient` (client), `createServerClient` (server, berbasis cookie) | `app/utils/supabase/server.ts`, hampir semua `page.tsx` dashboard & publik |
| `@supabase/supabase-js` | `^2.119.2` | Client anon tanpa sesi di API route chatbot | `app/api/cs-chat/route.ts` |
| Supabase Auth | — | Login email/password | `app/actions/auth.ts` |
| Supabase Storage | — | Bucket `pengurus` (foto), `sekum-arsip` (PDF) | `app/(dashboard)/admin/bph/page.tsx`, `app/(dashboard)/sekum/surat/page.tsx` |
| Supabase Realtime | — | `postgres_changes` untuk auto-refresh | adminekraf, bendum/kas, sekum/*, EkrafStoreClient, orders/[id], Sidebar |

### 4.4 Authentication & Authorization

| Mekanisme | Lokasi | Status |
|---|---|---|
| Supabase Auth password login (Server Action) | `app/actions/auth.ts` | Aktif |
| Rate limit login (in-memory + cookie `himatifa_login_rl`) + honeypot field `website` | `app/actions/auth.ts`, `app/login/page.tsx` | Aktif (dengan keterbatasan, lihat §15) |
| Cek sesi + profil di layout dashboard (server) | `app/(dashboard)/layout.tsx` | Aktif — **hanya autentikasi, tanpa cek role** |
| Middleware RBAC per prefix route | `app/middleware.ts` + `app/utils/supabase/middleware.ts` | ⚠️ **Tidak aktif** (lihat §11) |
| Guard role di sisi klien | 7 halaman (lihat §11) | Aktif sebagian |
| Row Level Security (RLS) | — | **[BELUM TERVERIFIKASI]** — tidak ada di repo |

### 4.5 UI Framework, Styling, Animasi, Ikon

| Teknologi | Versi | Kegunaan | Status pemakaian |
|---|---|---|---|
| Tailwind CSS v4 + `@tailwindcss/postcss` | `^4.3.3` | Utility CSS | Dipakai di semua komponen; `postcss.config.mjs` |
| `tw-animate-css` | `^1.4.0` | Utility animasi | Diimpor di `app/globals.css` |
| shadcn (CLI + config `base-nova`) | `^4.11.0` | Generator komponen | Hanya menghasilkan `components/ui/button.tsx`; **paket `shadcn` sebagai runtime dependency tidak diimpor di kode** |
| `@base-ui/react` | `^1.5.0` | Primitive Button | Hanya `components/ui/button.tsx` — dan **komponen `Button` ini tidak diimpor oleh halaman mana pun** |
| `class-variance-authority`, `clsx`, `tailwind-merge` | — | Variant & merge class | `components/ui/button.tsx`, `lib/utils.ts` (`cn`) |
| `framer-motion` | `^13.4.2` | Animasi halaman | 20+ halaman |
| `lucide-react` | `^1.52.0` | Ikon | Hampir semua halaman |
| `react-icons` | `^5.7.0` | Ikon sosial media | `app/data.ts` |
| `sweetalert2` | `^11.26.26` | Toast CRUD | `app/utils/swal.ts` → dipakai di halaman admin |
| `qrcode.react` | `^4.2.0` | QR Code presensi | `app/(dashboard)/sekum/presensi/page.tsx` |
| Font: Plus Jakarta Sans, Geist Mono | `next/font/google` | Tipografi | `app/layout.tsx` |

### 4.6 State Management

Tidak ada library state global. **[FAKTA]** State dikelola dengan `useState`/`useMemo`/`useEffect` lokal dan **`localStorage`** untuk:

| Key `localStorage` | Kegunaan | File |
|---|---|---|
| `himatifa_cart` | Keranjang Ekraf Store | `EkrafStoreClient.tsx`, `cart/page.tsx`, `checkout/page.tsx` |
| `himatifa_order_<ORD-xxxxxx>` | Salinan pesanan untuk halaman tracking | `checkout/page.tsx`, `orders/[id]/page.tsx` |
| `himatifa_maintenance_settings` | Cache setelan maintenance | `app/utils/maintenance.ts` |
| key lockout login | Menampilkan countdown blokir login | `app/login/page.tsx` |

### 4.7 API, Validation

| Aspek | Kondisi |
|---|---|
| API | 1 Route Handler (`app/api/cs-chat/route.ts`) + Server Actions (`app/actions/auth.ts`). CRUD lainnya langsung via Supabase JS (PostgREST) dari browser. |
| Validasi | **Tidak ada library validasi** (tidak ada Zod/Yup). Validasi manual di klien (cek field kosong, panjang pesan ≥ 15 karakter, tipe PDF & maks 10 MB untuk surat, maks 3 MB foto pengurus). Validasi server-side hanya bergantung pada constraint DB **[BELUM TERVERIFIKASI]**. |

### 4.8 External Services & AI

| Layanan | Paket/Versi | Kegunaan | Lokasi |
|---|---|---|---|
| Google Gemini (Generative AI) | `@google/genai` `^3.7.0` | CS chatbot Ekraf Store | `app/api/cs-chat/route.ts`; model dari env `GEMINI_MODEL`, default `gemini-3.5-flash-lite` |
| Vercel Analytics | `@vercel/analytics` `1.6.1` | Analitik pengunjung (hanya `NODE_ENV=production`) | `app/layout.tsx` |
| Google Search Console | file verifikasi | Verifikasi domain | `public/google7ab815c5520abaee.html` |
| WhatsApp (link `wa.me`) | — | Eskalasi ke admin & konfirmasi pesanan | `orders/[id]/page.tsx`, `contact/page.tsx`, system prompt chatbot |

### 4.9 Payment Integration

**[DIPERBARUI]** **Belum ada payment gateway dengan konfirmasi otomatis.** Pilihan pembayaran:
- Transfer ke rekening SeaBank/DANA (nomor ditulis langsung di kode),
- **QRIS dinamis**: server membangkitkan payload EMVCo dari QRIS statis HIMATIFA (NMID `ID1026574233668`) dengan nominal = total pesanan di database (tag 54, CRC dihitung ulang; `lib/payments/qris.ts`). Gambar `public/qris.png` hanya cadangan bila payload tidak tersedia,
- COD di sekretariat,
- Verifikasi oleh admin ekraf dengan mengubah status pesanan menjadi `Selesai`.

### 4.10 Deployment & Hosting

| Indikasi | Bukti | Status |
|---|---|---|
| Vercel | `@vercel/analytics`, `.vercel/` di `.gitignore` | **[INFERENSI]** |
| Proyek dibuat dari v0 | `.gitignore` berisi file sandbox v0 (`__v0_runtime_loader.js`, dsb.) | **[INFERENSI]** |
| Supabase Cloud | URL Supabase via env | **[INFERENSI]** — nilai tidak dibaca |
| Tidak ada `vercel.json`, Dockerfile, atau CI | — | **[FAKTA]** |

### 4.11 Development Tools

| Tool | Versi | Catatan |
|---|---|---|
| pnpm | `packageManager: pnpm@12.3.4` | `pnpm-lock.yaml`, `pnpm-workspace.yaml` (pengaturan `minimumReleaseAgeExclude`, `allowBuilds`) |
| Supabase CLI | config ada di `supabase/config.toml` | Hanya config lokal, **tanpa migration/seed** (`seed.sql` direferensikan tetapi tidak ada) |
| JetBrains IDE | folder `.idea/` ter-commit | Sebaiknya di-ignore |
| ESLint / Prettier / test runner | — | **Tidak ada** |

### 4.12 Dependency terpasang tetapi tidak/minim dipakai

| Paket | Kondisi |
|---|---|
| `shadcn` | Diimpor 0 kali — merupakan CLI, seharusnya `devDependency` atau dipanggil via `pnpm dlx`. |
| `@base-ui/react`, `class-variance-authority` | Hanya dipakai oleh `components/ui/button.tsx`, yang sendiri tidak dipakai di halaman mana pun. |

---

## 5. System Architecture

### 5.1 Arsitektur keseluruhan [TEMUAN]

Pola yang dipakai adalah **"thick client + BaaS"**: halaman Next.js (mayoritas Client Component) berbicara langsung ke Supabase menggunakan **anon key publik**. Keamanan data karenanya **sepenuhnya bergantung pada RLS dan Storage policy di Supabase**, yang tidak tersimpan di repository.

```mermaid
flowchart LR
    subgraph Browser["Browser (Client Components)"]
        PUB["Portal Publik<br/>(public) & (layanan)"]
        SHOP["Ekraf Store<br/>(shop)"]
        DASH["Dashboard SIM<br/>(dashboard)"]
        LS[("localStorage<br/>cart, order, maintenance")]
    end

    subgraph NextServer["Next.js Server (Vercel - inferensi)"]
        LAYOUT["(dashboard)/layout.tsx<br/>cek sesi + profil"]
        ACT["Server Actions<br/>loginAction / logoutAction"]
        API["Route Handler<br/>POST /api/cs-chat"]
        SEO["sitemap.ts / robots.ts / metadata"]
    end

    subgraph Supabase["Supabase (BaaS)"]
        AUTH["Auth"]
        PG[("Postgres<br/>+ RLS ?")]
        ST[("Storage<br/>pengurus, sekum-arsip")]
        RT["Realtime"]
    end

    GEM["Google Gemini API"]
    VA["Vercel Analytics"]

    PUB -->|"anon key: select/insert"| PG
    SHOP -->|"anon key: select/insert"| PG
    DASH -->|"session JWT: CRUD"| PG
    DASH -->|upload| ST
    DASH -.->|subscribe| RT
    SHOP -.->|subscribe| RT
    SHOP -->|fetch| API
    SHOP <--> LS
    DASH --> LAYOUT
    LAYOUT --> AUTH
    LAYOUT --> PG
    ACT --> AUTH
    ACT --> PG
    API -->|anon: select ekraf_products| PG
    API --> GEM
    Browser --> VA
```

### 5.2 Hubungan frontend–backend

| Jalur | Dipakai oleh | Auth |
|---|---|---|
| Browser → Supabase PostgREST (anon key, tanpa login) | Halaman publik, Ekraf Store, form aspirasi | Peran Postgres `anon` |
| Browser → Supabase PostgREST (anon key + JWT sesi dari cookie) | Seluruh halaman dashboard | Peran Postgres `authenticated` |
| Browser → Server Action | Login/logout | Supabase Auth |
| Browser → Route Handler | CS chatbot | Tidak ada auth |
| Server (RSC layout) → Supabase | Cek sesi dashboard | Cookie sesi |

### 5.3 Alur data

- **Konten publik** (berita, agenda, pengurus) ditulis admin di dashboard → dibaca halaman publik dengan filter status (`Published`, `!= Draft`, `!= Demisioner`).
- **Aspirasi** ditulis publik (anon) → ditanggapi admin → tanggapan berstatus `Selesai` ditampilkan kembali di `/aspirasi`.
- **Ekraf**: produk dikelola admin ekraf → katalog publik (realtime) → keranjang di `localStorage` → checkout menulis `ekraf_orders` (anon) → admin ekraf mengubah status → halaman tracking pembeli ter-update realtime.
- **Maintenance**: admin menyimpan `site_settings.maintenance_config` → `MaintenanceModal` di layout publik membaca dan menampilkan overlay.

### 5.4 Arsitektur database, auth, storage, integrasi

Lihat §9 (Database), §11 (Auth), §12 (Integrasi), dan §16 (Diagram).

---

## 6. Feature Inventory

Definisi status yang digunakan:
- **IMPLEMENTED** — alur end-to-end ada di kode (UI + persistensi). Tetap bergantung pada RLS yang belum terverifikasi.
- **PARTIALLY IMPLEMENTED** — sebagian lapisan ada, tetapi alur bisnis belum lengkap.
- **NOT IMPLEMENTED** — tidak ada logika fungsional (termasuk jika hanya ada mockup UI).
- **NEEDS VERIFICATION** — kode ada, tetapi keberhasilannya bergantung pada hal di luar repo.

| Modul | Fitur | Status | Implementasi | File Terkait | Catatan |
|---|---|---|---|---|---|
| Publik | Beranda (berita & agenda terbaru) | IMPLEMENTED | Query `berita` (Published) & `agenda` (≠ Draft) | `app/(public)/page.tsx`, `app/(public)/HomeClient.tsx` | Statistik (tahun berdiri, 500+ mahasiswa) statis di `app/data.ts` |
| Publik | Profil & sejarah | IMPLEMENTED | Konten statis | `app/(public)/about/page.tsx`, `app/data.ts` | Foto BPI statis di `public/bpi/` |
| Publik | Departemen & daftar pengurus | IMPLEMENTED | Query `bph_members` (≠ Demisioner), dikelompokkan per divisi | `app/(public)/departement/page.tsx` | Avatar default `/default.jpeg` |
| Publik | Agenda kegiatan | IMPLEMENTED | Query `agenda` | `app/(public)/events/page.tsx` | |
| Publik | Berita | IMPLEMENTED | Query `berita` (Published) | `app/(public)/news/page.tsx` | Tidak ada halaman detail `/news/[slug]`; artikel membuka `link` eksternal |
| Publik | Penghitung views berita | NOT IMPLEMENTED | Kolom `views` hanya dibaca | `admin/berita/page.tsx` | Tidak ada kode yang menambah `views` |
| Publik | Form kontak | NOT IMPLEMENTED | `handleSubmit` hanya `setTimeout` lalu menampilkan sukses | `app/(public)/contact/page.tsx` | Pesan **tidak terkirim ke mana pun** |
| Layanan | Layanan akademik | PARTIALLY IMPLEMENTED | Konten statis | `app/(layanan)/akademik/page.tsx`, `app/data.ts` | 8 link masih `href: '#'` |
| Layanan | Aspirasi: kirim (anonim/non-anonim) | IMPLEMENTED | Insert `aspirasi` via anon | `app/(layanan)/aspirasi/page.tsx` | Nomor tiket `ASP-2026-XXXX` (tahun hard-coded, 4 digit acak) |
| Layanan | Aspirasi: tampilkan tanggapan & statistik | IMPLEMENTED | `select('*')` dari `aspirasi` via anon | sama | ⚠️ Mengambil semua kolom termasuk `sender_nim` (lihat §15) |
| Layanan | Showcase karya | PARTIALLY IMPLEMENTED | Data statis `showcaseProjects` | `app/(layanan)/showcase/page.tsx`, `app/data.ts` | Gambar `/showcase-*.jpg` **tidak ada** di `public/`; `link: '#'` |
| Global | SEO (metadata, sitemap, robots, JSON-LD) | IMPLEMENTED | Metadata API Next.js | `app/layout.tsx`, `app/sitemap.ts`, `app/robots.ts`, `*/layout.tsx` | Domain hard-coded `himatifa.or.id` |
| Global | Mode maintenance per halaman/global | IMPLEMENTED | `site_settings` + `localStorage` + overlay klien | `app/utils/maintenance.ts`, `components/layout/MaintenanceModal.tsx`, `admin/pengaturan/page.tsx` | Hanya overlay sisi klien; konten tetap ter-render |
| Global | Halaman 404 & error boundary | IMPLEMENTED | | `app/not-found.tsx`, `app/error.tsx` | |
| Auth | Login email/password + redirect per role | IMPLEMENTED | Server Action | `app/actions/auth.ts`, `app/login/page.tsx` | Role `ekraf` tidak ada di `roleRedirects` → diarahkan ke `/admin` |
| Auth | Proteksi brute-force (3x gagal → blokir 5 menit) | IMPLEMENTED | Map in-memory + cookie httpOnly + delay | `app/actions/auth.ts` | Tidak efektif lintas instance serverless; cookie bisa dihapus penyerang |
| Auth | Logout | IMPLEMENTED | Server Action | `app/actions/auth.ts`, `components/layout/Sidebar.tsx` | |
| Auth | RBAC berbasis middleware | NOT IMPLEMENTED | Kode ada tapi tidak dimuat Next.js | `app/middleware.ts`, `app/utils/supabase/middleware.ts` | Lihat §11 |
| Auth | Guard role di halaman | PARTIALLY IMPLEMENTED | Cek `profiles.role` di klien | 7 halaman (lihat §11.3) | Halaman `/admin/*` selain aspirasi tidak punya cek role |
| Auth | Registrasi / reset password / manajemen user | NOT IMPLEMENTED | — | — | Akun & tabel `profiles` diisi manual di Supabase |
| Admin | Dashboard overview | NEEDS VERIFICATION | Query `berita`, `events`, `bph_members`, `page_views` | `app/(dashboard)/admin/page.tsx` | Tabel **`events`** berbeda dari tabel `agenda` yang dipakai modul agenda; `page_views` tidak pernah diisi |
| Admin | Site analytics | PARTIALLY IMPLEMENTED | Agregasi `page_views` di klien | `app/(dashboard)/admin/analytics/page.tsx` | Tidak ada kode yang menulis `page_views` → grafik kosong |
| Admin | CRUD berita (+ bulk status/delete) | IMPLEMENTED | | `app/(dashboard)/admin/berita/page.tsx` | Gambar hanya via URL; slug unik (menangani error `23505`) |
| Admin | CRUD agenda (+ bulk) | IMPLEMENTED | | `app/(dashboard)/admin/agenda/page.tsx` | |
| Admin | CRUD pengurus/BPH + upload foto | IMPLEMENTED | Storage bucket `pengurus`, maks 3 MB | `app/(dashboard)/admin/bph/page.tsx` | Upload `upsert: true`, URL publik |
| Admin | Kategori modul | NOT IMPLEMENTED | Data statis read-only (`categoriesData`) | `app/(dashboard)/admin/kategori/page.tsx` | Mockup |
| Admin | Media library | NOT IMPLEMENTED | Array statis di `useState` | `app/(dashboard)/admin/media/page.tsx` | Mockup; tidak terhubung Storage |
| Admin | Kelola aspirasi (tanggapi, status, hapus) | IMPLEMENTED | | `app/(dashboard)/admin/aspirasi/page.tsx` | Satu-satunya halaman `/admin/*` dengan guard role |
| Admin | Pengaturan umum, sosial media, sistem | NOT IMPLEMENTED | State lokal, tidak disimpan | `app/(dashboard)/admin/pengaturan/page.tsx` | Hanya bagian maintenance yang tersimpan |
| Sekum | Arsip surat + upload PDF + verifikasi status | IMPLEMENTED | Bucket `sekum-arsip`, PDF ≤ 10 MB | `app/(dashboard)/sekum/surat/page.tsx` | URL publik (`getPublicUrl`) |
| Sekum | LPJ & anggaran (ajukan, ubah status, catatan) | IMPLEMENTED | Tabel `lpj_submissions` | `app/(dashboard)/sekum/lpj/page.tsx` | Tanpa lampiran berkas |
| Sekum | Notulensi rapat | IMPLEMENTED | Tabel `notulensi_rapat` | `app/(dashboard)/sekum/notulensi/page.tsx` | |
| Sekum | Presensi: buat sesi, QR, ekspor CSV | PARTIALLY IMPLEMENTED | `presensi_sessions` + tampil QR | `app/(dashboard)/sekum/presensi/page.tsx` | QR mengarah ke `/presensi/<kode>` yang **tidak ada**; tidak ada kode yang meng-insert `presensi_entries` |
| Bendum | Kas organisasi (CRUD, grafik bulanan, breakdown kategori) | IMPLEMENTED | Tabel `kas_transactions` | `app/(dashboard)/bendum/kas/page.tsx` | |
| Bendum | LPJ bendum | IMPLEMENTED | Redirect ke `/sekum/lpj` | `app/(dashboard)/bendum/lpj/page.tsx` | Role `bendum` akan ditolak guard di `/sekum/lpj` |
| Ekraf | Katalog produk realtime | IMPLEMENTED | `ekraf_products` + Realtime | `app/(shop)/ekrafstore/EkrafStoreClient.tsx` | Jika tabel kosong → **fallback katalog statis** `data.ts` dengan stok palsu 50 |
| Ekraf | Keranjang | IMPLEMENTED | `localStorage` | `app/(shop)/ekrafstore/cart/page.tsx` | |
| Ekraf | Checkout & pembuatan pesanan | IMPLEMENTED | Insert `ekraf_orders` (anon) per item | `app/(shop)/ekrafstore/checkout/page.tsx` | Harga diambil dari `localStorage` (klien) |
| Ekraf | Tracking pesanan + countdown 24 jam | IMPLEMENTED | Query `ekraf_orders` by `order_code` + Realtime | `app/(shop)/ekrafstore/orders/[id]/page.tsx` | |
| Ekraf | Upload bukti pembayaran | NOT IMPLEMENTED | `handleFileUpload` hanya `setIsUploaded(true)` | `orders/[id]/page.tsx` | File tidak diunggah ke mana pun |
| Ekraf | Payment gateway | NOT IMPLEMENTED | — | — | Pembayaran manual |
| Ekraf | Pengurangan stok & `sales_count` saat pesanan selesai | NEEDS VERIFICATION | Tidak ada kode aplikasi | — | Mungkin trigger DB — tidak dapat dicek |
| Ekraf | Dashboard admin ekraf (CRUD produk, catat pesanan, ubah status, KPI, ekspor CSV) | IMPLEMENTED | | `app/(dashboard)/adminekraf/page.tsx` | Kode order manual `ORD-XXXX` (4 digit) |
| Ekraf | CS chatbot AI (Gemini) | IMPLEMENTED | Route handler + konteks katalog DB | `app/api/cs-chat/route.ts`, `EkrafStoreClient.tsx` | Butuh `GEMINI_API_KEY` di production **[BELUM TERVERIFIKASI]**; tanpa rate limit |
| Dashboard | Sidebar per role + badge realtime | PARTIALLY IMPLEMENTED | Hitungan `berita`, `agenda`, `aspirasi` realtime | `components/layout/Sidebar.tsx` | Badge "Persuratan" (`3`) & "Manajemen Ekraf" (`4`) **hard-coded** |
| Non-fungsional | Automated testing | NOT IMPLEMENTED | — | — | |
| Non-fungsional | Notifikasi email/WA otomatis | NOT IMPLEMENTED | — | — | |

**Rekap status fitur (47 fitur):**

| Status | Jumlah |
|---|---|
| IMPLEMENTED | 28 |
| PARTIALLY IMPLEMENTED | 6 |
| NOT IMPLEMENTED | 11 |
| NEEDS VERIFICATION | 2 |

> Catatan: status IMPLEMENTED berarti alur ada di kode. Seluruh fitur yang menulis/membaca Supabase tetap bergantung pada RLS yang belum terverifikasi (§9, §15).

---

## 7. Page & Route Inventory

Route group Next.js (`(public)`, `(layanan)`, `(shop)`, `(dashboard)`) tidak memengaruhi URL. Inventaris berikut berasal dari seluruh file `page.tsx`/`route.ts` di `app/`, bukan hanya menu navigasi.

### 7.1 Public Pages

| Halaman | Route | Tujuan | Komponen utama | Data | API/DB | Akses | Status | Catatan teknis |
|---|---|---|---|---|---|---|---|---|
| Beranda | `/` | Landing page | `app/(public)/page.tsx` → `HomeClient.tsx`, `Navbar` | Berita & agenda terbaru, statistik, FAQ | `berita`, `agenda` | Publik | IMPLEMENTED | `Navbar` hanya tampil di `/` |
| Profil | `/about` | Visi, misi, filosofi logo, BPI | `about/page.tsx` | Statis `app/data.ts` | — | Publik | IMPLEMENTED | |
| Departemen | `/departement` | 5 departemen + pengurus | `departement/page.tsx` | Pengurus aktif | `bph_members` | Publik | IMPLEMENTED | Ejaan route `departement` (bukan `department`) — jangan diganti tanpa redirect karena sudah di sitemap |
| Agenda | `/events` | Daftar kegiatan | `events/page.tsx` | Agenda | `agenda` | Publik | IMPLEMENTED | |
| Berita | `/news` | Daftar berita | `news/page.tsx` | Berita Published | `berita` | Publik | IMPLEMENTED | Tanpa halaman detail |
| Kontak | `/contact` | Info kontak + form | `contact/page.tsx` | Statis | — | Publik | PARTIALLY IMPLEMENTED | Form tidak mengirim data |
| Layanan Akademik | `/akademik` | Panduan KRS/KP/Skripsi | `(layanan)/akademik/page.tsx` | Statis | — | Publik | PARTIALLY IMPLEMENTED | Link `#` |
| Suara Mahasiswa | `/aspirasi` | Kirim & lihat aspirasi | `(layanan)/aspirasi/page.tsx` | Aspirasi | `aspirasi` (select & insert) | Publik | IMPLEMENTED | Lihat risiko PII |
| Showcase | `/showcase` | Galeri karya | `(layanan)/showcase/page.tsx` | Statis | — | Publik | PARTIALLY IMPLEMENTED | Gambar hilang |
| Ekraf Store | `/ekrafstore` | Katalog + CS chatbot | `(shop)/ekrafstore/page.tsx` → `EkrafStoreClient.tsx` | Produk, layanan IT | `ekraf_products`, `/api/cs-chat` | Publik | IMPLEMENTED | Realtime |
| Keranjang | `/ekrafstore/cart` | Kelola keranjang | `cart/page.tsx` | `localStorage` | — | Publik (noindex via robots) | IMPLEMENTED | |
| Checkout | `/ekrafstore/checkout` | Data pemesan & metode bayar | `checkout/page.tsx` | Keranjang | insert `ekraf_orders` | Publik | IMPLEMENTED | Fee QRIS Rp1.000 dihitung di klien |
| Status Pesanan | `/ekrafstore/orders/[id]` | Instruksi bayar, countdown, status | `orders/[id]/page.tsx` | Pesanan | select `ekraf_orders` | Publik (siapa pun yang tahu kode) | PARTIALLY IMPLEMENTED | Upload bukti dummy |
| Login | `/login` | Masuk dashboard | `app/login/page.tsx` | — | Server Action | Publik | IMPLEMENTED | Tidak ada link registrasi/lupa password |

### 7.2 Admin Pages (role `admin`)

Semua di bawah `app/(dashboard)/admin/`. Proteksi server: **hanya** "sudah login & punya `profiles`" (`app/(dashboard)/layout.tsx`).

| Halaman | Route | Tujuan | Data / DB | Guard role di halaman | Status | Catatan |
|---|---|---|---|---|---|---|
| Overview | `/admin` | KPI & aktivitas terbaru | `berita`, `events`, `bph_members`, `page_views` | ❌ | NEEDS VERIFICATION | Tabel `events` vs `agenda` |
| Analytics | `/admin/analytics` | Tren kunjungan | `page_views`, `berita`, `events` | ❌ | PARTIALLY IMPLEMENTED | Tidak ada tracker |
| Berita | `/admin/berita` | CRUD berita | `berita` | ❌ | IMPLEMENTED | |
| Agenda | `/admin/agenda` | CRUD agenda | `agenda` | ❌ | IMPLEMENTED | |
| Struktur BPH | `/admin/bph` | CRUD pengurus + foto | `bph_members`, Storage `pengurus` | ❌ | IMPLEMENTED | |
| Kategori | `/admin/kategori` | Kategori modul | statis | ❌ | NOT IMPLEMENTED | Mockup |
| Aspirasi | `/admin/aspirasi` | Tanggapi aspirasi | `aspirasi`, `profiles` | ✅ `admin` | IMPLEMENTED | |
| Media | `/admin/media` | Media library | statis | ❌ | NOT IMPLEMENTED | Mockup |
| Pengaturan | `/admin/pengaturan` | Setelan web & maintenance | `site_settings` | ❌ | PARTIALLY IMPLEMENTED | Hanya maintenance tersimpan |

### 7.3 Role-Specific Pages

| Halaman | Route | Role (menurut Sidebar) | Data / DB | Guard role di halaman | Status | Catatan |
|---|---|---|---|---|---|---|
| Persuratan & SK | `/sekum/surat` | admin, sekum | `surat_archives`, Storage `sekum-arsip` | ✅ sekum/admin | IMPLEMENTED | Home path role `sekum` |
| LPJ & Anggaran | `/sekum/lpj` | admin, sekum | `lpj_submissions` | ✅ sekum/admin | IMPLEMENTED | |
| Presensi | `/sekum/presensi` | admin, sekum | `presensi_sessions`, `presensi_entries` | ✅ sekum/admin | PARTIALLY IMPLEMENTED | Check-in tidak ada |
| Notulensi | `/sekum/notulensi` | admin, sekum | `notulensi_rapat` | ✅ sekum/admin | IMPLEMENTED | |
| Kas Organisasi | `/bendum/kas` | admin, bendum | `kas_transactions` | ✅ bendum/admin | IMPLEMENTED | Home path role `bendum` |
| LPJ Bendum | `/bendum/lpj` | (tidak ada di menu) | — | — | IMPLEMENTED (redirect) | Redirect ke `/sekum/lpj`, yang menolak role `bendum` |
| Manajemen Ekraf | `/adminekraf` | admin, adminekraf, ekraf | `ekraf_products`, `ekraf_orders` | ✅ adminekraf/admin | IMPLEMENTED | Role `ekraf` ditampilkan menu tapi **ditolak guard** |

### 7.4 User Pages

**[FAKTA]** Tidak ada area "user" (akun pembeli/mahasiswa). Pembeli Ekraf dan pengirim aspirasi tidak login.

### 7.5 Other Internal Routes

| Route | File | Fungsi | Status |
|---|---|---|---|
| `POST /api/cs-chat` | `app/api/cs-chat/route.ts` | CS chatbot | IMPLEMENTED |
| `/sitemap.xml` | `app/sitemap.ts` | 10 URL publik | IMPLEMENTED |
| `/robots.txt` | `app/robots.ts` | Disallow dashboard, login, cart/checkout/orders | IMPLEMENTED |
| `/google7ab815c5520abaee.html` | `public/` | Verifikasi GSC | IMPLEMENTED |
| (404) | `app/not-found.tsx` | Halaman tidak ditemukan | IMPLEMENTED |
| (error) | `app/error.tsx` | Error boundary | IMPLEMENTED |
| `/presensi/[code]` | — | Target QR presensi | **NOT IMPLEMENTED (route tidak ada)** |
| `/sekum`, `/bendum` | — | Root prefix | Tidak ada halaman → 404 |

**Rekap halaman (30 page.tsx):**

| Status | Jumlah | Halaman |
|---|---|---|
| IMPLEMENTED | 20 | `/`, `/about`, `/departement`, `/events`, `/news`, `/aspirasi`, `/ekrafstore`, `/ekrafstore/cart`, `/ekrafstore/checkout`, `/login`, `/admin/berita`, `/admin/agenda`, `/admin/bph`, `/admin/aspirasi`, `/sekum/surat`, `/sekum/lpj`, `/sekum/notulensi`, `/bendum/kas`, `/bendum/lpj`, `/adminekraf` |
| PARTIALLY IMPLEMENTED | 7 | `/contact`, `/akademik`, `/showcase`, `/ekrafstore/orders/[id]`, `/admin/analytics`, `/admin/pengaturan`, `/sekum/presensi` |
| NOT IMPLEMENTED | 2 | `/admin/kategori`, `/admin/media` (mockup) |
| NEEDS VERIFICATION | 1 | `/admin` |

Ditambah 1 route yang direferensikan tetapi tidak ada: `/presensi/[code]`.

---

## 8. Codebase Structure

### 8.1 Struktur aktual (tanpa `node_modules`, `.next`, `.git`)

```text
himatifa/
├── app/                                   # Next.js App Router (seluruh aplikasi)
│   ├── layout.tsx                         # ENTRY POINT: root layout, font, metadata global, JSON-LD, Vercel Analytics
│   ├── globals.css                        # Tailwind v4 + tema
│   ├── feed.css                           # Utility grid/dekorasi
│   ├── error.tsx                          # Error boundary global
│   ├── not-found.tsx                      # Halaman 404
│   ├── robots.ts                          # /robots.txt
│   ├── sitemap.ts                         # /sitemap.xml
│   ├── middleware.ts                      # ⚠️ TIDAK AKTIF (lokasi salah) — lihat §11
│   ├── data.ts                            # Data statis & tipe (konten publik + banyak data dummy lama)
│   │
│   ├── actions/
│   │   └── auth.ts                        # Server Actions: loginAction (rate limit), logoutAction
│   ├── api/
│   │   └── cs-chat/route.ts               # POST /api/cs-chat → Gemini
│   ├── utils/
│   │   ├── maintenance.ts                 # Konfigurasi halaman publik + baca/tulis maintenance
│   │   ├── swal.ts                        # Toast SweetAlert2 untuk CRUD
│   │   └── supabase/
│   │       ├── server.ts                  # createClient() server (cookie-based)
│   │       └── middleware.ts              # updateSession() + aturan RBAC (dipakai middleware yang tidak aktif)
│   │
│   ├── login/
│   │   ├── layout.tsx                     # Metadata login
│   │   └── page.tsx                       # Form login (useActionState), honeypot, countdown blokir
│   │
│   ├── (public)/                          # Portal publik (Navbar di "/", Footer, MaintenanceModal)
│   │   ├── layout.tsx
│   │   ├── feed.css
│   │   ├── page.tsx + HomeClient.tsx      # "/"
│   │   ├── about/{layout,page}.tsx        # "/about"
│   │   ├── contact/{layout,page}.tsx      # "/contact"
│   │   ├── departement/{layout,page}.tsx  # "/departement"
│   │   ├── events/{layout,page}.tsx       # "/events"
│   │   └── news/{layout,page}.tsx         # "/news"
│   │
│   ├── (layanan)/                         # Portal layanan (MaintenanceModal)
│   │   ├── layout.tsx
│   │   ├── akademik/{layout,page}.tsx     # "/akademik"
│   │   ├── aspirasi/{layout,page}.tsx     # "/aspirasi"
│   │   └── showcase/{layout,page}.tsx     # "/showcase"
│   │
│   ├── (shop)/                            # Ekraf Store (MaintenanceModal)
│   │   ├── layout.tsx
│   │   └── ekrafstore/
│   │       ├── page.tsx                   # Metadata + JSON-LD Store
│   │       ├── EkrafStoreClient.tsx       # Katalog, keranjang, CS chat widget
│   │       ├── data.ts                    # Katalog fallback statis, layanan IT, varian animasi
│   │       ├── cart/{layout,page}.tsx
│   │       ├── checkout/{layout,page}.tsx
│   │       └── orders/[id]/{layout,page}.tsx
│   │
│   └── (dashboard)/                       # SIM internal (noindex)
│       ├── layout.tsx                     # Server: wajib login + profil → DashboardShell
│       ├── DashboardShell.tsx             # Sidebar + Header + main
│       ├── admin/
│       │   ├── layout.tsx                 # Pass-through
│       │   ├── page.tsx                   # /admin
│       │   ├── analytics/page.tsx
│       │   ├── agenda/page.tsx
│       │   ├── aspirasi/page.tsx
│       │   ├── berita/page.tsx
│       │   ├── bph/page.tsx
│       │   ├── kategori/page.tsx
│       │   ├── media/page.tsx
│       │   └── pengaturan/page.tsx
│       ├── adminekraf/page.tsx
│       ├── bendum/
│       │   ├── kas/page.tsx
│       │   └── lpj/page.tsx               # Redirect → /sekum/lpj
│       └── sekum/
│           ├── lpj/page.tsx
│           ├── notulensi/page.tsx
│           ├── presensi/page.tsx
│           └── surat/page.tsx
│
├── components/
│   ├── layout/
│   │   ├── Navbar.tsx                     # Navbar publik (navLinks dari app/data.ts)
│   │   ├── Footer.tsx                     # Footer publik
│   │   ├── MaintenanceModal.tsx           # Overlay maintenance (client)
│   │   ├── Sidebar.tsx                    # Menu dashboard per role, badge realtime, tombol logout; export type UserRole
│   │   └── Header.tsx                     # Header dashboard
│   └── ui/
│       └── button.tsx                     # shadcn Button (tidak dipakai)
│
├── lib/
│   └── utils.ts                           # cn() helper
│
├── public/                                # Aset statis
│   ├── bpi/{andi,aura,mau,vice}.png       # Foto 4 BPI (dipakai halaman about)
│   ├── default.jpeg                       # Avatar default pengurus
│   ├── qris.png, dana.png, seabank.png    # Aset pembayaran manual
│   ├── himatifa*.png, logo*.png, bg.webp  # Logo & background
│   ├── oscar.mp4                          # Video
│   └── google7ab815c5520abaee.html        # Verifikasi Google Search Console
│
├── supabase/
│   ├── config.toml                        # Config Supabase CLI lokal (TANPA migrations/seed)
│   ├── .gitignore
│   └── .temp/cli-latest
│
├── .idea/                                 # Konfigurasi JetBrains (ter-commit)
├── .env.local                             # Env lokal (tidak ter-commit; nilainya tidak dibaca dalam audit)
├── .gitignore
├── components.json                        # Config shadcn (style base-nova)
├── design.md                              # Design system
├── next.config.mjs                        # ignoreBuildErrors: true, images.unoptimized: true
├── next-env.d.ts
├── package.json / pnpm-lock.yaml / pnpm-workspace.yaml
├── postcss.config.mjs
├── tsconfig.json                          # alias @/* → ./*
├── tsconfig.tsbuildinfo                   # Artefak build (ter-commit, sebaiknya di-ignore)
├── Product Requirement Document.docx
├── rancangan arsitektur web.docx
└── Software Requirements Specification.md # ⚠️ sebenarnya file .docx
```

### 8.2 Entry point

| Entry point | File |
|---|---|
| Root layout (seluruh halaman) | `app/layout.tsx` |
| Layout dashboard (gerbang autentikasi server) | `app/(dashboard)/layout.tsx` |
| Layout publik | `app/(public)/layout.tsx` |
| Auth | `app/actions/auth.ts` |
| API | `app/api/cs-chat/route.ts` |

### 8.3 Peta modul → file

| Modul | Buka file ini |
|---|---|
| Login / rate-limit | `app/actions/auth.ts`, `app/login/page.tsx` |
| Menu & role dashboard | `components/layout/Sidebar.tsx` (array `NavSection`, `roleMeta`) |
| RBAC (perlu diaktifkan) | `app/utils/supabase/middleware.ts` |
| Konten publik statis | `app/data.ts` |
| Berita / Agenda / Pengurus | `app/(dashboard)/admin/{berita,agenda,bph}/page.tsx` ↔ `app/(public)/{news,events,departement}/page.tsx` |
| Aspirasi | `app/(layanan)/aspirasi/page.tsx` ↔ `app/(dashboard)/admin/aspirasi/page.tsx` |
| Ekraf | `app/(shop)/ekrafstore/**` ↔ `app/(dashboard)/adminekraf/page.tsx` ↔ `app/api/cs-chat/route.ts` |
| Sekum | `app/(dashboard)/sekum/*/page.tsx` |
| Bendum | `app/(dashboard)/bendum/kas/page.tsx` |
| Maintenance | `app/utils/maintenance.ts`, `components/layout/MaintenanceModal.tsx`, `app/(dashboard)/admin/pengaturan/page.tsx` |
| SEO | `app/layout.tsx`, `app/sitemap.ts`, `app/robots.ts`, tiap `*/layout.tsx` di route publik |

### 8.4 Pola yang berulang [TEMUAN]

- Setiap halaman dashboard membuat Supabase client sendiri: `useMemo(() => createBrowserClient(URL, ANON_KEY), [])`. Tidak ada helper bersama untuk browser client.
- Tipe data (interface) didefinisikan ulang di tiap halaman — tidak ada file tipe database (`database.types.ts`).
- Tiap route publik punya `layout.tsx` sendiri yang hanya berisi `metadata` SEO (karena `page.tsx`-nya client component).
- `app/data.ts` berisi banyak export yang **sudah tidak dipakai** (`initialTransactions`, `initialLpjData`, `initialArchiveDocuments`, `initialNotulensiData`, `initialAttendanceData`, `initialEkrafProducts`, `bphMembers`, `newsData`, `agenda`, dll.) — sisa sebelum integrasi Supabase.

---

## 9. Database Documentation

> **⚠️ PENTING — [BELUM TERVERIFIKASI]:** Tidak ada file schema, migration, seed, trigger, function, index, atau RLS policy di repository. Tabel dan kolom di bawah ini **direkonstruksi dari kode** (`.from()`, `.select()`, `.insert()`, `.update()`, interface TypeScript). Tipe data adalah **perkiraan**. Primary key, foreign key, index, trigger, dan policy **tidak dapat dipastikan**. Langkah pertama developer penerus: **ekspor schema aktual** (lihat §17.5).

### 9.1 Daftar tabel yang direferensikan kode

| Tabel | Ditulis oleh | Dibaca oleh | Akses publik (anon) dalam kode |
|---|---|---|---|
| `profiles` | — (manual di Supabase) | `layout.tsx`, `auth.ts`, guard halaman | Tidak |
| `berita` | `admin/berita` | publik `/`, `/news`; admin overview/analytics | **SELECT** |
| `agenda` | `admin/agenda` | publik `/`, `/events`; Sidebar | **SELECT** |
| `events` | — (tidak ada penulis) | `admin/page.tsx`, `admin/analytics` | Tidak |
| `bph_members` | `admin/bph` | publik `/departement`; admin overview | **SELECT** |
| `aspirasi` | publik `/aspirasi` (insert), `admin/aspirasi` (update/delete) | publik `/aspirasi` (`select *`), admin, Sidebar | **SELECT + INSERT** |
| `page_views` | — (tidak ada penulis) | `admin/page.tsx`, `admin/analytics` | Tidak |
| `site_settings` | `admin/pengaturan` (upsert) | `MaintenanceModal` (publik) | **SELECT** |
| `kas_transactions` | `bendum/kas` | `bendum/kas` | Tidak |
| `lpj_submissions` | `sekum/lpj` | `sekum/lpj` | Tidak |
| `notulensi_rapat` | `sekum/notulensi` | `sekum/notulensi` | Tidak |
| `surat_archives` | `sekum/surat` | `sekum/surat` | Tidak |
| `presensi_sessions` | `sekum/presensi` | `sekum/presensi` | Tidak |
| `presensi_entries` | — (**tidak ada insert**) | `sekum/presensi` (select/delete) | Tidak |
| `ekraf_products` | `adminekraf` | publik `/ekrafstore`, `/api/cs-chat` | **SELECT** |
| `ekraf_orders` | publik `/ekrafstore/checkout` (insert), `adminekraf` | publik `/ekrafstore/orders/[id]`, `adminekraf` | **SELECT + INSERT** |

### 9.2 Kolom per tabel (inferensi dari kode)

| Tabel | Kolom (tipe perkiraan) | Nilai enum di kode |
|---|---|---|
| `profiles` | `id` (uuid, = `auth.users.id` — inferensi), `role` (text), `full_name` (text) | role: `admin`, `sekum`, `bendum`, `adminekraf`, `ekraf` |
| `berita` | `id`, `title`, `slug` (unik — error `23505` ditangani), `category`, `author`, `status`, `image`, `link`, `excerpt`, `content`, `views` (int), `published_at`, `created_at` | status: `Published`, `Draft`, `Archived` |
| `agenda` | `id`, `title`, `type`, `status`, `date`, `time`, `location`, `division`, `description` | status: `Akan Datang`, `Berlangsung`, `Selesai`, `Draft` |
| `events` | `id`, `title`, `category`, `date`, `location`, `status`, `created_at` | — |
| `bph_members` | `id`, `name`, `nim`, `angkatan`, `role`, `division`, `period`, `status`, `image`, `created_at` | status: `Aktif`, `Cuti`, `Demisioner` |
| `aspirasi` | `id`, `ticket_number`, `sentiment`, `category`, `is_anonymous` (bool), `sender_name`, `sender_nim`, `message`, `status`, `admin_title`, `admin_response`, `resolved_at`, `created_at` | sentiment: `ide`, `fasilitas`, `akademik`, `apresiasi`; status: `Menunggu`, `Diproses`, `Selesai`, `Ditolak` |
| `page_views` | `id`, `path`, `page_title`, `category`, `visitor_id`, `session_id`, `referrer`, `device`, `duration_seconds`, `created_at` | — |
| `site_settings` | `key` (unik — `onConflict: 'key'`), `value` (json), `updated_at` | key dipakai: `maintenance_config` |
| `kas_transactions` | `id`, `transaction_date`, `description`, `type`, `category`, `amount` (numeric), `created_by` (uuid), `created_at` | type: `income`, `expense`; category: `Kas`, `Danus`, `Proker`, `Operasional` |
| `lpj_submissions` | `id`, `lpj_code`, `title`, `division`, `submitted_date`, `budget_planned`, `budget_used`, `status`, `notes`, `created_at` (+ kolom lain pada insert yang terpotong — cek file) | status: `Menunggu Verifikasi`, `Disetujui`, `Revisi`, `Ditolak` |
| `notulensi_rapat` | `id`, `notulensi_code`, `title`, `category`, `meeting_date`, `leader`, `attendees_count`, `summary`, `created_at` | category: `Rapat Pleno`, `Rapat BPH`, `Rapat Evaluasi`, `Rapat Koordinasi` |
| `surat_archives` | `id`, `doc_code`, `title`, `category`, `uploader`, `uploaded_date`, `file_size` (text, mis. "1.20 MB"), `file_path`, `file_url`, `status`, `created_at` | category: `Proposal`, `LPJ`, `Surat Keluar`, `Surat Masuk`, `SK`; status: `Menunggu`, `Terverifikasi`, `Ditolak` |
| `presensi_sessions` | `id`, `session_code`, `event_name`, `session_date`, `total_members`, `status`, `created_by`, `created_at` | status: `Berlangsung`, `Selesai` |
| `presensi_entries` | `id`, `session_id`, `full_name`, `nim`, `division`, `attendance_status`, `notes`, `checked_in_at` | attendance_status: `Hadir`, `Izin`, `Sakit` |
| `ekraf_products` | `id`, `sku`, `name`, `category`, `variant_info`, `stock` (int), `price`, `cost_price`, `sales_count`, `created_at` | category: `AI & Produktivitas`, `Streaming & Hiburan`, `Desain & Editing`, `Merchandise` |
| `ekraf_orders` | `id`, `order_code`, `customer_name`, `customer_contact`, `customer_email`, `payment_method`, `product_id`, `product_name`, `qty`, `unit_price`, `admin_fee`, `total_price`, `order_date`, `status`, `created_by`, `created_at` | payment_method: `SeaBank`, `DANA`, `Tunai / QRIS`; status: `Diproses`, `Selesai`, `Batal` |

### 9.3 Relasi (inferensi)

| Relasi | Dasar | Kepastian |
|---|---|---|
| `profiles.id` → `auth.users.id` | `.eq('id', user.id)` | Inferensi |
| `presensi_entries.session_id` → `presensi_sessions.id` | Nama kolom & query per sesi | Inferensi |
| `ekraf_orders.product_id` → `ekraf_products.id` | Insert `product_id: selectedProd.id` (boleh `null`) | Inferensi |
| `kas_transactions.created_by`, `presensi_sessions.created_by`, `ekraf_orders.created_by` → `auth.users.id`/`profiles.id` | Diisi `currentUserId` | Inferensi |
| Pesanan multi-item | **Tidak ada tabel header/detail**; satu checkout = N baris `ekraf_orders` dengan `order_code` `ORD-123456`, `ORD-123456-2`, …; dikelompokkan via `ilike 'ORD-123456%'` | Fakta (kode) |

### 9.4 Storage bucket

| Bucket | Isi | Path | Akses URL | File |
|---|---|---|---|---|
| `pengurus` | Foto pengurus | `<timestamp>-<rand>.<ext>` (root) | `getPublicUrl` → bucket harus **public** | `admin/bph/page.tsx` |
| `sekum-arsip` | PDF surat/SK/proposal/LPJ | `<kategori>/<timestamp>_<nama>.pdf` | `getPublicUrl` → bucket harus **public** | `sekum/surat/page.tsx` |

### 9.5 Index, trigger, function, migration, RLS

| Objek | Kondisi |
|---|---|
| Migration | **Tidak ada** (`supabase/migrations/` tidak ada) |
| Seed | `config.toml` merujuk `./seed.sql` — **file tidak ada** |
| Index / Trigger / Function / RPC | Tidak ada di repo; kode tidak memanggil `.rpc()` |
| RLS & Storage policy | **[BELUM TERVERIFIKASI]** — wajib diaudit di Supabase Dashboard |
| Realtime publication | Kode berlangganan ke `ekraf_products`, `ekraf_orders`, `kas_transactions`, `lpj_submissions`, `notulensi_rapat`, `presensi_sessions`, `presensi_entries`, `surat_archives`, `berita`, `agenda`, `aspirasi` — tabel harus ada di publikasi `supabase_realtime` **[BELUM TERVERIFIKASI]** |

---

## 10. API Documentation

### 10.1 Route Handler

#### `POST /api/cs-chat`

| Aspek | Detail |
|---|---|
| File | `app/api/cs-chat/route.ts` |
| Tujuan | Menjawab pertanyaan pembeli Ekraf Store menggunakan Google Gemini, dengan konteks katalog `ekraf_products` real-time |
| Authentication | **Tidak ada** |
| Authorization | Tidak ada |
| Rate limit | **Tidak ada** |
| Request body | `{ "messages": [{ "sender": "cs" \| "user", "text": string, "time"?: string }] }` |
| Validasi | Hanya cek `messages` berupa array (400 jika tidak). Panjang teks tidak dibatasi. |
| Proses | 1) Select `name, category, variant_info, stock, price` dari `ekraf_products` (anon). 2) Susun `systemInstruction` (FAQ, rekening, katalog). 3) Ambil 10 pesan terakhir (pesan sapaan pertama `cs` dibuang). 4) `ai.models.generateContent({ model: GEMINI_MODEL ?? 'gemini-3.5-flash-lite', temperature: 0.4 })`. |
| Response 200 | `{ "reply": string }` |
| Response 400 | `{ "error": "Format pesan tidak valid" }` |
| Response 500 | `{ "reply": "<pesan fallback arahkan ke WhatsApp>" }` |
| Env | `GEMINI_API_KEY` (wajib), `GEMINI_MODEL` (opsional), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| Pemanggil | `handleSendCsMessage` di `app/(shop)/ekrafstore/EkrafStoreClient.tsx` |

### 10.2 Server Actions

| Action | File | Input | Perilaku | Auth |
|---|---|---|---|---|
| `loginAction(prevState, formData)` | `app/actions/auth.ts` | `email`, `password`, `website` (honeypot) | Honeypot → cek lockout (IP, email, cookie) → `signInWithPassword` → ambil `profiles.role` → `redirect(roleRedirects[role] ?? '/admin')`. Gagal: increment attempt, delay ≤ 2 s, blokir 5 menit setelah 3 kali. | Publik |
| `logoutAction()` | `app/actions/auth.ts` | — | `signOut()` → `redirect('/login')` | Sesi |

### 10.3 Akses data langsung (Supabase PostgREST dari browser)

Bukan endpoint buatan proyek, tetapi merupakan "API" de facto. Ringkasan operasi per tabel:

| Tabel | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| `berita` | publik, admin | admin | admin (form & bulk status) | admin (bulk) |
| `agenda` | publik, admin, Sidebar | admin | admin | admin |
| `bph_members` | publik, admin | admin | admin | admin |
| `aspirasi` | publik (`*`), admin | publik | admin | admin |
| `ekraf_products` | publik, chatbot, adminekraf | adminekraf | adminekraf | adminekraf |
| `ekraf_orders` | publik (by kode), adminekraf | publik (checkout), adminekraf | adminekraf (status) | — |
| `kas_transactions` | bendum | bendum | bendum | bendum |
| `lpj_submissions` | sekum | sekum | sekum (status, notes) | sekum |
| `notulensi_rapat` | sekum | sekum | sekum | sekum |
| `surat_archives` | sekum | sekum | sekum (status) | sekum (+ hapus file storage) |
| `presensi_sessions` | sekum | sekum | sekum (status) | sekum |
| `presensi_entries` | sekum | — | — | sekum |
| `site_settings` | publik | — | upsert (admin) | — |
| `profiles` | layout, auth, guard | — | — | — |
| `page_views`, `events` | admin | — | — | — |

"publik" = halaman yang dapat diakses tanpa login (peran `anon`). Apakah operasi ini **diizinkan** oleh RLS: **[BELUM TERVERIFIKASI]**.

---

## 11. Authentication & Authorization

> **[DIPERBARUI 2026-12-10]** Bagian ini menggambarkan kondisi setelah hardening.
>
> Kondisi saat audit:
>
> - middleware tidak aktif;
> - guard role hanya ada di 7 halaman klien, dengan fallback ke `user_metadata`;
> - rate limit login disimpan in-memory.

### 11.1 Alur autentikasi

1. **Pemeriksaan sesi di `/login`** (server component):
   - Sudah login dan lolos → diarahkan ke beranda role.
   - Perlu verifikasi MFA → `/login/mfa`.
   - Wajib MFA tetapi belum terdaftar → `/login/mfa/setup?wajib=1`.
2. **`loginAction` (Server Action)**, berurutan:
   1. Validasi zod + honeypot.
   2. Cek rate limit per IP dan per akun (tabel `private.rate_limits`, key di-HMAC).
   3. `signInWithPassword`.
   4. Ambil `profiles.role` dan kebijakan `staff_security_policy`.
3. **Login gagal:** kuota rate limit terpakai, jeda progresif diterapkan, dan akun dikunci setelah 5 percobaan dalam 15 menit.
4. **Login sukses:** kuota akun di-reset, lalu:
   - Punya faktor TOTP terverifikasi → `/login/mfa` (challenge AAL2).
   - Kebijakan wajib MFA, tetapi belum ada faktor → halaman setup MFA.
   - Selain itu → `next` yang sudah divalidasi (`safeNextPath`).
5. **Logout:** `signOut({ scope: 'global' })`, mencabut semua sesi.
6. **Cookie sesi:** SameSite=Lax, Secure di produksi, tanpa `maxAge` (berakhir saat browser ditutup).

### 11.2 Lapisan otorisasi

| Lapisan | Kondisi | Lokasi |
|---|---|---|
| Proxy (root) | Refresh sesi, CSP nonce, header keamanan. Route dashboard tanpa sesi → `/login?next=…` (no-store). | `proxy.ts` |
| Layout dashboard (server) | `requireStaff()`: sesi valid + baris `profiles` + MFA bila diwajibkan. | `app/(dashboard)/layout.tsx`, `lib/auth/staff.ts` |
| Layout per segmen (server) | `requireRole([...])`. `admin` selalu diizinkan; role lain yang tidak sesuai dialihkan ke beranda role sendiri. | `app/(dashboard)/**/layout.tsx` |
| Sidebar | Menyembunyikan menu sesuai role (UX saja, bukan kontrol akses). | `components/layout/Sidebar.tsx` |
| RLS (database) | *Deny-by-default*. `private.is_staff(role)` membaca `profiles.role` + status MFA (AAL2). | `supabase/migrations/*_rls_policies.sql` |

### 11.3 Matriks akses (ditegakkan di layout server & RLS; `admin` selalu diizinkan)

| Segmen | Role |
|---|---|
| `/admin`, `/admin/bph`, `/admin/pengaturan`, `/admin/audit` | `admin` |
| `/admin/agenda`, `/admin/kategori`, `/admin/aspirasi`, `/admin/pesan`, `/admin/analytics`, `/medkom/**` | `medkom` |
| `/admin/berita`, `/admin/media` | `medkom`, `medkom_staf` (staf hanya Draft/Review, ditegakkan RLS) |
| `/adminekraf` | `adminekraf` (`ekraf` dinormalkan menjadi `adminekraf`) |
| `/bendum/kas` | `bendum` |
| `/sekum/lpj` (dan `/bendum/lpj` → dialihkan ke sini) | `sekum`, `bendum` |
| `/sekum/surat`, `/sekum/notulensi`, `/sekum/presensi` | `sekum` |

### 11.4 Inkonsistensi role saat audit — status

- ✅ `ekraf` → `adminekraf` dinormalkan di satu tempat (`normalizeRole`, `lib/security/roles.ts`), yang dipakai login, layout, sidebar, dan guard halaman.
- ✅ `/bendum/lpj` mengarah ke `/sekum/lpj`, yang kini mengizinkan `bendum`.
- ⏳ `UserRole` di `app/data.ts` (data dummy lama) masih berbeda dari `AppRole` di `lib/security/roles.ts`.

---

## 12. External Integrations

| Integrasi | Status | Konfigurasi | Catatan |
|---|---|---|---|
| Supabase (Auth, DB, Storage, Realtime) | Aktif | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Tidak ada service-role key di kode (baik). |
| Google Gemini | Aktif di kode; status production **[BELUM TERVERIFIKASI]** | `GEMINI_API_KEY`, `GEMINI_MODEL` | Client dibuat di level modul (`new GoogleGenAI(...)`) — jika env kosong, error terjadi saat request. Commit terakhir `fix:bug deploy chatbot` mengindikasikan ada masalah deploy sebelumnya. |
| Vercel Analytics | Aktif saat production | — | Bergantung pada aktivasi di dashboard Vercel. |
| Google Search Console | File verifikasi ada | `public/google7ab815c5520abaee.html` | |
| WhatsApp | Link `wa.me` | Nomor hard-coded | `orders/[id]/page.tsx`, `contact/page.tsx`, `cs-chat/route.ts` |
| Payment gateway | **Tidak ada** | — | Lihat §14 & §22 |

Informasi operasional yang **hard-coded** (perlu diperbarui di kode bila berubah): nomor rekening/e-wallet & WhatsApp admin Ekraf, FAQ chatbot (`cs-chat/route.ts`), email & WhatsApp kontak (`contact/page.tsx`), tautan sosial media (`app/data.ts`), domain `himatifa.or.id` (`layout.tsx`, `sitemap.ts`, `robots.ts`, JSON-LD).

---

## 13. Development Progress

### 13.1 Verifikasi daftar pekerjaan dari developer sebelumnya

| No. | Pekerjaan | Kategori | Status Aktual | Yang Sudah Tersedia | Yang Belum Selesai | File Terkait |
|---|---|---|---|---|---|---|
| 1 | Payment gateway pada Ekraf Store | Integration + Feature Development | **NOT IMPLEMENTED** | Checkout menulis `ekraf_orders`; halaman instruksi bayar manual (SeaBank/DANA, QRIS statis `public/qris.png`, COD); countdown 24 jam; verifikasi manual oleh admin ekraf; realtime status | Pemilihan provider, endpoint server pembuatan transaksi, webhook/callback, perhitungan harga di server, kolom status pembayaran, idempotensi, upload bukti bayar (saat ini dummy) | `app/(shop)/ekrafstore/checkout/page.tsx`, `app/(shop)/ekrafstore/orders/[id]/page.tsx`, `app/(dashboard)/adminekraf/page.tsx` |
| 2 | Chatbot pada CS Ekraf | Integration + Configuration | **IMPLEMENTED (kode)** — operasional di production **[BELUM TERVERIFIKASI]** | Widget chat di Ekraf Store; `POST /api/cs-chat` dengan Gemini + konteks katalog DB; fallback ke WhatsApp | Pastikan `GEMINI_API_KEY`/`GEMINI_MODEL` terpasang di hosting; rate limit & batas panjang input; uji kualitas jawaban; FAQ masih hard-coded | `app/api/cs-chat/route.ts`, `app/(shop)/ekrafstore/EkrafStoreClient.tsx` |
| 3 | Mengunggah foto pengurus | **Data Population** | Fitur **IMPLEMENTED**; data **[BELUM TERVERIFIKASI]** | Form CRUD pengurus dengan upload ke bucket `pengurus` (≤ 3 MB) atau URL; avatar default | Upload foto aktual tiap pengurus via `/admin/bph`; pastikan bucket `pengurus` ada & public. Foto 4 BPI di `/about` **statis** (`public/bpi/*.png`, `app/data.ts`) — penggantian butuh perubahan kode/aset | `app/(dashboard)/admin/bph/page.tsx`, `app/(public)/departement/page.tsx`, `app/(public)/about/page.tsx`, `app/data.ts` |
| 4 | Mengisi data keuangan Bendahara Umum | **Data Population** | Fitur **IMPLEMENTED**; data **[BELUM TERVERIFIKASI]** | CRUD transaksi kas, kategori, grafik | Input transaksi riil via `/bendum/kas`; tidak ada fitur impor massal (CSV) | `app/(dashboard)/bendum/kas/page.tsx` |
| 5 | Mengisi data surat Sekretaris Umum | **Data Population** | Fitur **IMPLEMENTED**; data **[BELUM TERVERIFIKASI]** | Upload PDF ke `sekum-arsip`, kategori, status verifikasi | Unggah arsip riil; pastikan bucket `sekum-arsip` ada; tinjau apakah dokumen boleh publik (lihat §15) | `app/(dashboard)/sekum/surat/page.tsx` |
| 6 | Mengisi data produk Ekraf | **Data Population** | Fitur **IMPLEMENTED**; data **[BELUM TERVERIFIKASI]** | CRUD produk (SKU, kategori, varian, stok, harga, HPP) | Input produk riil via `/adminekraf`. **Penting:** selama tabel kosong, store menampilkan katalog statis `app/(shop)/ekrafstore/data.ts` dengan stok palsu 50 dan pesanan tersimpan dengan `product_id = null` | `app/(dashboard)/adminekraf/page.tsx`, `app/(shop)/ekrafstore/EkrafStoreClient.tsx`, `app/(shop)/ekrafstore/data.ts` |

### 13.2 Pekerjaan tertunda lain yang ditemukan audit

| No. | Pekerjaan | Kategori | Bukti |
|---|---|---|---|
| 7 | Aktifkan RBAC server-side (pindahkan middleware/proxy ke root, perbaiki import) | Feature Development / Security | §11.2 |
| 8 | Versikan schema DB, RLS, storage policy ke `supabase/migrations` | Configuration | §9.5 |
| 9 | Halaman check-in presensi `/presensi/[code]` + insert `presensi_entries` | Feature Development | `sekum/presensi/page.tsx` |
| 10 | Form kontak benar-benar mengirim (DB/email) | Feature Development | `contact/page.tsx` |
| 11 | Pencatat `page_views` + penambah `views` berita | Feature Development | `admin/analytics/page.tsx` |
| 12 | Rekonsiliasi tabel `events` vs `agenda` di overview/analytics | Feature Development | `admin/page.tsx`, `admin/analytics/page.tsx` |
| 13 | Media library & kategori (saat ini mockup) | Feature Development | `admin/media`, `admin/kategori` |
| 14 | Simpan pengaturan umum/sosial media | Feature Development | `admin/pengaturan/page.tsx` |
| 15 | Ganti link `#` di layanan akademik & showcase, tambahkan gambar showcase | Data Population | `app/data.ts` |
| 16 | Badge Sidebar hard-coded (`3`, `4`) | Feature Development | `Sidebar.tsx` |
| 17 | Pengurangan stok/`sales_count` saat pesanan selesai | Feature Development (atau verifikasi trigger) | `adminekraf/page.tsx` |
| 18 | Hapus `ignoreBuildErrors` dan perbaiki error TypeScript | Configuration | `next.config.mjs` |
| 19 | Test otomatis | Testing | Tidak ada test |
| 20 | Dokumentasi deployment & `.env.example` | Deployment | Tidak ada |

---

## 14. Remaining Tasks

Ringkasan per kategori (detail urutan & DoD di §22):

| Kategori | Pekerjaan |
|---|---|
| **Feature Development** | RBAC server-side (#7), check-in presensi (#9), form kontak (#10), analytics tracker (#11), perbaikan `events` (#12), media & kategori (#13), pengaturan (#14), badge sidebar (#16), logika stok (#17), upload bukti bayar |
| **Integration** | Payment gateway (#1), hardening chatbot (#2) |
| **Data Population** | Foto pengurus (#3), keuangan bendum (#4), surat sekum (#5), produk ekraf (#6), link akademik & showcase (#15) |
| **Configuration** | Schema/RLS ke migration (#8), `ignoreBuildErrors` (#18), env chatbot di hosting (#2) |
| **Testing** | Test otomatis (#19), uji RLS per role, uji alur checkout |
| **Deployment** | Dokumentasi deploy & `.env.example` (#20), verifikasi env production |

---

## 15. Risk Assessment

Severity berdasarkan bukti di kode. Risiko yang eksploitasinya bergantung pada RLS ditandai **[BELUM TERVERIFIKASI]** — belum ada pengujian runtime/penetration test.

| Risiko | Severity | Bukti | Dampak | Mitigasi | Prioritas |
|---|---|---|---|---|---|
| R1. Otorisasi aplikasi tidak ditegakkan di server; seluruh keamanan bergantung pada RLS yang tidak terdokumentasi | **HIGH** (menjadi **CRITICAL** jika RLS hanya mengecek `authenticated`) **[BELUM TERVERIFIKASI]** | `app/middleware.ts` di lokasi yang tidak dimuat Next.js + import alias salah; `app/(dashboard)/layout.tsx` tanpa cek role; 8 halaman `/admin/*` tanpa guard; semua CRUD via browser | Pengurus role lain (mis. bendum) dapat mengubah berita, pengurus, maintenance; data keuangan/arsip dapat diakses lintas role | Pindahkan ke `proxy.ts`/`middleware.ts` di root & perbaiki import; tambahkan cek role di layout per segmen; audit & tulis RLS berbasis `profiles.role` | P1 |
| R2. Integritas pesanan Ekraf: harga & total dihitung di klien dan di-insert langsung oleh `anon` | **HIGH** | `checkout/page.tsx`: `unit_price`/`total_price`/`admin_fee` dari `localStorage`; insert ke `ekraf_orders` tanpa server | Pesanan dengan harga dimanipulasi; spam pesanan palsu; laporan penjualan tidak akurat | Pindahkan pembuatan pesanan ke Server Action/Route Handler yang mengambil harga dari DB; RLS anon hanya INSERT kolom terbatas atau via RPC; rate limit | P1 |
| R3. Potensi kebocoran data pribadi (PII) ke publik | **HIGH** **[BELUM TERVERIFIKASI]** | `/aspirasi` melakukan `select('*')` sebagai anon (termasuk `sender_nim`, `sender_name`); `/ekrafstore/orders/[id]` select `ekraf_orders` sebagai anon (nama, WA, email) — jika RLS mengizinkan, anon dapat membaca **semua** baris via REST; bucket `sekum-arsip` (SK/surat) dan `pengurus` diakses via URL publik | Pelanggaran privasi mahasiswa & pembeli; dokumen internal tersebar | Batasi kolom (view publik tanpa PII), RLS kolom/baris, akses pesanan via token acak + server; bucket arsip private + signed URL | P1 |
| R4. Schema, RLS, storage policy tidak di-versikan | HIGH | Tidak ada `supabase/migrations`, `seed.sql` hilang | Tidak dapat merekonstruksi DB; tidak bisa review keamanan; risiko drift | `supabase db pull`/dump schema, commit migration | P1 |
| R5. Endpoint chatbot tanpa auth & rate limit | MEDIUM | `app/api/cs-chat/route.ts` | Penyalahgunaan kuota/biaya Gemini; input panjang; prompt injection (dampak terbatas karena hanya data katalog publik) | Rate limit per IP, batas panjang pesan & jumlah history, monitoring kuota | P2 |
| R6. Rate limit login tidak andal di serverless | MEDIUM | Map in-memory per instance; cookie bisa dihapus klien; IP dari `x-forwarded-for` | Brute-force tetap mungkin | Andalkan rate limit Supabase Auth + store terdistribusi (mis. Redis/Upstash) atau tabel DB | P2 |
| R7. Error TypeScript disembunyikan saat build | MEDIUM | `next.config.mjs`: `ignoreBuildErrors: true`; tidak ada lint | Bug tipe lolos ke production (contoh: import alias middleware yang salah tidak terdeteksi) | Matikan flag, jalankan `tsc --noEmit` di CI | P2 |
| R8. Signup Supabase mungkin terbuka | MEDIUM **[BELUM TERVERIFIKASI]** | `supabase/config.toml` (lokal) `enable_signup = true`; setelan production tidak diketahui | Jika RLS memakai `authenticated`, siapa pun yang mendaftar via API Supabase mendapat akses tulis | Nonaktifkan signup publik di project production; RLS cek `profiles.role` | P1 |
| R9. Kode/nomor dokumen acak berpotensi bentrok | MEDIUM | `ORD-XXXX` (admin, 4 digit), `DOC-XXX` (3 digit), `ASP-2026-XXXX` (tahun hard-coded), `ORD-XXXXXX` (checkout) | Duplikasi kode; tracking pesanan salah gabung (prefix `ilike 'ORD-1234%'` bisa mencocokkan `ORD-123456`) | Kode unik dari DB (sequence/uuid), constraint UNIQUE, pencocokan exact | P2 |
| R10. Stok tidak berkurang otomatis | MEDIUM **[BELUM TERVERIFIKASI]** | Tidak ada update `stock`/`sales_count` di kode | Overselling akun premium/slot | Trigger DB atau transaksi server saat status `Selesai` | P2 |
| R11. Upload file tanpa validasi server | MEDIUM | Validasi tipe/ukuran hanya di klien; `pengurus` upload `upsert: true` | File tak sesuai/berbahaya diunggah langsung via Storage API | Storage policy (mime, size, role) | P2 |
| R12. Fitur yang tampak bekerja padahal tidak (form kontak, upload bukti bayar, QR presensi) | MEDIUM | §6 | Pesan pengguna hilang; pembeli mengira bukti terkirim; QR menuju 404 | Implementasikan atau sembunyikan sampai siap | P2 |
| R13. Maintenance mode hanya overlay klien | LOW | `MaintenanceModal.tsx` | Konten tetap dapat diakses (view source/JS off) | Enforcement di proxy/server bila perlu | P3 |
| R14. Data operasional hard-coded (rekening, WA, FAQ, domain) | LOW | §12 | Perubahan butuh deploy ulang; risiko info usang | Pindahkan ke `site_settings` | P3 |
| R15. Cookie sesi tanpa `maxAge` | LOW | `server.ts` & `middleware.ts` menghapus `maxAge/expires` | Sesi berakhir saat browser ditutup (mungkin disengaja); perilaku refresh token perlu diuji | Dokumentasikan atau kembalikan opsi default | P3 |
| R16. Maintainability: file sangat besar, tipe diduplikasi, dead code | LOW | `adminekraf/page.tsx` 1.505 baris, `app/data.ts` 1.211 baris dengan banyak export tak terpakai | Sulit dipelihara | Ekstrak komponen, generate tipe Supabase | P3 |
| R17. Artefak/IDE file ter-commit; SRS ber-ekstensi salah | LOW | `.idea/`, `tsconfig.tsbuildinfo`, `Software Requirements Specification.md` (docx) | Noise repo; dokumen tidak terbaca | Tambah ke `.gitignore`, rename file | P3 |
| R18. Tidak ada test & CI | MEDIUM | Tidak ada test runner/script | Regresi tidak terdeteksi | §19 | P2 |

### 15.1 Tiga risiko tertinggi

1. **R1 — Otorisasi hanya bergantung pada RLS yang tidak terdokumentasi.**
   Alasan teknis: Next.js hanya mengeksekusi `middleware.ts`/`proxy.ts` di root project atau `src/`; `app/middleware.ts` tidak pernah dijalankan, dan import `@/utils/supabase/middleware` pun salah alamat. `(dashboard)/layout.tsx` hanya memverifikasi bahwa user login. Seluruh mutasi data dilakukan dari browser dengan anon key + JWT, sehingga satu-satunya penghalang adalah RLS — yang isinya tidak diketahui. Jika RLS hanya `auth.role() = 'authenticated'`, setiap pengurus (dan setiap akun yang bisa dibuat via signup, R8) memiliki hak tulis penuh atas semua modul.

2. **R2 — Integritas transaksi Ekraf Store.**
   Alasan teknis: `checkout/page.tsx` membangun baris `ekraf_orders` dari isi `localStorage` (harga, qty, admin fee) lalu memanggil `supabase.from('ekraf_orders').insert()` sebagai `anon`. Tidak ada validasi server terhadap harga `ekraf_products`. Ini juga menjadi prasyarat teknis sebelum payment gateway dapat diintegrasikan dengan aman.

3. **R3 — Potensi paparan PII mahasiswa dan pembeli.**
   Alasan teknis: halaman publik `/aspirasi` membutuhkan izin `SELECT` anon atas seluruh kolom `aspirasi` (kode memakai `select('*')`) dan `/ekrafstore/orders/[id]` membutuhkan `SELECT` anon atas `ekraf_orders`. Karena anon key bersifat publik, siapa pun dapat memanggil REST API Supabase langsung tanpa filter yang dipakai UI. Bucket arsip sekretariat juga diakses via URL publik. Perlu verifikasi RLS untuk memastikan cakupannya.

---

## 16. UML & System Diagrams

> Mermaid tidak memiliki tipe "use case diagram" bawaan; diagram use case digambarkan dengan `flowchart`. Elemen bertanda **PLANNED** belum ada di kode.

### 16.1 Use Case Diagram

```mermaid
flowchart LR
    Pengunjung(["👤 Pengunjung / Mahasiswa"])
    Pembeli(["👤 Pembeli Ekraf"])
    Admin(["👤 Admin"])
    Sekum(["👤 Sekretaris Umum"])
    Bendum(["👤 Bendahara Umum"])
    AdminEkraf(["👤 Admin Ekraf"])
    Gemini(["⚙️ Google Gemini"])

    subgraph Publik["Portal Publik"]
        UC1("Lihat profil, departemen, agenda, berita")
        UC2("Kirim aspirasi")
        UC3("Lihat tanggapan aspirasi")
        UC4("Isi form kontak - UI saja")
    end

    subgraph Store["Ekraf Store"]
        UC5("Lihat katalog")
        UC6("Kelola keranjang")
        UC7("Checkout pesanan")
        UC8("Lacak status pesanan")
        UC9("Chat CS AI")
        UC10("Bayar via payment gateway - PLANNED")
    end

    subgraph SIM["Dashboard SIM"]
        UC11("Login / Logout")
        UC12("Kelola berita, agenda, pengurus")
        UC13("Tanggapi aspirasi")
        UC14("Atur maintenance")
        UC15("Arsip surat & upload PDF")
        UC16("Kelola LPJ & notulensi")
        UC17("Buat sesi presensi QR")
        UC18("Kelola kas")
        UC19("Kelola produk & pesanan")
        UC20("Lihat analytics")
    end

    Pengunjung --> UC1 & UC2 & UC3 & UC4
    Pembeli --> UC5 & UC6 & UC7 & UC8 & UC9
    Pembeli -.-> UC10
    UC7 -.->|include| UC6
    UC9 --> Gemini

    Admin --> UC11 & UC12 & UC13 & UC14 & UC20
    Admin --> UC15 & UC16 & UC17 & UC18 & UC19
    Sekum --> UC11 & UC15 & UC16 & UC17
    Bendum --> UC11 & UC18
    AdminEkraf --> UC11 & UC19
    UC12 -.->|include| UC11
    UC19 -.->|include| UC11
```

### 16.2 Class Diagram (Domain Model)

Sistem **tidak** menggunakan OOP (tidak ada class domain; seluruhnya function component + interface TypeScript + tabel Supabase). Karena itu digunakan **diagram domain model** yang diturunkan dari interface di kode.

```mermaid
classDiagram
    class Profile {
        uuid id
        string role
        string full_name
    }
    class Berita {
        uuid id
        string title
        string slug
        string status
        int views
        date published_at
    }
    class Agenda {
        uuid id
        string title
        string type
        string status
        date date
        string location
    }
    class BphMember {
        uuid id
        string name
        string nim
        string role
        string division
        string status
        string image
    }
    class Aspirasi {
        uuid id
        string ticket_number
        string sentiment
        bool is_anonymous
        string sender_nim
        string status
        string admin_response
    }
    class KasTransaction {
        uuid id
        date transaction_date
        string type
        string category
        number amount
    }
    class LpjSubmission {
        uuid id
        string lpj_code
        number budget_planned
        number budget_used
        string status
    }
    class NotulensiRapat {
        uuid id
        string notulensi_code
        string category
        date meeting_date
    }
    class SuratArchive {
        uuid id
        string doc_code
        string category
        string file_path
        string status
    }
    class PresensiSession {
        uuid id
        string session_code
        string event_name
        string status
    }
    class PresensiEntry {
        uuid id
        string nim
        string attendance_status
    }
    class EkrafProduct {
        uuid id
        string sku
        string category
        int stock
        number price
        number cost_price
        int sales_count
    }
    class EkrafOrder {
        uuid id
        string order_code
        string customer_name
        string payment_method
        int qty
        number total_price
        string status
    }
    class SiteSetting {
        string key
        json value
    }

    PresensiSession "1" --> "*" PresensiEntry : session_id
    EkrafProduct "0..1" <-- "*" EkrafOrder : product_id
    Profile "1" --> "*" KasTransaction : created_by
    Profile "1" --> "*" PresensiSession : created_by
    Profile "1" --> "*" EkrafOrder : created_by
```

### 16.3 Component Diagram

```mermaid
flowchart TB
    subgraph FE["Frontend - Next.js Client Components"]
        PublicUI["Portal Publik<br/>HomeClient, about, news, events, departement, contact"]
        LayananUI["Layanan<br/>akademik, aspirasi, showcase"]
        ShopUI["Ekraf Store<br/>EkrafStoreClient, cart, checkout, orders"]
        DashUI["Dashboard<br/>admin/*, sekum/*, bendum/*, adminekraf"]
        LayoutComp["components/layout<br/>Navbar, Footer, Sidebar, Header, MaintenanceModal"]
        Utils["app/utils<br/>maintenance.ts, swal.ts"]
    end

    subgraph BE["Backend - Next.js Server"]
        DashLayout["(dashboard)/layout.tsx"]
        AuthAct["actions/auth.ts"]
        ChatAPI["api/cs-chat/route.ts"]
        SrvClient["utils/supabase/server.ts"]
        MW["app/middleware.ts - TIDAK AKTIF"]
    end

    subgraph SB["Supabase"]
        SBAuth["Auth"]
        SBDB[("Postgres")]
        SBStorage[("Storage")]
        SBRT["Realtime"]
    end

    EXT1["Google Gemini"]
    EXT2["Vercel Analytics"]

    PublicUI & LayananUI & ShopUI & DashUI --> SBDB
    DashUI --> SBStorage
    DashUI & ShopUI & LayoutComp -.-> SBRT
    LayoutComp --> Utils --> SBDB
    ShopUI --> ChatAPI --> EXT1
    ChatAPI --> SBDB
    DashUI --> DashLayout --> SrvClient --> SBAuth
    LayoutComp -->|logout| AuthAct
    AuthAct --> SrvClient
    AuthAct --> SBDB
    FE --> EXT2
    MW -.-x SBAuth
```

### 16.4 Sequence Diagrams

#### a) Login & akses dashboard (kondisi aktual)

```mermaid
sequenceDiagram
    actor U as Pengurus
    participant L as /login (client)
    participant A as loginAction (server)
    participant SA as Supabase Auth
    participant DB as Postgres
    participant DL as (dashboard)/layout.tsx
    participant P as Halaman dashboard (client)

    U->>L: isi email & password
    L->>A: submit FormData
    A->>A: cek honeypot & lockout (memory + cookie)
    A->>SA: signInWithPassword
    alt gagal
        SA-->>A: error
        A->>A: attempts+1, set cookie, delay
        A-->>L: pesan error / blokir 5 menit
    else berhasil
        SA-->>A: session (cookie diset)
        A->>DB: select role from profiles
        A-->>U: redirect ke home path role
        U->>DL: GET /bendum/kas
        DL->>SA: getUser()
        DL->>DB: select role, full_name from profiles
        Note over DL: Tidak ada cek role vs route
        DL-->>P: render DashboardShell
        P->>DB: select profiles.role (guard klien, hanya 7 halaman)
        P->>DB: CRUD data (dibatasi RLS - belum terverifikasi)
    end
```

#### b) Checkout & pembayaran manual Ekraf Store (kondisi aktual)

```mermaid
sequenceDiagram
    actor B as Pembeli
    participant S as EkrafStoreClient
    participant LS as localStorage
    participant C as Checkout page
    participant DB as Supabase (anon)
    participant O as Orders page
    actor AE as Admin Ekraf
    participant AD as /adminekraf

    B->>S: buka katalog
    S->>DB: select ekraf_products
    B->>S: tambah ke keranjang
    S->>LS: simpan himatifa_cart (nama, harga, qty)
    B->>C: checkout + isi nama, WA, email
    C->>LS: baca keranjang
    C->>DB: insert ekraf_orders (1 baris per item, harga dari klien)
    C->>LS: simpan himatifa_order_ORD-xxxxxx
    C-->>O: redirect /ekrafstore/orders/ORD-xxxxxx
    O->>DB: select ekraf_orders where order_code ilike 'ORD-xxxxxx%'
    O-->>B: instruksi transfer / QRIS statis + countdown 24 jam
    B->>B: transfer manual, (upload bukti = dummy)
    B->>AE: konfirmasi via WhatsApp
    AE->>AD: ubah status menjadi Selesai
    AD->>DB: update ekraf_orders.status
    DB-->>O: realtime UPDATE
    O-->>B: "Pembayaran Terverifikasi"
```

#### c) Upload arsip surat (Sekum)

```mermaid
sequenceDiagram
    actor S as Sekum
    participant P as /sekum/surat
    participant ST as Storage sekum-arsip
    participant DB as surat_archives

    S->>P: pilih PDF + judul + kategori
    P->>P: validasi klien (PDF, <= 10 MB)
    P->>ST: upload kategori/timestamp_nama.pdf
    ST-->>P: ok
    P->>ST: getPublicUrl
    P->>DB: insert (doc_code DOC-xxx, file_path, file_url, status Menunggu)
    alt insert gagal
        P->>ST: remove file (rollback manual)
    end
    DB-->>P: realtime refresh
```

#### d) CS Chatbot

```mermaid
sequenceDiagram
    actor B as Pembeli
    participant W as Chat widget
    participant R as POST /api/cs-chat
    participant DB as ekraf_products
    participant G as Google Gemini

    B->>W: kirim pertanyaan
    W->>R: { messages: [...] }
    R->>DB: select name, category, variant_info, stock, price
    R->>R: susun systemInstruction (FAQ + katalog), ambil 10 pesan terakhir
    R->>G: generateContent(model, contents, temperature 0.4)
    G-->>R: text
    R-->>W: { reply }
    W-->>B: tampilkan jawaban
```

#### e) Payment gateway — **PLANNED** (belum ada di kode)

```mermaid
sequenceDiagram
    actor B as Pembeli
    participant C as Checkout page
    participant SV as Server Action / Route Handler (PLANNED)
    participant DB as Postgres
    participant PG as Payment Gateway (PLANNED)

    B->>C: buat pesanan
    C->>SV: productIds + qty + data pemesan
    SV->>DB: ambil harga resmi ekraf_products
    SV->>DB: insert order (status Menunggu Pembayaran)
    SV->>PG: create transaction
    PG-->>SV: payment URL / token
    SV-->>C: redirect ke halaman bayar
    PG->>SV: webhook notifikasi (signature diverifikasi)
    SV->>DB: update status Lunas + kurangi stok (transaksional)
    DB-->>C: realtime update ke halaman tracking
```

### 16.5 Entity Relationship Diagram

> Direkonstruksi dari kode; tipe & relasi adalah **inferensi**. `events` dan `page_views` dibaca kode tetapi tidak pernah ditulis.

```mermaid
erDiagram
    AUTH_USERS ||--o| PROFILES : "id"
    PROFILES ||--o{ KAS_TRANSACTIONS : "created_by"
    PROFILES ||--o{ PRESENSI_SESSIONS : "created_by"
    PROFILES ||--o{ EKRAF_ORDERS : "created_by (order manual)"
    PRESENSI_SESSIONS ||--o{ PRESENSI_ENTRIES : "session_id"
    EKRAF_PRODUCTS |o--o{ EKRAF_ORDERS : "product_id"

    AUTH_USERS {
        uuid id PK
        string email
    }
    PROFILES {
        uuid id PK
        string role
        string full_name
    }
    BERITA {
        uuid id PK
        string title
        string slug UK
        string category
        string author
        string status
        string image
        string link
        string excerpt
        string content
        int views
        timestamp published_at
    }
    AGENDA {
        uuid id PK
        string title
        string type
        string status
        date date
        string time
        string location
        string division
        string description
    }
    EVENTS {
        uuid id PK
        string title
        string category
        date date
        string status
    }
    BPH_MEMBERS {
        uuid id PK
        string name
        string nim
        string angkatan
        string role
        string division
        string period
        string status
        string image
    }
    ASPIRASI {
        uuid id PK
        string ticket_number
        string sentiment
        string category
        boolean is_anonymous
        string sender_name
        string sender_nim
        string message
        string status
        string admin_title
        string admin_response
        timestamp resolved_at
    }
    PAGE_VIEWS {
        uuid id PK
        string path
        string visitor_id
        string session_id
        string device
        int duration_seconds
        timestamp created_at
    }
    SITE_SETTINGS {
        string key UK
        json value
        timestamp updated_at
    }
    KAS_TRANSACTIONS {
        uuid id PK
        date transaction_date
        string description
        string type
        string category
        numeric amount
        uuid created_by FK
    }
    LPJ_SUBMISSIONS {
        uuid id PK
        string lpj_code
        string title
        string division
        date submitted_date
        numeric budget_planned
        numeric budget_used
        string status
        string notes
    }
    NOTULENSI_RAPAT {
        uuid id PK
        string notulensi_code
        string title
        string category
        date meeting_date
        string leader
        int attendees_count
        string summary
    }
    SURAT_ARCHIVES {
        uuid id PK
        string doc_code
        string title
        string category
        string uploader
        date uploaded_date
        string file_size
        string file_path
        string file_url
        string status
    }
    PRESENSI_SESSIONS {
        uuid id PK
        string session_code
        string event_name
        date session_date
        int total_members
        string status
        uuid created_by FK
    }
    PRESENSI_ENTRIES {
        uuid id PK
        uuid session_id FK
        string full_name
        string nim
        string division
        string attendance_status
        string notes
        timestamp checked_in_at
    }
    EKRAF_PRODUCTS {
        uuid id PK
        string sku
        string name
        string category
        string variant_info
        int stock
        numeric price
        numeric cost_price
        int sales_count
    }
    EKRAF_ORDERS {
        uuid id PK
        string order_code
        string customer_name
        string customer_contact
        string customer_email
        string payment_method
        uuid product_id FK
        string product_name
        int qty
        numeric unit_price
        numeric admin_fee
        numeric total_price
        date order_date
        string status
        uuid created_by FK
    }
```

### 16.6 Activity Diagrams

#### a) Siklus aspirasi mahasiswa

```mermaid
flowchart TD
    A([Mulai]) --> B[Mahasiswa buka /aspirasi]
    B --> C{Anonim?}
    C -- Ya --> D[sender_name = Anonim, NIM kosong]
    C -- Tidak --> E[Isi nama & NIM]
    D --> F[Pilih sentimen & kategori, tulis pesan]
    E --> F
    F --> G{Pesan >= 15 karakter?}
    G -- Tidak --> F
    G -- Ya --> H[Insert aspirasi status Menunggu, tiket ASP-2026-XXXX]
    H --> I[Badge Sidebar admin bertambah - realtime]
    I --> J[Admin buka /admin/aspirasi]
    J --> K[Isi judul & tanggapan, ubah status]
    K --> L{Status Selesai?}
    L -- Ya --> M[Tampil di daftar tanggapan publik]
    L -- Tidak --> N[Diproses / Ditolak]
    M --> Z([Selesai])
    N --> Z
```

#### b) Proses pesanan Ekraf (aktual)

```mermaid
flowchart TD
    A([Mulai]) --> B[Pilih produk]
    B --> C{Produk dari DB?}
    C -- Ya --> D[Varian dengan stok asli]
    C -- Tidak, tabel kosong --> E[Katalog statis, stok 50, product_id null]
    D --> F[Keranjang di localStorage]
    E --> F
    F --> G[Checkout: nama, WA, email, metode]
    G --> H[Insert ekraf_orders status Diproses]
    H --> I[Halaman instruksi bayar + countdown 24 jam]
    I --> J[Transfer / QRIS statis / COD]
    J --> K[Konfirmasi via WhatsApp]
    K --> L{Admin verifikasi}
    L -- Valid --> M[Status Selesai]
    L -- Tidak valid --> N[Status Batal]
    M --> O[Admin kirim akun/produk manual]
    O --> Z([Selesai])
    N --> Z
```

### 16.7 Deployment Diagram — **PROPOSED / INFERENSI**

Tidak ada konfigurasi deployment di repository; diagram ini disusun dari indikasi (`@vercel/analytics`, `.vercel/` di `.gitignore`, domain di metadata) dan **belum diverifikasi**.

```mermaid
flowchart LR
    User["Browser pengguna"] -->|HTTPS himatifa.or.id| CDN

    subgraph Vercel["Vercel - INFERENSI"]
        CDN["Edge / CDN<br/>aset statis public/"]
        FN["Serverless Functions<br/>RSC, Server Actions, /api/cs-chat"]
        VA["Vercel Analytics"]
    end

    subgraph SupabaseCloud["Supabase Cloud - INFERENSI"]
        SAuth["Auth"]
        SDB[("Postgres")]
        SSt[("Storage: pengurus, sekum-arsip")]
        SRt["Realtime (WebSocket)"]
    end

    GAPI["Google Gemini API"]
    GH["GitHub HIMATIFA/himatifa"]

    CDN --> FN
    FN --> SAuth & SDB
    FN --> GAPI
    User -->|anon key / JWT| SDB
    User -->|upload| SSt
    User -.->|wss| SRt
    User --> VA
    GH -.->|auto deploy? belum terverifikasi| Vercel
```

---

## 17. Environment Setup

### 17.1 Prerequisites

| Software | Versi | Catatan |
|---|---|---|
| Node.js | `^22.12` atau `^24` **[DIPERBARUI]** | Ditetapkan di `engines` (`package.json`); produksi (Vercel) & CI memakai Node 24 |
| pnpm | 12.x (`packageManager: pnpm@12.3.4`) | Aktifkan via `corepack enable` |
| Akun/akses Supabase project | — | Minta akses dari pengurus sebelumnya |
| (Opsional) Supabase CLI + Docker | — | Untuk DB lokal (`supabase/config.toml`) |
| Google AI Studio API key | — | Untuk chatbot |

### 17.2 Instalasi

```bash
git clone https://github.com/HIMATIFA/himatifa.git
cd himatifa
corepack enable
pnpm install
```

### 17.3 Environment variables **[DIPERBARUI]**

Salin `.env.example` menjadi `.env.local` (di-ignore Git). Variabel rahasia **tidak boleh** diberi prefix `NEXT_PUBLIC_`.

| Variabel | Wajib | Sisi | Keterangan |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Ya | publik | URL project Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Ya (salah satu) | publik | Akses dibatasi RLS |
| `SUPABASE_SECRET_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | Ya, untuk alur publik (salah satu) | **server** | Dipakai checkout, pelacakan pesanan, aspirasi, kontak, presensi, dan rate limit. Tanpa ini, fitur tersebut menampilkan "tidak tersedia". |
| `RATE_LIMIT_SECRET` | Disarankan | **server** | Kunci HMAC untuk menyamarkan IP/email di tabel rate limit. Bila kosong, memakai secret key. |
| `GEMINI_API_KEY` | Untuk chatbot | **server** | — |
| `GEMINI_MODEL` | Opsional | server | Default `gemini-3.5-flash-lite` |
| `CHAT_DAILY_LIMIT` | Opsional | server | Kuota harian global chatbot (default 1500) |

### 17.4 Koneksi database

Aplikasi terhubung ke Supabase melalui dua variabel `NEXT_PUBLIC_SUPABASE_*`. Tidak ada koneksi Postgres langsung.

### 17.5 Migration **[DIPERBARUI]**

Skema kini diversikan di `supabase/migrations/`: 6 file idempoten yang direkonstruksi dari kode.

| File | Isi |
|---|---|
| `*_baseline_schema.sql` | Tabel dasar (`create table if not exists`, tidak mengubah tabel produksi yang sudah ada). |
| `*_security_core.sql` | Schema `private`, helper otorisasi (role + MFA/AAL2), rate limiter, audit log. |
| `*_schema_hardening.sql` | Kolom token & bukti bayar, constraint integritas (NOT VALID), unique index, tabel `contact_messages` (+ realtime). |
| `*_rls_policies.sql` | RLS *deny-by-default* + grant per kolom. Policy lama dihapus lalu dibuat ulang. |
| `*_business_logic.sql` | Trigger harga/stok, kode CSPRNG, RPC publik (pesanan, aspirasi, presensi). |
| `*_storage.sql` | Bucket `pengurus` (publik), `sekum-arsip` & `ekraf-bukti` (privat), beserta policy dan batas ukuran/MIME. |

- **Uji lokal:** `pnpm test:db` (PGlite, tanpa Docker).
- **Penerapan ke produksi:** ikuti runbook §3 (backup → staging → `supabase db push`).
- **Membandingkan dengan skema produksi:** gunakan `supabase db dump -f prod-schema.sql`, yang hanya membaca. Jangan memakai `supabase db pull`, karena perintah itu dapat menulis riwayat migrasi di database produksi.

### 17.6 Development server

```bash
pnpm dev     # http://localhost:3000
pnpm build   # build production
pnpm start   # menjalankan hasil build
```

Akun dashboard: buat user di Supabase Auth, lalu tambahkan baris `profiles` (`id` = user id, `role` ∈ `admin|sekum|bendum|adminekraf`, `full_name`). Tanpa baris `profiles`, login ditolak.

---

## 18. Development Workflow

### 18.1 Memahami struktur

1. Baca §8.3 (peta modul → file).
2. Mulai dari `components/layout/Sidebar.tsx` untuk melihat semua menu dashboard dan role.
3. Untuk tiap modul dashboard, satu file `page.tsx` berisi: interface tipe → pembuatan Supabase client → guard role (jika ada) → fetch + realtime subscription → handler CRUD → JSX.

### 18.2 Menambahkan halaman

- **Publik:** buat `app/(public)/<nama>/page.tsx` (+ `layout.tsx` untuk `metadata` jika page adalah client component). Tambahkan ke `navLinks` (`app/data.ts`), `app/sitemap.ts`, dan `PUBLIC_PAGES_CONFIG` (`app/utils/maintenance.ts`) agar bisa di-maintenance.
- **Dashboard:** buat `app/(dashboard)/<role>/<nama>/page.tsx`, tambahkan item di `NavSection` pada `Sidebar.tsx`, **dan** tambahkan guard role (sampai RBAC server-side diaktifkan). Tambahkan prefix baru ke `app/robots.ts`.

### 18.3 Menambahkan komponen

- Komponen layout bersama → `components/layout/`.
- Komponen UI generik → `components/ui/` (shadcn: `pnpm dlx shadcn@latest add <komponen>`, config `components.json` sudah ada).
- Ikuti token di `design.md`. Gunakan `cn()` dari `lib/utils.ts`.

### 18.4 Membuat/mengubah API

- Logika yang butuh rahasia, validasi harga, atau hak istimewa → **Route Handler** (`app/api/<nama>/route.ts`) atau **Server Action** (`app/actions/<nama>.ts`) dengan `createClient()` dari `app/utils/supabase/server.ts`.
- Jangan menaruh secret di variabel `NEXT_PUBLIC_*`.

### 18.5 Mengubah database

1. Pastikan schema sudah di-pull (§17.5).
2. `supabase migration new <nama>` → tulis SQL (tabel, index, RLS, trigger).
3. Uji di lokal (`supabase start`, `supabase db reset`), lalu `supabase db push` ke project setelah review.
4. Regenerate tipe TypeScript dan perbarui interface di halaman terkait.
5. Jika tabel butuh realtime, tambahkan ke publikasi `supabase_realtime`.

### 18.6 Integrasi layanan eksternal

- Simpan kunci di env server-only, panggil dari Route Handler/Server Action.
- Untuk webhook (mis. payment), buat Route Handler `POST` yang memverifikasi signature dan menulis DB dengan kredensial server (bukan anon).

### 18.7 Menambahkan fitur baru — checklist

- [ ] Tabel + RLS via migration
- [ ] Halaman + menu Sidebar + guard role
- [ ] Validasi input di server (bukan hanya klien)
- [ ] Update sitemap/robots/maintenance config bila halaman publik
- [ ] Uji manual per role

---

## 19. Testing & Verification

> **[DIPERBARUI 2026-12-10]**

| Perintah | Isi |
|---|---|
| `pnpm typecheck` | `next typegen` (tipe route + `next-env.d.ts`, yang tidak di-commit), lalu `tsc --noEmit` |
| `pnpm lint` | ESLint 9 (flat config, `eslint-config-next` core-web-vitals + typescript, ditambah aturan keamanan). Hasil: 0 error. |
| `pnpm test` | 69 unit test (`tests/unit`): role, CSP, validasi, privasi/CSV, rate limit, request, db-errors, helper berita, penyusunan input chatbot. |
| `pnpm test:db` | 66 test RLS & logika bisnis di Postgres (PGlite, `tests/db`): matriks akses per role, RPC publik, trigger harga/stok, idempotensi migrasi. |
| `pnpm check` | typecheck + lint + seluruh test |

- **CI** (`.github/workflows/ci.yml`): menjalankan semua perintah di atas + `pnpm build` di setiap push/PR.
- **Security** (`security.yml`): gitleaks, `pnpm audit`, dan CodeQL; juga terjadwal setiap minggu.
- **Belum ada:** E2E otomatis (Playwright) untuk alur publik & dashboard. Untuk sementara, verifikasi runtime mengikuti checklist runbook §5.

---

## 20. Deployment Guide

> **[DIPERBARUI 2026-12-10]**

Panduan lengkap: [`docs/SECURITY_RUNBOOK.md`](docs/SECURITY_RUNBOOK.md).

| Item | Nilai |
|---|---|
| Platform | Vercel + Supabase Cloud |
| Node.js | 24.x (dari `engines`) |
| Install / Build | `pnpm install --frozen-lockfile` / `pnpm build` |
| Env produksi | §17.3 & `.env.example` |
| Urutan rilis hardening | backup → gladi di staging → env → maintenance → `supabase db push` → deploy → konfigurasi Supabase → verifikasi (runbook §3–§5) |
| Pasca-deploy | runbook §5: header, gerbang dashboard, RLS anon, alur publik, CSP |

**Tetap perlu dikonfirmasi dengan pengelola sebelumnya:**

- pemilik akun Vercel & Supabase;
- apakah auto-deploy dari `main` aktif;
- domain/DNS;
- Site URL & Redirect URL Supabase Auth;
- kepemilikan API key Gemini (billing).

---

## 21. Technical Debt & Known Limitations

> **[DIPERBARUI 2026-12-10]**

| # | Item | Status |
|---|---|---|
| 1 | Middleware RBAC tidak aktif | ✅ `proxy.ts` + guard server |
| 2 | Schema/RLS tidak diversikan | ✅ `supabase/migrations/` |
| 3 | `ignoreBuildErrors`, tanpa lint/test/CI | ✅ |
| 4 | Halaman publik client-side | ⚠️ Sebagian: `/news` & `/news/[slug]` kini SSR; halaman lain masih fetch di browser. |
| 5 | Supabase client dibuat ulang per halaman; tipe DB diduplikasi | ⚠️ Sebagian: client terpusat di `lib/supabase/*`; `database.types.ts` belum di-generate. |
| 6 | File sangat besar | ⏳ |
| 7 | Dead code di `app/data.ts` | ⏳ |
| 8 | Pesanan tanpa tabel header/detail | ⏳ Multi-item tetap berupa baris bersufiks, dibaca server lewat token. |
| 9 | Kode acak pendek | ✅ CSPRNG + UNIQUE |
| 10 | `events` vs `agenda` | ⏳ |
| 11 | Mockup | ⚠️ Form kontak & bukti bayar ✅; media, kategori, dan setelan umum ⏳ |
| 12 | Data operasional hard-coded | ⏳ |
| 13 | `images.unoptimized: true` | ⏳ Aset BPI & `bg.webp` sudah dikompres manual; `oscar.mp4` (±10 MB) belum. |
| 14 | Nama package `my-project` | ✅ `himatifa-web` |
| 15 | `.idea/`, `tsbuildinfo`, SRS `.md`, tanpa README | ✅ |
| 16 | `shadcn` sebagai runtime dependency | ✅ Dipindah ke devDependencies |
| 17 | 68 warning ESLint (`set-state-in-effect`, `no-img-element`, dll.) | ⏳ Bukan error; dibersihkan bertahap. |
| 18 | Gambar showcase (`showcase-1..3.jpg`) belum ada | ⏳ Konten; UI menampilkan placeholder. |

---

## 22. Recommended Development Roadmap

Urutan mempertimbangkan dependency teknis → risiko keamanan → dampak operasional → kebutuhan organisasi → kompleksitas. **Tidak ada estimasi waktu** karena kapasitas tim dan kondisi Supabase production belum diketahui.

### Fase 0 — Akses & Baseline (prasyarat semua pekerjaan)

**0.1 Serah terima akses & ekspor schema**
- **Tujuan:** memperoleh kondisi DB aktual sebagai sumber kebenaran.
- **Kondisi saat ini:** schema/RLS tidak ada di repo.
- **Prasyarat:** akses owner/developer ke Supabase, Vercel, GitHub, Google AI Studio.
- **Modul terdampak:** semua.
- **File:** `supabase/migrations/*` (baru), `lib/database.types.ts` (baru), `.env.example` (baru), `README.md` (baru).
- **Risiko:** salah menjalankan `db push`/`reset` ke production — gunakan hanya `db pull`.
- **DoD:** schema + RLS + storage policy ter-commit; `.env.example` ada; dokumen ini diperbarui dengan hasil verifikasi.

### Fase 1 — Keamanan (P1)

**1.1 Aktifkan RBAC server-side**
- **Tujuan:** menegakkan role per route di server.
- **Kondisi:** `app/middleware.ts` tidak aktif; layout hanya cek login.
- **Prasyarat:** 0.1.
- **Modul:** seluruh dashboard.
- **File:** `proxy.ts`/`middleware.ts` di root (baru), `app/utils/supabase/middleware.ts`, `app/(dashboard)/layout.tsx` atau layout per segmen, `app/actions/auth.ts` (mapping `ekraf`).
- **Risiko:** salah konfigurasi `matcher` dapat mengunci semua user / memperlambat halaman publik.
- **DoD:** role `bendum` yang membuka `/admin/berita` diarahkan ke `/bendum/kas` oleh server; diuji untuk 4 role × semua prefix.

**1.2 Audit & perbaiki RLS + Storage policy**
- **Tujuan:** DB menolak operasi di luar hak role.
- **Kondisi:** tidak diketahui.
- **Prasyarat:** 0.1.
- **Modul:** semua tabel & 2 bucket.
- **File:** migration baru.
- **Risiko:** policy terlalu ketat mematahkan halaman publik (berita, agenda, katalog, aspirasi, maintenance).
- **DoD:** setiap tabel punya policy tertulis per role; anon hanya membaca kolom non-PII; signup publik dinonaktifkan; diuji dengan akun tiap role + anon via REST langsung.

**1.3 Lindungi PII**
- **Tujuan:** menutup R3.
- **File:** `app/(layanan)/aspirasi/page.tsx` (pilih kolom eksplisit / view publik), `app/(shop)/ekrafstore/orders/[id]/page.tsx` (akses via server + token), `app/(dashboard)/sekum/surat/page.tsx` (signed URL).
- **DoD:** anon tidak dapat membaca `sender_nim`, kontak/email pembeli, atau PDF arsip tanpa otorisasi.

### Fase 2 — Ekraf Store: integritas pesanan → payment gateway

**2.1 Pembuatan pesanan di server**
- **Tujuan:** harga & total dihitung dari DB.
- **Kondisi:** insert anon dari klien.
- **Prasyarat:** 1.2.
- **File:** `app/actions/ekraf.ts` atau `app/api/orders/route.ts` (baru), `checkout/page.tsx`, migration (kode order unik, opsional tabel `ekraf_order_items`).
- **Risiko:** perubahan struktur pesanan memengaruhi `adminekraf/page.tsx` & halaman tracking.
- **DoD:** memanipulasi `localStorage` tidak mengubah harga tersimpan; kode order unik dijamin constraint DB.

**2.2 Integrasi payment gateway** *(pekerjaan #1)*
- **Tujuan:** pembayaran otomatis terverifikasi.
- **Prasyarat:** 2.1; keputusan organisasi soal provider, legalitas merchant, dan biaya.
- **File:** route handler create-transaction & webhook (baru), `orders/[id]/page.tsx`, `adminekraf/page.tsx`, migration (kolom status pembayaran, referensi transaksi).
- **Risiko:** webhook tanpa verifikasi signature; double-processing; secret bocor.
- **DoD:** pembayaran sukses di sandbox mengubah status otomatis via webhook terverifikasi; idempoten; stok berkurang secara transaksional; mode manual tetap tersedia sebagai fallback (bila diputuskan).

**2.3 Stok & sales_count otomatis**
- **DoD:** status `Selesai` mengurangi `stock` dan menambah `sales_count` tepat sekali (trigger/fungsi DB), tidak bisa minus.

**2.4 Hardening chatbot** *(pekerjaan #2)*
- **File:** `app/api/cs-chat/route.ts`.
- **DoD:** env terverifikasi di production; rate limit per IP; batas panjang pesan & jumlah history; FAQ dipindah ke `site_settings` (opsional).

### Fase 3 — Pengisian data operasional *(pekerjaan #3–#6)*

Tidak membutuhkan pengembangan fitur, hanya input lewat dashboard setelah Fase 1 (agar data sensitif tidak terekspos).

| Data | Lokasi input | DoD |
|---|---|---|
| Foto & data pengurus | `/admin/bph` | Semua pengurus aktif punya foto; bucket `pengurus` terverifikasi |
| Foto BPI di `/about` | `public/bpi/*` + `app/data.ts` (butuh perubahan kode) | Foto & nama sesuai periode berjalan |
| Kas Bendum | `/bendum/kas` | Saldo cocok dengan pembukuan fisik |
| Arsip surat Sekum | `/sekum/surat` | Semua dokumen periode berjalan terunggah & terverifikasi |
| Produk Ekraf | `/adminekraf` | Katalog DB tidak kosong (fallback statis tidak tampil); harga & stok benar |
| Link akademik & showcase | `app/data.ts`, `public/` | Tidak ada `href: '#'`; gambar showcase ada |

### Fase 4 — Melengkapi fitur yang parsial

| Pekerjaan | File utama | DoD |
|---|---|---|
| Check-in presensi `/presensi/[code]` | `app/presensi/[code]/page.tsx` (baru), `sekum/presensi/page.tsx`, RLS `presensi_entries` | Scan QR → isi kehadiran → muncul realtime; satu NIM satu entri per sesi; sesi `Selesai` menolak entri |
| Form kontak | `contact/page.tsx`, tabel/email baru | Pesan tersimpan/terkirim dan dapat dibaca admin |
| Analytics | tracker (komponen/route baru), `admin/analytics`, `admin/page.tsx` | `page_views` terisi; overview memakai tabel yang benar (`agenda`) |
| Media & kategori | `admin/media`, `admin/kategori` | Terhubung Storage/DB atau dihapus dari menu |
| Pengaturan umum | `admin/pengaturan` | Disimpan ke `site_settings` dan dipakai Footer/kontak |
| Upload bukti bayar (jika tetap manual) | `orders/[id]/page.tsx`, bucket private | Bukti tersimpan & terlihat admin ekraf |
| Badge sidebar | `Sidebar.tsx` | Tidak ada angka hard-coded |

### Fase 5 — Kualitas & maintainability

- Hapus `ignoreBuildErrors`, tambahkan ESLint, `tsc --noEmit`, dan CI GitHub Actions.
- Test (lihat §19).
- Refactor: helper `createBrowserClient` bersama, tipe dari `database.types.ts`, pecah file besar, hapus dead code di `app/data.ts`.
- Rapikan repo: `.gitignore` untuk `.idea/` & `*.tsbuildinfo`, rename SRS ke `.docx`, ganti nama package.

---

## 23. Handover Checklist

### Verifikasi lanjutan

- [ ] `pnpm install && pnpm dev` berjalan dengan `.env.local` sendiri
- [ ] Schema, RLS, storage policy di-pull dan ter-commit (§17.5)
- [ ] Tabel `events` dan `page_views` ada atau tidak? (§9)
- [ ] Ada trigger stok untuk `ekraf_orders`? (§15 R10)
- [ ] Bucket `pengurus` & `sekum-arsip` ada; public/private?
- [ ] Signup publik Supabase production dinonaktifkan?
- [ ] Tabel realtime terdaftar di publikasi
- [ ] Chatbot berfungsi di production
- [ ] Uji login dan akses setiap role ke setiap route
- [ ] Cek isi `Product Requirement Document.docx`, `rancangan arsitektur web.docx`, dan SRS (rename ke `.docx`) terhadap kondisi aktual

### Setelah hardening (2026-12-10): wajib sebelum/sesudah rilis

- [ ] Backup + gladi migrasi di staging (runbook §3.1–3.2)
- [ ] Env Vercel lengkap; secret key hanya untuk Production dan ditandai Sensitive (runbook §3.3)
- [ ] `supabase db push` ke produksi + deploy dalam satu jendela rilis (runbook §3.4)
- [ ] Signup publik mati, kebijakan password diatur, TOTP aktif, bucket privat (runbook §4.1)
- [ ] Branch protection + required checks + private vulnerability reporting (runbook §4.3)
- [ ] Verifikasi pasca-deploy (runbook §5)
- [ ] Semua staf mendaftar MFA → aktifkan "Wajibkan MFA" (runbook §6.2)
- [ ] Tinjau dokumen `sekum-arsip` yang pernah publik

### Kondisi repository saat audit

- [x] Branch `main` bersih, sinkron dengan `origin/main` pada commit `04eb09f`
- [x] `.env.local` tidak ter-commit (dicek di riwayat Git)
- [x] Tidak ada secret di source code (hanya nama variabel env)
- [x] README, `.env.example`, `SECURITY.md`, dan runbook ditambahkan (2026-12-10)

---

*Dokumen ini dihasilkan dari audit statis. Seluruh butir bertanda **[BELUM TERVERIFIKASI]** harus dikonfirmasi melalui Supabase Dashboard, hosting, atau pengujian runtime sebelum dijadikan dasar keputusan.*

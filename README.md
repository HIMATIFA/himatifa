# Website & SIM HIMATIFA UMSURA

Website resmi Himpunan Mahasiswa Informatika Universitas Muhammadiyah Surabaya beserta sistem informasi internal pengurus.

- **Portal publik:** berita, agenda, struktur pengurus, aspirasi, showcase, layanan akademik.
- **Ekraf Store:** dilengkapi chatbot CS.
- **Dashboard per role:** `admin` (Ketua Himpunan), `sekum`, `bendum`, `adminekraf`, `medkom` (Kepala Departemen Medkominfo), `medkom_staf` (staf Medkominfo).

**Stack:** Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · Supabase (Auth, Postgres + RLS, Storage, Realtime) · Gemini (`@google/genai`) · Vercel.

## Mulai cepat

Prasyarat: Node `^22.12` atau `^24`, dan pnpm 12 (`corepack enable`).

```bash
pnpm install
cp .env.example .env.local   # isi nilainya; lihat komentar di file
pnpm dev                     # http://localhost:3000
```

Akun dashboard dibuat lewat undangan di Supabase Auth, ditambah baris `profiles` yang berisi role-nya (lihat `docs/SECURITY_RUNBOOK.md` §6).

## Perintah

| Perintah | Fungsi |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | Pengembangan / build produksi / menjalankan hasil build |
| `pnpm typecheck` | Pemeriksaan TypeScript |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit test |
| `pnpm test:db` | Uji RLS & logika database (PGlite, tanpa Docker) |
| `pnpm check` | Typecheck + lint + seluruh test (sama dengan CI) |

## Struktur singkat

| Path | Isi |
|---|---|
| `app/(public)`, `app/(layanan)`, `app/(shop)` | Halaman publik |
| `app/(dashboard)` | Dashboard pengurus (dilindungi `requireStaff`/`requireRole`) |
| `app/actions/` | Server Actions (validasi zod + rate limit) |
| `lib/` | Auth, keamanan, klien Supabase, helper konten |
| `proxy.ts` | Refresh sesi, CSP nonce, gerbang dashboard |
| `supabase/migrations/` | Skema, RLS, fungsi, dan storage policy |
| `tests/` | Unit test & uji database |

## Dokumentasi

- [`PROJECT_HANDOVER.md`](PROJECT_HANDOVER.md): serah terima teknis lengkap. Mulailah dari §0 untuk status terkini.
- [`docs/SECURITY_RUNBOOK.md`](docs/SECURITY_RUNBOOK.md): langkah deploy, konfigurasi produksi, dan operasional.
- [`SECURITY.md`](SECURITY.md): kebijakan keamanan & cara melaporkan kerentanan.
- [`design.md`](design.md): panduan desain UI.

## Keamanan

Temukan celah keamanan? **Jangan buka issue publik.** Laporkan lewat tab **Security → Report a vulnerability** (lihat [`SECURITY.md`](SECURITY.md)).

# Kebijakan Keamanan — Website & SIM HIMATIFA UMSURA

## Melaporkan kerentanan

**Jangan membuka issue publik** untuk masalah keamanan.

1. Buka tab **Security → Report a vulnerability** di repository ini (GitHub *private vulnerability reporting*). Laporan hanya terlihat oleh maintainer.
2. Sertakan: halaman/endpoint terdampak, langkah reproduksi atau PoC, dampak yang diamati, dan kontak untuk tindak lanjut.
3. Batasi pengujian seperlunya untuk membuktikan masalah: jangan mengakses, mengubah, atau menyimpan data orang lain, dan jangan melakukan uji beban/DoS.

> Maintainer: aktifkan fitur ini di **Settings → Code security → Private vulnerability reporting**.

Target penanganan (upaya terbaik pengurus, bukan SLA kontraktual):

| Tahap | Target |
|---|---|
| Konfirmasi laporan diterima | 3 hari kerja |
| Triase & penetapan tingkat keparahan | 7 hari kerja |
| Perbaikan Critical / High | 7 / 30 hari |
| Perbaikan Medium / Low | rilis terjadwal berikutnya |

Kami tidak akan mengambil tindakan terhadap pelapor yang beritikad baik dan mengikuti kebijakan ini.

### Cakupan

- **Termasuk:** domain produksi `himatifa.or.id`, dashboard pengurus, Server Actions & route `/api/*`, serta kebijakan RLS/storage di `supabase/migrations/`.
- **Tidak termasuk:** serangan volumetrik/DoS, rekayasa sosial terhadap pengurus, temuan pemindai otomatis tanpa dampak nyata, dan layanan pihak ketiga (Vercel, Supabase, Google). Laporkan temuan pihak ketiga langsung ke vendornya.

## Arsitektur keamanan (ringkas)

| Lapisan | Kontrol | Lokasi |
|---|---|---|
| HTTP / edge | CSP berbasis nonce + `strict-dynamic` tanpa `unsafe-eval`, HSTS, `frame-ancestors 'none'`, COOP, Permissions-Policy; laporan pelanggaran CSP ke `/api/csp-report` | `proxy.ts`, `lib/security/csp.ts`, `lib/security/headers.mjs` |
| Sesi & gerbang dashboard | Sesi Supabase di-refresh di proxy. Setiap segmen dashboard memanggil `requireStaff`/`requireRole` di server. Role dibaca dari tabel `profiles`, tidak pernah dari `user_metadata`. | `lib/auth/staff.ts`, `app/(dashboard)/**/layout.tsx` |
| Autentikasi | Pendaftaran publik dimatikan; password ≥ 12 karakter; TOTP MFA (AAL2) yang dapat diwajibkan untuk seluruh staf; lockout progresif per akun dan per IP | `app/actions/auth.ts`, `app/login/**` |
| Database | RLS *deny-by-default* dengan grant per kolom; fungsi `SECURITY DEFINER` dengan `search_path` kosong; harga, stok, dan kode dihitung trigger; audit log append-only | `supabase/migrations/` |
| Alur publik | Server Actions dengan validasi zod; rate limit berbasis database (IP & email di-HMAC); honeypot; token pelacakan pesanan di fragmen URL; masking data pribadi | `app/actions/*`, `lib/security/*` |
| File | Bucket `sekum-arsip` & `ekraf-bukti` privat (signed URL 60 detik); tipe file dideteksi dari *magic bytes*; batas ukuran | `supabase/migrations/*_storage.sql`, `app/actions/ekraf.ts` |
| Konten & ekspor | JSON-LD di-escape; URL eksternal berita hanya http(s); escape *CSV formula injection*; halaman error tidak menampilkan detail teknis di produksi | `components/seo/JsonLd.tsx`, `lib/content/`, `lib/client/csv.ts`, `app/error.tsx` |
| Supply chain | Lockfile beku; `pnpm audit`; Dependabot; gitleaks; CodeQL; GitHub Actions di-pin ke commit SHA | `.github/` |

## Pengelolaan rahasia

- Rahasia **tidak pernah** diberi prefix `NEXT_PUBLIC_`, karena prefix itu menyalin nilainya ke bundle browser.
- `SUPABASE_SECRET_KEY` / `SUPABASE_SERVICE_ROLE_KEY`, `RATE_LIMIT_SECRET`, dan `GEMINI_API_KEY`:
  - hanya disimpan di environment server Vercel dan ditandai *Sensitive*;
  - tidak pernah di-commit atau dikirim lewat chat.
- Semua `.env*` di-ignore Git. Gunakan `.env.example` sebagai template.
- Gitleaks memindai seluruh riwayat Git pada setiap push/PR. Jika ada rahasia yang ter-commit, **rotasi kuncinya dulu**, baru bersihkan riwayatnya.
- Akses ke Vercel, Supabase, Google AI Studio, dan GitHub ditinjau setiap pergantian kepengurusan (lihat runbook §8).

## Respons insiden (ringkas)

1. **Kendalikan:**
   - rotasi kunci yang terdampak;
   - cabut sesi pengguna terkait;
   - nonaktifkan akun staf yang dicurigai (hapus barisnya di `profiles`).
2. **Selidiki** dari:
   - tabel `audit_log` (Admin → Audit Log);
   - log Vercel, termasuk `[csp-violation]` dan *Digest ID* dari halaman error;
   - log Auth & API Supabase.
3. **Pulihkan:** deploy perbaikan, dan restore data dari backup bila perlu.
4. **Laporkan & pelajari:**
   - Bila data pribadi bocor, UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (Pasal 46) mewajibkan pemberitahuan tertulis paling lambat 3 × 24 jam kepada subjek data dan lembaga terkait.
   - Catat kronologi dan langkah pencegahan.

Langkah operasional lengkap: [docs/SECURITY_RUNBOOK.md](docs/SECURITY_RUNBOOK.md).

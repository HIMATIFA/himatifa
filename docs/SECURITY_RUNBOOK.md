# Runbook Keamanan & Deployment — HIMATIFA

Untuk maintainer yang men-deploy rilis *hardening* keamanan (branch `security/enterprise-hardening`) ke produksi, lalu mengoperasikannya sehari-hari.

> **Urutan singkat:** backup → gladi di staging → siapkan env → umumkan & aktifkan maintenance → migrasi → deploy → konfigurasi Supabase → verifikasi → matikan maintenance → aktivasi MFA staf.

---

## 1. Perubahan yang memengaruhi deploy

| Perubahan | Konsekuensi |
|---|---|
| Alur publik (checkout, pelacakan pesanan, upload bukti bayar, aspirasi, formulir kontak, presensi) berjalan lewat Server Actions dengan *service role*. | `SUPABASE_SECRET_KEY` (atau `SUPABASE_SERVICE_ROLE_KEY`) **wajib** ada di server. Tanpa itu, fitur-fitur ini menampilkan pesan "layanan tidak tersedia": aman, tetapi tidak berfungsi. |
| RLS *deny-by-default* + grant per kolom. | Aplikasi **versi lama tidak kompatibel** dengan skema baru karena akses anon langsung kini ditolak. Sebaliknya, aplikasi baru membutuhkan fungsi dan tabel baru. Migrasi dan deploy harus dilakukan berpasangan dalam satu jendela waktu. |
| Bucket `sekum-arsip` menjadi privat. | URL publik lama ke arsip berhenti berfungsi. Dashboard memakai signed URL 60 detik, dan tautan lama di `surat_archives.file_url` dikonversi otomatis ke path. **Anggap dokumen yang dulu publik sudah pernah terekspos.** |
| Pendaftaran akun publik dimatikan. | Akun staf hanya dibuat lewat undangan (§6). |
| `app/middleware.ts` → `proxy.ts`. | Gerbang dashboard kini benar-benar berjalan. Halaman staf tidak bisa dibuka tanpa sesi dan role yang sesuai. |
| Migrasi `20261210000500_features.sql`: pendaftaran agenda, analytics, kategori, bucket `media`, profil situs. | <ul><li>Tabel baru `event_registrations` (PII: nama, NIM, WA), hanya terbaca admin.</li><li>`page_views` mulai terisi dari `/api/track`.</li><li>Bucket publik `media` (5 MB; JPG/PNG/WebP/GIF/PDF, tanpa SVG), hanya admin yang bisa menulis.</li><li>Kunci `site_profile` & `site_features` di `site_settings` kini terbaca publik; jangan simpan data rahasia di sana.</li></ul> |
| Pembayaran QRIS menjadi **dinamis**. | Nominal terisi otomatis dari total pesanan di database (payload EMVCo dibangkitkan di server dari QRIS statis HIMATIFA, NMID `ID1026574233668`). Pesanan QRIS baru tercatat dengan `payment_method = 'QRIS'`. Verifikasi pembayaran **tetap manual** (§9). |
| Berita punya halaman detail `/news/<slug>` dan masuk sitemap. | Slug berita yang sudah ada otomatis memiliki URL publik. Pastikan hanya berita berstatus `Published` yang memang layak tayang. |

## 2. Prasyarat

- Akses Owner/Admin ke project Supabase dan project Vercel.
- Supabase CLI versi 2 ke atas (`supabase --version`). `psql` diperlukan bila ingin gladi dengan data asli.
- Node `^22.12` atau `^24` dan pnpm 12 (`corepack enable`).
- Semua check di PR berwarna hijau: workflow **CI** dan **Security**.

## 3. Langkah deploy

### 3.1 Backup (wajib)

1. Supabase Dashboard → **Database → Backups**: pastikan ada backup terbaru. Gunakan PITR bila paket mendukung.
2. Buat dump manual. Simpan secara terenkripsi di luar repo: dump ini **berisi data pribadi**.

   ```bash
   supabase link --project-ref <PROJECT_REF>
   supabase db dump --role-only -f backup/roles.sql
   supabase db dump -f backup/schema.sql
   supabase db dump --data-only -f backup/data.sql
   ```

3. Unduh isi bucket `sekum-arsip` bila belum ada salinannya.

### 3.2 Gladi di staging (sangat disarankan)

`pnpm test:db` sudah menguji migrasi terhadap fixture "database lama", termasuk menjalankan ulang seluruh migrasi. Untuk menguji terhadap data asli:

1. Buat project Supabase sementara (staging).
2. Restore dump produksi:

   ```bash
   psql "<STAGING_DB_URL>" -f backup/roles.sql -f backup/schema.sql -f backup/data.sql
   ```

3. Terapkan migrasi ke staging:

   ```bash
   supabase link --project-ref <STAGING_REF>
   supabase db push
   ```

4. Perhatikan `NOTICE` di output. Contohnya, unique index dilewati karena masih ada data duplikat: bereskan datanya, lalu jalankan `supabase db push` lagi.
5. Jalankan aplikasi lokal yang diarahkan ke staging (`.env.local`) dan uji alur di §5.
6. **Hapus project staging** setelah selesai, karena berisi salinan data pribadi.

### 3.3 Environment variables (Vercel → Settings → Environment Variables)

Template lengkap ada di `.env.example`.

| Variabel | Environment | Sifat |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Production, Preview | publik |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` *atau* `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Production, Preview | publik (dibatasi RLS) |
| `SUPABASE_SECRET_KEY` *atau* `SUPABASE_SERVICE_ROLE_KEY` | **Production saja** | rahasia, tandai *Sensitive* |
| `RATE_LIMIT_SECRET` | Production | rahasia, minimal 32 byte acak (lihat di bawah tabel) |
| `GEMINI_API_KEY` | Production | rahasia |
| `GEMINI_MODEL`, `CHAT_DAILY_LIMIT` | Production | konfigurasi |
| `QRIS_STATIC_PAYLOAD` | Production (opsional) | publik. Isi teks QRIS statis merchant (hasil decode gambar QR) **hanya** bila QRIS HIMATIFA diganti. Tanpa variabel ini dipakai QRIS bawaan di `lib/payments/merchant.ts`. Payload divalidasi (struktur TLV + CRC); bila tidak valid, server menolak memakainya dan halaman pesanan kembali ke gambar statis. |

Membuat nilai `RATE_LIMIT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

- **Preview deployment** sebaiknya memakai project Supabase terpisah, atau tidak diberi secret key sama sekali. Tanpa secret key, fitur publik menampilkan "tidak tersedia", dan itu aman.
- **Versi Node:** Vercel membaca `engines.node` (`^22.12.0 || ^24.0.0`) sehingga memakai Node 24.x. Pastikan Settings → Build & Deployment → Node.js Version tidak bertentangan.

### 3.4 Jendela rilis

1. Umumkan jadwal ke pengurus, karena dashboard tidak dapat dipakai beberapa menit.
2. Admin → Pengaturan → aktifkan **mode maintenance**. Ini hanya menampilkan pemberitahuan di halaman publik, tidak memblokir akses.
3. Terapkan migrasi ke produksi:

   ```bash
   supabase link --project-ref <PROJECT_REF>
   supabase migration list   # 7 migrasi 20261210* harus berstatus belum diterapkan
   supabase db push
   ```

   Semua file migrasi idempoten. Bila gagal di tengah, perbaiki penyebabnya lalu jalankan ulang `supabase db push`.
4. **Segera** merge PR ke `main` (Vercel auto-deploy) atau jalankan `vercel deploy --prod`. Jeda antara langkah 3 dan 4 harus sesingkat mungkin.
5. Lakukan konfigurasi Supabase di §4, lalu verifikasi sesuai §5.
6. Matikan mode maintenance.

> ⚠️ **Jangan menjalankan `supabase config push`.** `supabase/config.toml` berisi nilai untuk pengembangan lokal, misalnya `site_url = "http://127.0.0.1:3000"`, yang akan merusak pengalihan Auth di produksi. Pengaturan Auth produksi dilakukan lewat Dashboard (§4).

## 4. Konfigurasi platform (produksi)

### 4.1 Supabase Dashboard

Nama menu bisa sedikit berbeda antar versi Dashboard. Bila tidak ketemu, cari nama pengaturannya.

| Area | Pengaturan |
|---|---|
| Authentication → Sign In / Providers | **Allow new users to sign up: OFF**. Provider email tetap aktif. |
| Kebijakan password | <ul><li>Minimum length **12**</li><li>Requirements: **lowercase, uppercase & digits**</li><li>*Secure password change* **ON**</li><li>*Leaked password protection* **ON** (bila paket mendukung)</li></ul> |
| Authentication → Multi-Factor | **TOTP: enabled** (enroll & verify). |
| Authentication → Sessions | Deteksi & pencabutan refresh token yang bocor **ON**. Opsional (paket berbayar): batas umur sesi & batas inaktivitas. |
| Authentication → URL Configuration | Site URL `https://himatifa.or.id`. Redirect URLs hanya domain milik sendiri, tanpa wildcard luas. |
| Project Settings → Data API | *Exposed schemas* hanya `public` (dan `graphql_public`). **Jangan pernah** mengekspos schema `private`. |
| Database → Extensions | Opsional: nonaktifkan `pg_graphql`, karena aplikasi tidak memakai GraphQL. |
| Storage | `sekum-arsip` & `ekraf-bukti` **Private**; `pengurus` Public. |
| Database → Publications | `supabase_realtime` memuat `contact_messages` (ditambahkan migrasi) dan tabel dashboard lain yang sudah ada. |
| Advisors → Security Advisor | Jalankan, lalu tindak lanjuti semua peringatan. |
| Project Settings → Database | *Enforce SSL* **ON**. Batasi *Network restrictions* bila koneksi langsung ke DB hanya dipakai maintainer. |

### 4.2 Vercel

- **Deployment Protection:** *Vercel Authentication* aktif untuk Preview deployment.
- Variabel rahasia ditandai **Sensitive**, dan hanya anggota yang perlu yang punya akses ke project.

### 4.3 GitHub (repository settings)

- **Ruleset/branch protection untuk `main`:**
  - wajib lewat Pull Request, minimal 1 approval;
  - wajib lulus check `Typecheck · Lint · Test · Build`, `Secret scanning (gitleaks)`, `Audit dependency`, `CodeQL (security-extended)`;
  - blokir force-push.
- **Code security:** aktifkan Dependabot alerts & security updates, Secret scanning + Push protection, dan Private vulnerability reporting. CodeQL gratis untuk repo publik; untuk repo privat diperlukan GitHub Code Security.
- **Organisasi:** wajibkan 2FA untuk seluruh anggota.

## 5. Verifikasi pasca-deploy

### 5.1 Otomatis (terminal)

```bash
BASE=https://himatifa.or.id
curl -sI $BASE | grep -iE 'content-security-policy|strict-transport-security|x-frame-options|x-content-type-options|referrer-policy|permissions-policy'
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' $BASE/admin     # 307 → /login?next=%2Fadmin
curl -s $BASE/sitemap.xml | grep -c '/news/'                              # jumlah berita di sitemap
```

### 5.2 RLS dengan anon key

Hasil yang diharapkan: `[]` atau error `42501` (*permission denied*), **bukan** data.

```bash
URL=<NEXT_PUBLIC_SUPABASE_URL>; KEY=<publishable/anon key>
for t in ekraf_orders aspirasi contact_messages presensi_entries kas_transactions audit_log profiles; do
  printf '%s: ' "$t"; curl -s "$URL/rest/v1/$t?select=*&limit=1" -H "apikey: $KEY"; echo
done
curl -s "$URL/rest/v1/bph_members?select=nim&limit=1" -H "apikey: $KEY"; echo   # harus 42501
```

### 5.3 Manual

- [ ] Login dengan setiap role: hanya menu dan halaman miliknya yang terbuka. Membuka URL milik role lain dialihkan ke beranda role sendiri.
- [ ] **Aspirasi:** kirim aspirasi → mendapat tiket → tiket bisa dilacak.
- [ ] **Pesanan Ekraf:** checkout → halaman pesanan (URL berisi `#t=`) → upload bukti → Adminekraf dapat melihat bukti.
- [ ] **QRIS dinamis:** checkout memilih QRIS → halaman pesanan menampilkan QR bertuliskan "QRIS Dinamis". Scan dengan e-wallet (jangan bayar dulu): nama merchant **himatifa** dan nominal sudah terisi sama dengan total pesanan. Lakukan satu transaksi uji kecil, lalu pastikan dana masuk ke merchant HIMATIFA.
- [ ] **Pendaftaran agenda:** buat agenda berkuota di Admin → Agenda → daftar dari `/events` → peserta muncul di tombol **Peserta** (bisa diekspor CSV); NIM yang sama ditolak; kuota penuh menutup tombol daftar.
- [ ] **Analytics:** buka beberapa halaman publik, lalu Admin → Analytics menampilkan kunjungan. Halaman admin/login tidak tercatat.
- [ ] **Kategori & Media:** tambah kategori → muncul di dropdown Berita/Agenda; upload gambar di Media Library → URL bisa disalin dan dibuka.
- [ ] **Pengaturan profil:** ubah email/telepon/sosial → footer & halaman Kontak ikut berubah.
- [ ] **Formulir kontak:** kirim pesan → muncul di Admin → Pesan Kontak, dan badge bertambah tanpa refresh.
- [ ] **Presensi:** Sekum membuat sesi → buka `/presensi/<kode>` → check-in berhasil.
- [ ] `/news` menampilkan berita; `/news/<slug>` memiliki judul, gambar, dan tautan Kompasiana yang benar.
- [ ] URL publik lama file `sekum-arsip` gagal dibuka, sedangkan unduhan dari dashboard Sekum berhasil.
- [ ] Ekspor CSV salah satu modul terbuka normal di Excel.
- [ ] Chatbot menjawab.
- [ ] Console browser bebas error CSP, dan log Vercel tidak berisi `[csp-violation]` dari halaman sendiri.

## 6. Akun staf & MFA

### 6.1 Membuat akun (pendaftaran publik mati)

1. Dashboard → Authentication → Users → **Invite user**.
2. Di SQL Editor, beri role:

   ```sql
   insert into public.profiles (id, role, full_name)
   select id, 'sekum', 'Nama Lengkap' from auth.users where email = 'nama@contoh.ac.id';
   ```

   Role yang valid: `admin` (Ketua Himpunan), `sekum`, `bendum`, `adminekraf`, `medkom` (Kepala Departemen Medkominfo), `medkom_staf` (staf Medkominfo: menulis berita sebagai Draft/Review, tidak bisa menerbitkan).

### 6.2 Mengaktifkan MFA

1. Setiap staf login → klik ikon perisai di header → pindai QR dengan aplikasi authenticator → verifikasi kode 6 digit.
2. Setelah **seluruh admin** terdaftar, seorang admin mengaktifkan **Admin → Pengaturan → Wajibkan MFA untuk seluruh staf**. Admin tersebut harus dalam sesi yang sudah lolos MFA (AAL2); database menolak perubahan ini dari sesi tanpa MFA.
3. Staf yang belum mendaftar MFA akan diarahkan ke halaman pendaftaran saat login berikutnya.

### 6.3 Kehilangan perangkat authenticator

Verifikasi identitas staf lewat kanal lain lebih dulu, lalu jalankan:

```sql
delete from auth.mfa_factors
where user_id = (select id from auth.users where email = 'nama@contoh.ac.id');
```

Staf kemudian login dengan password dan mendaftarkan ulang MFA.

### 6.4 Offboarding

```sql
delete from public.profiles where id = (select id from auth.users where email = 'nama@contoh.ac.id');
```

Setelah itu hapus atau ban pengguna di Authentication → Users agar semua sesinya terputus.

## 7. Rollback

- **Utamakan fix-forward.** Mengembalikan aplikasi lama saja lewat Vercel *Instant Rollback* **tidak** memulihkan fungsi, karena aplikasi lama bergantung pada akses anon yang kini ditutup RLS.
- **Bila harus mundur total:** rollback aplikasi di Vercel **dan** restore database dari backup/PITR ke titik sebelum migrasi.
  - Data yang masuk setelah titik itu akan hilang.
  - Bila memungkinkan, ekspor dulu `ekraf_orders`, `aspirasi`, `contact_messages`, dan `presensi_entries`.

## 8. Operasional rutin

| Frekuensi | Tugas |
|---|---|
| Mingguan | Tinjau PR Dependabot dan hasil workflow **Security**: gitleaks, audit dependency, CodeQL. Workflow ini juga berjalan terjadwal setiap Senin untuk menangkap CVE baru. |
| Bulanan | Tinjau Admin → Audit Log untuk aktivitas tak wajar. Tinjau daftar akun staf beserta role-nya. |
| Triwulan | Bersihkan data kunjungan lama dengan `select public.purge_page_views();` (default > 400 hari, minimal 30 hari). Bisa dijadwalkan lewat pg_cron bersama purge audit log. |
| Triwulan | Bersihkan audit log lama dengan `select public.purge_audit_log();`. Defaultnya menghapus entri > 400 hari, dengan batas minimal 90 hari. Bisa dijadwalkan lewat pg_cron. |
| Pergantian kepengurusan | <ul><li>Offboarding akun lama (§6.4).</li><li>Alihkan kepemilikan Vercel, Supabase, Google AI Studio, dan GitHub.</li><li>Rotasi `SUPABASE_SECRET_KEY`, `RATE_LIMIT_SECRET`, dan `GEMINI_API_KEY`.</li></ul> |

### Rotasi kunci Supabase (tanpa downtime, dengan API key baru)

1. Project Settings → API Keys → buat secret key baru.
2. Perbarui `SUPABASE_SECRET_KEY` di Vercel, lalu redeploy.
3. Hapus secret key lama.

Hindari merotasi *JWT secret* lama kecuali benar-benar bocor, karena semua sesi dan anon key lama ikut tidak berlaku.

### Lain-lain

- Tabel rate limit (`private.rate_limits`) membersihkan dirinya sendiri: baris > 8 hari dihapus secara oportunistik, jadi tidak perlu cron.
- Halaman error menampilkan **Digest ID**. Cari ID tersebut di log Vercel untuk melihat error lengkapnya di sisi server.

## 9. Asumsi kepercayaan & batasan yang diketahui

- **IP klien** diambil dari `x-real-ip`, lalu `x-forwarded-for` (`lib/security/request.ts`).
  - Ini aman di Vercel karena header tersebut ditimpa oleh edge Vercel.
  - Bila di-host di belakang proxy lain, pastikan proxy itu menimpa kedua header. Jika tidak, rate limit per IP bisa dikelabui.
- **Rate limit per IP sengaja longgar**, karena banyak mahasiswa berbagi IP NAT kampus. Perlindungan utama tetap constraint database, token, dan honeypot.
- **Seluruh halaman di-render dinamis**, karena CSP memakai nonce per request: tidak ada cache HTML statis. `sitemap.xml` di-generate ulang paling lama tiap jam.
- **Pelacakan pesanan** bergantung pada token di fragmen URL (`#t=`). Siapa pun yang memegang tautan lengkap dapat melihat status pesanan, dengan data pribadi dimasking.
- **Chatbot:** kuota harian global `CHAT_DAILY_LIMIT` melindungi biaya API. Jawaban model tetap bisa keliru, jadi bukan sumber kebenaran untuk harga atau stok.
- **QRIS dinamis bukan payment gateway.**
  - QR hanya mengisi nominal secara otomatis; tidak ada callback/webhook dari bank, jadi aplikasi **tidak tahu** apakah pembeli benar-benar membayar.
  - Status pesanan tetap diubah manual oleh admin Ekraf setelah mencocokkan bukti bayar dengan mutasi di aplikasi merchant (nominal unik per pesanan memudahkan pencocokan).
  - Konfirmasi otomatis membutuhkan kerja sama dengan PJP/aggregator (mis. Midtrans, Xendit, DOKU) yang menerbitkan QRIS dengan API status.
- **Analytics tanpa cookie & hemat data.** ID pengunjung acak (localStorage) dan ID sesi (sessionStorage), tanpa IP atau user-agent mentah. Browser dengan *Do Not Track* / *Global Privacy Control* tidak dilacak. Kode pesanan dan kode presensi di URL disamarkan sebelum disimpan.
- **Query Supabase** di-retry otomatis oleh supabase-js (1/2/4 detik). Halaman berita memberi batas total 5 detik; saat database terganggu, daftar berita menampilkan pesan gangguan dan halaman detail mengembalikan 500 (bukan 404) agar mesin pencari tidak menghapus indeks.

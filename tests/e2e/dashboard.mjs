// E2E area internal (dashboard pengurus): autentikasi, MFA, otorisasi per role, CRUD utama,
// alur publik ↔ admin, unggah media, dan kebijakan wajib MFA. Dijalankan setelah run.mjs
// (memakai pesanan QRIS yang dibuat di sana) oleh tests/e2e/ci.mjs.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BASE, connect, dbq, sleep } from './lib.mjs'

const PASSWORD = 'Uji-Rahasia-2026!'
const TOTP = '123456'
const t = await connect()
const { check, problems, go, pathname, bodyText, hasText, fill, fillByLabel, clickText, click, submitFormOf, waitUntil, shot, clearCookies, send, call, evaluate } = t

async function login(email, password = PASSWORD, next) {
  await clearCookies()
  await go(next ? `/login?next=${encodeURIComponent(next)}` : '/login')
  await fill('#email', email)
  await fill('#password', password)
  await submitFormOf('#email')
}
const waitPath = (prefix, ms = 20000) => waitUntil(function (p) { return location.pathname.startsWith(p) }, ms, prefix)
async function logout() {
  await click('button[title="Keluar dari akun"]')
  return waitPath('/login')
}
const noErrors = (from, label) => {
  const list = problems(from)
  check(`${label}: tanpa error JS/CSP`, list.length === 0, list.join(' | '))
}
const ADMIN_ID = 'a0000000-0000-4000-8000-000000000001'
const BENDUM_ID = 'a0000000-0000-4000-8000-000000000003'

// ---------------------------------------------------------------- 1. Proteksi tanpa login
for (const p of ['/admin', '/admin/pengaturan', '/adminekraf', '/bendum/kas', '/sekum/surat', '/sekum/lpj']) {
  const res = await fetch(BASE + p, { redirect: 'manual' })
  const loc = res.headers.get('location') ?? ''
  check(`Tanpa sesi: ${p} → /login?next=…`, res.status >= 300 && res.status < 400 && loc.includes('/login?next=' + encodeURIComponent(p)), `${res.status} ${loc}`)
  if (p === '/admin') check('Tanpa sesi: redirect tidak di-cache (no-store)', (res.headers.get('cache-control') ?? '').includes('no-store'))
}
const loginRes = await fetch(BASE + '/login')
check('Login: noindex & no-store', (loginRes.headers.get('x-robots-tag') ?? '').includes('noindex') && (loginRes.headers.get('cache-control') ?? '').includes('no-store'))
check('Login: CSP nonce + strict-dynamic', /nonce-[A-Za-z0-9+/=]+'.*strict-dynamic/.test(loginRes.headers.get('content-security-policy') ?? ''))

// ---------------------------------------------------------------- 2. Login gagal & akun bukan pengurus
let from = t.events.length
await login('admin@himatifa.test', 'Salah-Password-123')
check('Login: password salah → pesan generik', await hasText('Email atau kata sandi salah'))
check('Login: tetap di /login', (await pathname()).startsWith('/login'))
const rl = await dbq(`select count(*)::int as n from private.rate_limits`)
check('Login: percobaan gagal tercatat di rate limit (DB)', rl[0]?.n >= 1, JSON.stringify(rl))

await login('tamu@himatifa.test')
check('Login: akun tanpa role pengurus ditolak', await hasText('tidak memiliki hak akses pengurus'))
noErrors(from, 'Login gagal')

// ---------------------------------------------------------------- 3. Bendum: otorisasi per role + transaksi kas
from = t.events.length
await login('bendum@himatifa.test')
check('Bendum: login → /bendum/kas', await waitPath('/bendum/kas'), await pathname())
await go('/admin')
check('Bendum: /admin ditolak → kembali ke /bendum/kas', (await pathname()).startsWith('/bendum/kas'), await pathname())
await go('/adminekraf')
check('Bendum: /adminekraf ditolak', (await pathname()).startsWith('/bendum/kas'), await pathname())
await go('/sekum/lpj')
check('Bendum: /sekum/lpj (LPJ bersama) diizinkan', (await pathname()).startsWith('/sekum/lpj'), await pathname())
await go('/bendum/kas')
await hasText('Catat Transaksi')
await clickText('Catat Transaksi')
await sleep(400)
await fillByLabel('Tanggal', new Date().toISOString().slice(0, 10))
await fill('input[placeholder="Contoh: Saldo Awal Kas Periode 2026/2027"]', 'Iuran Kas E2E')
await fill('input[placeholder="Contoh: 250000"]', '125000')
await submitFormOf('input[placeholder="Contoh: 250000"]')
const kasOk = await waitUntil(function () { return document.body.innerText.includes('Iuran Kas E2E') }, 10000)
const kas = await dbq(`select description, amount, created_by from public.kas_transactions where description = 'Iuran Kas E2E'`)
check('Kas: transaksi tersimpan dengan created_by = bendum', kas.length === 1 && Number(kas[0].amount) === 125000 && kas[0].created_by === BENDUM_ID, JSON.stringify(kas))
check('Kas: transaksi tampil di tabel', kasOk)
noErrors(from, 'Dashboard bendum')
await shot('dash-bendum-kas')

check('Logout: tombol keluar → /login', await logout(), await pathname())
const after = await fetch(BASE + '/bendum/kas', { redirect: 'manual' })
check('Logout: halaman internal kembali terkunci', after.status >= 300 && after.status < 400)
await go('/bendum/kas')
check('Logout: sesi browser tidak bisa dipakai lagi', (await pathname()).startsWith('/login'), await pathname())

// ---------------------------------------------------------------- 4. Admin (AAL1): semua halaman dashboard
from = t.events.length
await login('admin@himatifa.test', PASSWORD, '/admin/berita')
check('Admin: login menghormati ?next= (/admin/berita)', await waitPath('/admin/berita'), await pathname())
const PAGES = [
  ['/admin', 'Dashboard'], ['/admin/agenda', 'Agenda'], ['/admin/analytics', 'Analitik'], ['/admin/aspirasi', 'Aspirasi'],
  ['/admin/audit', 'Audit'], ['/admin/berita', 'Berita'], ['/admin/bph', 'BPH'], ['/admin/kategori', 'Kategori'],
  ['/admin/media', 'Media'], ['/admin/pengaturan', 'Pengaturan'], ['/admin/pesan', 'Pesan'], ['/adminekraf', 'Ekraf'],
  ['/bendum/kas', 'Kas'], ['/bendum/lpj', 'LPJ'], ['/sekum/lpj', 'LPJ'], ['/sekum/notulensi', 'Notulensi'],
  ['/sekum/presensi', 'Presensi'], ['/sekum/surat', 'Surat'], ['/medkom/sosial', 'Media Sosial'],
  ['/medkom/permintaan', 'Permintaan Publikasi'], ['/medkom/kalender', 'Kalender Konten'],
  ['/medkom/pengumuman', 'Pengumuman'], ['/medkom/konten', 'FAQ & Showcase'], ['/medkom/brand-kit', 'Brand Kit'],
]
const REDIRECTS = { '/bendum/lpj': '/sekum/lpj' } // LPJ bendahara memakai modul LPJ sekretariat
for (const [p] of PAGES) {
  const f = await go(p)
  await sleep(600)
  const text = await bodyText()
  const ok = (await pathname()).startsWith(REDIRECTS[p] ?? p) && !/Application error|Terjadi kesalahan tak terduga|This page could not be found/i.test(text)
  const errs = problems(f)
  check(`Admin: ${p} terbuka tanpa error`, ok && errs.length === 0, `${await pathname()} ${errs.join(' | ')}`)
}

// ---------------------------------------------------------------- 5. Berita: buat → tampil di portal publik
from = t.events.length
await go('/admin/berita')
await clickText('Tulis / Impor Berita')
await sleep(400)
await fill('input[placeholder^="Contoh: HIMATIFA Sukses Gelar"]', 'Rilis E2E: Dashboard Teruji Otomatis')
await fill('input[placeholder="Kominfo HIMATIFA"]', 'Tim QA')
await fillByLabel('Status Publikasi', 'Published')
await fill('textarea[placeholder^="Tuliskan paragraf pembuka"]', 'Ringkasan berita uji otomatis.')
await submitFormOf('input[placeholder^="Contoh: HIMATIFA Sukses Gelar"]')
await sleep(1500)
const berita = await dbq(`select id, slug, status from public.berita where title = 'Rilis E2E: Dashboard Teruji Otomatis'`)
check('Berita: tersimpan (Published)', berita.length === 1 && berita[0].status === 'Published', JSON.stringify(berita))
const auditB = await dbq(`select actor_id from public.audit_log where table_name = 'berita' and action = 'INSERT' and record_id = $1`, [berita[0]?.id ?? ''])
check('Berita: jejak audit atas nama admin', auditB[0]?.actor_id === ADMIN_ID, JSON.stringify(auditB))
noErrors(from, 'Berita')
await go('/news')
check('Berita: muncul di /news', await hasText('Rilis E2E: Dashboard Teruji Otomatis'))
if (berita[0]?.slug) {
  await go('/news/' + berita[0].slug)
  check('Berita: halaman detail terbuka', await hasText('Ringkasan berita uji otomatis'))
}

// ---------------------------------------------------------------- 6. Agenda: buat → tampil di /events
from = t.events.length
await go('/admin/agenda')
await clickText('Tambah Agenda')
await sleep(400)
const future = new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10)
await fill('input[placeholder^="Contoh: Rapat Kerja Pengurus"]', 'Hackathon E2E 2026')
await call(function (d) { const el = [...document.querySelectorAll('form input[type="date"]')].find((e) => e.offsetParent !== null); if (!el) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, d); el.dispatchEvent(new Event('input', { bubbles: true })); return true }, future)
await fill('input[placeholder="08:00 - 15:00 WIB"]', '08:00 - 17:00 WIB')
await fill('input[placeholder="Auditorium Gedung F UMSURA"]', 'Lab Informatika')
await fill('input[placeholder^="Contoh: Divisi Ristek"]', 'Divisi Ristek')
await fill('textarea[placeholder^="Tambahkan detail singkat"]', 'Lomba 24 jam.')
await submitFormOf('input[placeholder^="Contoh: Rapat Kerja Pengurus"]')
await sleep(1500)
const agenda = await dbq(`select status, date::text from public.agenda where title = 'Hackathon E2E 2026'`)
check('Agenda: tersimpan dengan tanggal yang dipilih', agenda.length === 1 && agenda[0].date === future, JSON.stringify(agenda))
noErrors(from, 'Agenda')
await go('/events')
check('Agenda: muncul di /events', await hasText('Hackathon E2E 2026'))

// ---------------------------------------------------------------- 7. Pengaturan: profil situs → halaman publik (revalidasi cache)
from = t.events.length
await go('/admin/pengaturan')
await hasText('Email Resmi')
await fillByLabel('Email Resmi', 'sekretariat-e2e@himatifa.test')
await fill('#ekraf-holder', 'BENDAHARA EKRAF E2E')
await clickText('Simpan Perubahan')
const saved = await waitUntil(function () { return document.body.innerText.includes('Tersimpan') }, 10000)
const prof = await dbq(`select value->>'email' as email, value->>'ekrafAccountHolder' as holder from public.site_settings where key = 'site_profile'`)
check('Pengaturan: profil tersimpan di DB', prof[0]?.email === 'sekretariat-e2e@himatifa.test' && prof[0]?.holder === 'BENDAHARA EKRAF E2E', JSON.stringify(prof))
check('Pengaturan: indikator "Tersimpan"', saved)
noErrors(from, 'Pengaturan')
await go('/contact')
check('Pengaturan: email baru langsung tampil di /contact (cache direvalidasi)', await hasText('sekretariat-e2e@himatifa.test', 8000))

// MFA wajib hanya bisa diaktifkan dari sesi AAL2.
from = t.events.length
await go('/admin/pengaturan')
await clickText('Sistem & SEO')
await sleep(500)
await click('input[aria-label="Wajibkan MFA untuk seluruh pengurus"]')
await sleep(1500)
const sec1 = await dbq(`select value from public.site_settings where key = 'security_config'`)
check('MFA: admin AAL1 tidak bisa mewajibkan MFA (ditolak DB)', !sec1[0] || sec1[0].value?.requireMfaForStaff !== true, JSON.stringify(sec1))

// ---------------------------------------------------------------- 8. Aspirasi: publik kirim → admin tanggapi → publik lacak
from = t.events.length
await go('/aspirasi')
await fill('#aspirasi-1', 'Mahasiswa Uji')
await fill('#aspirasi-2', '20241337039')
await fill('#aspirasi-3', 'Mohon perbaikan Wi-Fi di Lab Komputer lantai 4 karena sering terputus saat praktikum.')
await submitFormOf('#aspirasi-3')
await hasText('ASP-', 10000)
const asp = await dbq(`select ticket_number, status from public.aspirasi order by created_at desc limit 1`)
const ticket = asp[0]?.ticket_number
check('Aspirasi: tiket dibuat (ASP-…)', /^ASP-/.test(ticket ?? ''), JSON.stringify(asp))
await go('/admin/aspirasi')
await hasText(ticket ?? 'ASP-')
await call(function (tk) {
  const row = [...document.querySelectorAll('tr')].find((r) => r.textContent.includes(tk))
  const b = row && [...row.querySelectorAll('button')].find((x) => x.textContent.includes('Tanggapi'))
  if (!b) return false; b.click(); return true
}, ticket)
await sleep(500)
await call(function () {
  const sel = [...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'Ditolak') && s.offsetParent !== null)
  if (!sel) return false
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, 'Selesai'); sel.dispatchEvent(new Event('change', { bubbles: true })); return true
})
await fill('input[placeholder^="Contoh: Perbaikan Wi-Fi"]', 'Perbaikan Wi-Fi Lab Lt. 4')
await fill('textarea[placeholder^="Tuliskan hasil koordinasi"]', 'Access point baru sudah dipasang oleh prodi.')
await clickText('Simpan Tanggapan')
await sleep(1500)
const asp2 = await dbq(`select status, admin_title, resolved_at from public.aspirasi where ticket_number = $1`, [ticket])
check('Aspirasi: status Selesai + tanggapan tersimpan', asp2[0]?.status === 'Selesai' && asp2[0]?.admin_title === 'Perbaikan Wi-Fi Lab Lt. 4' && Boolean(asp2[0]?.resolved_at), JSON.stringify(asp2))
await go('/aspirasi')
await fill('input[placeholder^="Cek tiket"]', ticket)
await submitFormOf('input[placeholder^="Cek tiket"]')
check('Aspirasi: pelacakan publik menampilkan status Selesai', await waitUntil(function () { return /Selesai/.test(document.body.innerText) && document.body.innerText.includes('Access point baru') }, 10000))
noErrors(from, 'Aspirasi')

// ---------------------------------------------------------------- 9. Kontak: publik kirim → masuk kotak pesan admin
from = t.events.length
await go('/contact')
await fill('#kontak-1', 'Mitra Uji')
await fill('#kontak-2', 'PT Contoh Kolaborasi')
await fill('#kontak-3', 'mitra@contoh.test')
await fill('#kontak-4', 'Kami ingin bekerja sama mengadakan seminar keamanan web.')
await submitFormOf('#kontak-4')
await sleep(1500)
const msg = await dbq(`select name, status from public.contact_messages where email = 'mitra@contoh.test'`)
check('Kontak: pesan tersimpan', msg.length === 1, JSON.stringify(msg))
await go('/admin/pesan')
check('Kontak: pesan tampil di /admin/pesan', await hasText('Mitra Uji'))
noErrors(from, 'Kontak → pesan')

// ---------------------------------------------------------------- 10. Ekraf: verifikasi pesanan QRIS → status publik
from = t.events.length
const ord = await dbq(`select order_code from public.ekraf_orders order by created_at desc limit 1`)
const code = ord[0]?.order_code
await go('/adminekraf')
await clickText('Daftar Pesanan')
await hasText(code ?? 'ORD')
await call(function (c) {
  const row = [...document.querySelectorAll('tr')].find((r) => r.textContent.includes(c))
  const sel = row?.querySelector('select'); if (!sel) return false
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, 'Selesai'); sel.dispatchEvent(new Event('change', { bubbles: true })); return true
}, code)
await sleep(1500)
const ord2 = await dbq(`select status from public.ekraf_orders where order_code = $1`, [code])
check('Ekraf: status pesanan → Selesai', ord2[0]?.status === 'Selesai', JSON.stringify(ord2))
await go('/ekrafstore/orders/' + code)
check('Ekraf: pembeli melihat "Lunas & Terverifikasi Admin"', await hasText('Lunas & Terverifikasi Admin'))
noErrors(from, 'Ekraf')

// ---------------------------------------------------------------- 11. Presensi: buka sesi → anggota check-in → NIM ganda ditolak
from = t.events.length
await go('/sekum/presensi')
await clickText('Buka Sesi QR Baru')
await sleep(400)
await fill('input[placeholder^="Contoh: Rapat Pleno"]', 'Rapat Pleno E2E')
await fill('input[placeholder="40"]', '25')
await clickText('Buat Sesi & Tampilkan QR')
await sleep(1500)
const ses = await dbq(`select session_code from public.presensi_sessions where event_name = 'Rapat Pleno E2E'`)
const sc = ses[0]?.session_code
check('Presensi: sesi dibuat dengan kode', Boolean(sc), JSON.stringify(ses))
noErrors(from, 'Presensi admin')
from = t.events.length
await go('/presensi/' + sc)
await fill('#fullName', 'Anggota Uji')
await fill('#nim', '2201999')
await submitFormOf('#nim')
check('Presensi: check-in berhasil', await hasText('Presensi berhasil dicatat'))
await go('/presensi/' + sc)
await fill('#fullName', 'Anggota Uji')
await fill('#nim', '2201999')
await submitFormOf('#nim')
await sleep(1500)
const entries = await dbq(`select count(*)::int as n from public.presensi_entries e join public.presensi_sessions s on s.id = e.session_id where s.session_code = $1`, [sc])
check('Presensi: NIM ganda tidak tercatat dua kali', entries[0]?.n === 1, JSON.stringify(entries))
check('Presensi: pesan NIM ganda tampil', /sudah|tercatat|terdaftar/i.test(await bodyText()))
await go('/presensi/TIDAKADA1')
check('Presensi: kode tak dikenal → halaman tidak ditemukan', /tidak ditemukan|tidak valid|tidak tersedia/i.test(await bodyText()))
noErrors(from, 'Presensi publik')

// ---------------------------------------------------------------- 12. Media: unggah gambar → daftar → hapus
from = t.events.length
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'himatifa-e2e-media-'))
const png = path.join(tmpDir, 'pixel.png')
fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
await go('/admin/media')
const doc = await send('DOM.getDocument', { depth: -1, pierce: true })
const node = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: 'input[type="file"]' })
await send('DOM.setFileInputFiles', { nodeId: node.result.nodeId, files: [png] })
const uploaded = await waitUntil(function () { return [...document.querySelectorAll('img')].some((i) => /storage\/v1\/object\/public\//.test(i.src)) }, 10000)
check('Media: gambar terunggah & tampil di galeri', uploaded)
fs.rmSync(tmpDir, { recursive: true, force: true })
noErrors(from, 'Media')

// ---------------------------------------------------------------- 13. Audit & analitik
await go('/admin/audit')
check('Audit: perubahan tercatat (berita/agenda/pengaturan)', await hasText('berita') && /agenda/i.test(await bodyText()))
const audit = await dbq(`select count(*)::int as n from public.audit_log where actor_id = $1`, [ADMIN_ID])
check('Audit: entri audit atas nama admin ada di DB', audit[0]?.n >= 3, JSON.stringify(audit))
const views = await dbq(`select count(*)::int as n from public.page_views`)
await go('/admin/analytics')
check('Analitik: total kunjungan dari DB tampil', views[0]?.n > 0 && await waitUntil(function (n) { return document.body.innerText.includes(String(n)) }, 10000, views[0]?.n), JSON.stringify(views))
await shot('dash-admin-analytics')
check('Admin: logout', await logout())

// ---------------------------------------------------------------- 13b. MEDKOMINFO: staf menulis → Kadep menyetujui
const MEDKOM_ID = 'a0000000-0000-4000-8000-000000000007'
const STAF_ID = 'a0000000-0000-4000-8000-000000000008'
const REVIEW_TITLE = 'Liputan E2E: Naskah Staf Medkominfo'
from = t.events.length
await login('stafmedkom@himatifa.test')
check('Staf Medkom: login → /admin/berita', await waitPath('/admin/berita'), await pathname())
check('Staf Medkom: menu aspirasi & pengaturan tidak tampil', !(await hasText('Aspirasi Masuk')) && !(await hasText('Pengaturan Web')))
for (const p of ['/admin/aspirasi', '/admin/pesan', '/medkom/sosial', '/medkom/pengumuman', '/medkom/brand-kit', '/admin/pengaturan', '/bendum/kas']) {
  await go(p)
  check(`Staf Medkom: ${p} ditolak → /admin/berita`, (await pathname()).startsWith('/admin/berita'), await pathname())
}
await clickText('Tulis / Impor Berita')
await sleep(400)
const stafOptions = await evaluate(`[...document.querySelectorAll('form select option')].map(o => o.value)`)
check('Staf Medkom: opsi Published tidak tersedia', Array.isArray(stafOptions) && stafOptions.includes('Review') && !stafOptions.includes('Published'), JSON.stringify(stafOptions))
await fill('input[placeholder^="Contoh: HIMATIFA Sukses Gelar"]', REVIEW_TITLE)
await fillByLabel('Status Publikasi', 'Review')
await fill('textarea[placeholder^="Tuliskan paragraf pembuka"]', 'Naskah staf menunggu persetujuan Kepala Departemen.')
await submitFormOf('input[placeholder^="Contoh: HIMATIFA Sukses Gelar"]')
await sleep(1500)
const naskah = await dbq(`select b.id, b.status, b.slug, a.actor_id from public.berita b
  left join public.audit_log a on a.table_name = 'berita' and a.action = 'INSERT' and a.record_id = b.id::text
  where b.title = $1`, [REVIEW_TITLE])
check('Staf Medkom: naskah tersimpan berstatus Review atas nama staf', naskah[0]?.status === 'Review' && naskah[0]?.actor_id === STAF_ID, JSON.stringify(naskah))
await go('/news')
check('Staf Medkom: naskah Review belum tampil di /news', !(await hasText(REVIEW_TITLE)))
for (const p of ['/medkom/permintaan', '/medkom/kalender']) {
  const f = await go(p)
  await sleep(500)
  check(`Staf Medkom: ${p} terbuka tanpa error`, (await pathname()).startsWith(p) && problems(f).length === 0, `${await pathname()} ${problems(f).join(' | ')}`)
}
noErrors(from, 'Staf Medkom')
await go('/admin/berita')
check('Staf Medkom: logout', await logout())

from = t.events.length
await login('medkom@himatifa.test')
check('Kadep Medkom: login → /admin/berita', await waitPath('/admin/berita'), await pathname())
for (const p of ['/admin/pengaturan', '/admin/bph', '/admin/audit', '/bendum/kas', '/admin']) {
  await go(p)
  check(`Kadep Medkom: ${p} ditolak → /admin/berita`, (await pathname()).startsWith('/admin/berita'), await pathname())
}
for (const p of ['/admin/aspirasi', '/admin/pesan', '/admin/agenda', '/admin/analytics', '/admin/kategori', '/admin/media']) {
  const f = await go(p)
  await sleep(500)
  check(`Kadep Medkom: ${p} terbuka tanpa error`, (await pathname()).startsWith(p) && problems(f).length === 0, `${await pathname()} ${problems(f).join(' | ')}`)
}
await go('/admin/berita')
await clickText('Menunggu Review')
await sleep(400)
await click(`button[aria-label="Setujui & terbitkan ${REVIEW_TITLE}"]`)
await sleep(1500)
const approved = await dbq(`select b.status, a.actor_id from public.berita b
  left join public.audit_log a on a.table_name = 'berita' and a.action = 'UPDATE' and a.record_id = b.id::text
  where b.title = $1 order by a.occurred_at desc limit 1`, [REVIEW_TITLE])
check('Kadep Medkom: menyetujui naskah → Published (audit atas nama Kadep)', approved[0]?.status === 'Published' && approved[0]?.actor_id === MEDKOM_ID, JSON.stringify(approved))
await go('/news')
check('Kadep Medkom: naskah yang disetujui tampil di /news', await hasText(REVIEW_TITLE))

const NEW_IG = 'https://www.instagram.com/himatifa.e2e'
await go('/medkom/sosial')
await fill('#social-instagram', NEW_IG)
await submitFormOf('#social-instagram')
await sleep(1500)
const social = await dbq(`select value->'social'->>'instagram' as ig, value->>'email' as email from public.site_settings where key = 'site_profile'`)
check('Kadep Medkom: tautan Instagram tersimpan, profil lain utuh', social[0]?.ig === NEW_IG && !!social[0]?.email, JSON.stringify(social))
await go('/contact')
check('Kadep Medkom: tautan Instagram baru tampil di halaman publik', await call(function (h) { return [...document.querySelectorAll('a')].some((a) => a.href === h) }, NEW_IG))

// Artikel lengkap ditulis di website (editor Markdown) + unggah sampul
const ARTIKEL_TITLE = 'Artikel E2E: Isi Lengkap dari Editor'
const artikelDir = fs.mkdtempSync(path.join(os.tmpdir(), 'himatifa-e2e-cover-'))
const coverPng = path.join(artikelDir, 'sampul.png')
fs.writeFileSync(coverPng, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
await go('/admin/berita')
await clickText('Tulis / Impor Berita')
await sleep(400)
await fill('input[placeholder^="Contoh: HIMATIFA Sukses Gelar"]', ARTIKEL_TITLE)
await fillByLabel('Status Publikasi', 'Published')
await fill('textarea[placeholder^="Tuliskan paragraf pembuka"]', 'Ringkasan artikel lengkap.')
await fillByLabel('Isi Artikel', [
  '## Jalannya Acara',
  'Seminar diikuti **120 peserta** dari [Universitas Contoh](https://example.com/kampus).',
  '',
  '- Sesi pertama',
  '- Sesi kedua',
  '',
  '> Teknologi harus memberdayakan.',
  '',
  'Tautan [berbahaya](javascript:alert(1)) dan <script>alert(1)</script> tetap teks.',
].join('\n'))
const coverDoc = await send('DOM.getDocument', { depth: -1, pierce: true })
const coverNode = await send('DOM.querySelector', { nodeId: coverDoc.result.root.nodeId, selector: 'input[aria-label="Unggah gambar sampul"]' })
await send('DOM.setFileInputFiles', { nodeId: coverNode.result.nodeId, files: [coverPng] })
check('Editor: sampul terunggah ke Media Library', await waitUntil(function () {
  const el = document.getElementById('berita-image'); return !!el && /storage\/v1\/object\/public\/media\/berita-/.test(el.value)
}, 10000))
await shot('dash-berita-editor')
await submitFormOf('input[placeholder^="Contoh: HIMATIFA Sukses Gelar"]')
await sleep(1500)
const artikel = await dbq(`select slug, image, content from public.berita where title = $1`, [ARTIKEL_TITLE])
check('Editor: isi artikel & sampul tersimpan', artikel[0]?.content?.includes('## Jalannya Acara') && /\/media\/berita-/.test(artikel[0]?.image ?? ''), JSON.stringify(artikel[0] ?? null).slice(0, 200))
fs.rmSync(artikelDir, { recursive: true, force: true })
if (artikel[0]?.slug) {
  const af = await go('/news/' + artikel[0].slug)
  const body = await call(function () {
    const art = document.querySelector('article')
    const ext = [...art.querySelectorAll('a')].find((a) => a.href === 'https://example.com/kampus')
    return {
      h2: [...art.querySelectorAll('h2')].some((h) => h.textContent === 'Jalannya Acara'),
      bold: [...art.querySelectorAll('strong')].some((b) => b.textContent === '120 peserta'),
      list: art.querySelectorAll('ul li').length,
      quote: !!art.querySelector('blockquote'),
      extBlank: ext?.target === '_blank' && /noopener/.test(ext?.rel ?? ''),
      jsLinks: [...art.querySelectorAll('a')].filter((a) => !['https:', 'http:', 'mailto:'].includes(new URL(a.href).protocol)).length,
      scriptAsText: art.textContent.includes('<script>alert(1)</script>'),
      injected: [...art.querySelectorAll('script')].length,
      cover: [...art.querySelectorAll('img')].some((i) => /\/media\/berita-/.test(i.src)),
    }
  })
  check('Publik: isi artikel dirender (subjudul, tebal, daftar, kutipan)', body.h2 && body.bold && body.list === 2 && body.quote, JSON.stringify(body))
  check('Publik: tautan eksternal aman (tab baru + noopener)', body.extBlank, JSON.stringify(body))
  check('Publik: hanya tautan http(s)/mailto & tag <script> tidak pernah aktif', body.jsLinks === 0 && body.scriptAsText && body.injected === 0, JSON.stringify(body))
  check('Publik: sampul unggahan tampil', body.cover, JSON.stringify(body))
  await shot('publik-artikel-lengkap')
  noErrors(af, 'Artikel publik')
}
await go('/admin/berita')
noErrors(from, 'Kadep Medkom')
await go('/admin/berita')
check('Kadep Medkom: logout', await logout())

// ---------------------------------------------------------------- 13c. Permintaan publikasi → antrean Medkom → kalender → lacak tiket
from = t.events.length
const PUB_TITLE = 'Seminar E2E: Poster Permintaan Publikasi'
const inFiveDays = new Date(Date.now() + 5 * 86_400_000 + 7 * 3_600_000).toISOString().slice(0, 10)
await clearCookies()
const pf = await go('/permintaan-publikasi')
check('Publik: formulir permintaan publikasi bertanda noindex', await call(function () {
  return (document.querySelector('meta[name="robots"]')?.content ?? '').includes('noindex')
}))
await fill('#pub-name', 'Rina Panitia')
await fill('#pub-division', 'Dept. Pendidikan')
await fill('#pub-contact', '081234567890')
await clickText('Video / Reels')
await fill('#pub-title', PUB_TITLE)
await fill('#pub-brief', 'Butuh poster dan reels untuk seminar nasional, info lengkap di folder.')
await fill('#pub-deadline', new Date(Date.now() + 86_400_000).toISOString().slice(0, 10))
await submitFormOf('#pub-name')
await sleep(1200)
check('Publik: tenggat < H+3 ditolak dengan pesan jelas', await hasText('minimal H+3'))
await fill('#pub-deadline', inFiveDays)
await fill('#pub-reference', 'https://drive.google.com/drive/folders/e2e')
await shot('publik-permintaan-publikasi')
await submitFormOf('#pub-name')
const pubTicketOk = await waitUntil(function () { return /^PUB-\d{2}-[0-9A-Z]{6}$/.test(document.querySelector('[data-testid="publication-ticket"]')?.textContent ?? '') }, 10000)
const pubTicket = await call(function () { return document.querySelector('[data-testid="publication-ticket"]')?.textContent ?? '' })
check('Publik: permintaan terkirim & nomor tiket tampil', pubTicketOk, pubTicket)
const pubRow = await dbq(`select status, request_type, deadline::text from public.publication_requests where ticket = $1`, [pubTicket])
check('Publik: tersimpan berstatus Baru (jenis & tenggat sesuai)', pubRow[0]?.status === 'Baru' && pubRow[0]?.request_type === 'Video / Reels' && pubRow[0]?.deadline === inFiveDays, JSON.stringify(pubRow))
noErrors(pf, 'Formulir permintaan publikasi')

await login('medkom@himatifa.test')
await waitPath('/admin/berita')
check('Kadep Medkom: badge permintaan baru di sidebar', await call(function () {
  const a = [...document.querySelectorAll('a')].find((x) => x.getAttribute('href') === '/medkom/permintaan')
  return !!a && /\d/.test(a.textContent)
}))
const qf = await go('/medkom/permintaan')
await waitUntil(function (title) { return document.body.innerText.includes(title) }, 10000, PUB_TITLE)
await clickText(PUB_TITLE)
await sleep(300)
check('Kadep Medkom: brief & tautan WhatsApp pemohon tampil', await call(function () {
  return document.body.innerText.includes('Butuh poster dan reels') && !!document.querySelector('a[href="https://wa.me/6281234567890"]')
}))
await call(function () { [...document.querySelectorAll('button[role="radio"]')].find((b) => b.textContent.trim() === 'Dikerjakan')?.click() })
await fill('#req-assignee', 'Andi Desain')
await fill('#req-note', 'Draft poster dikirim H-2 via WhatsApp.')
await clickText('Simpan tindak lanjut')
await sleep(1200)
await clickText('Jadwalkan di kalender')
await sleep(1200)
const followed = await dbq(`select r.status, r.assignee, r.handled_by, p.platform, p.status as plan_status,
    to_char(p.planned_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') as planned
  from public.publication_requests r left join public.content_plans p on p.request_id = r.id where r.ticket = $1`, [pubTicket])
check('Kadep Medkom: tindak lanjut tersimpan (Dikerjakan, PIC, penanggung jawab tercatat)',
  followed[0]?.status === 'Dikerjakan' && followed[0]?.assignee === 'Andi Desain' && followed[0]?.handled_by === MEDKOM_ID, JSON.stringify(followed))
check('Kadep Medkom: dijadwalkan di kalender pada tenggat 09:00 WIB (Reels, Produksi)',
  followed[0]?.platform === 'Instagram Reels' && followed[0]?.plan_status === 'Produksi' && followed[0]?.planned === `${inFiveDays} 09:00`, JSON.stringify(followed))
await shot('dash-permintaan-publikasi')
noErrors(qf, 'Antrean permintaan')

const kf = await go('/medkom/kalender')
const shownInCalendar = await waitUntil(function (title) { return [...document.querySelectorAll('button')].some((b) => b.title.startsWith(title)) }, 10000, PUB_TITLE)
const inThisMonth = inFiveDays.slice(0, 7) === new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 7)
if (!shownInCalendar && !inThisMonth) await click('button[aria-label="Bulan berikutnya"]')
check('Kalender: rencana dari permintaan tampil di tanggalnya', shownInCalendar || await waitUntil(function (title) {
  return [...document.querySelectorAll('button')].some((b) => b.title.startsWith(title))
}, 8000, PUB_TITLE))
await click('button[aria-label^="Tambah rencana"]')
await sleep(300)
await fill('#plan-title', 'Konten E2E: Ucapan Hari Guru')
await fill('#plan-link', 'javascript:alert(1)')
await submitFormOf('#plan-title')
await sleep(800)
const badPlan = await dbq(`select count(*)::int as n from public.content_plans where title = 'Konten E2E: Ucapan Hari Guru'`)
check('Kalender: tautan non-https ditolak sebelum disimpan', badPlan[0]?.n === 0, JSON.stringify(badPlan))
await fill('#plan-link', 'https://instagram.com/p/e2e')
await fill('#plan-platform', 'TikTok')
await submitFormOf('#plan-title')
await sleep(1200)
const goodPlan = await dbq(`select platform, link, created_by from public.content_plans where title = 'Konten E2E: Ucapan Hari Guru'`)
check('Kalender: rencana baru tersimpan atas nama Kadep', goodPlan[0]?.platform === 'TikTok' && goodPlan[0]?.created_by === MEDKOM_ID, JSON.stringify(goodPlan))
await shot('dash-kalender-konten')
noErrors(kf, 'Kalender konten')
await go('/admin/berita')
await logout()

await clearCookies()
await go('/permintaan-publikasi')
await fill('input[aria-label="Nomor tiket permintaan"]', pubTicket.toLowerCase())
await clickText('Lacak')
const trackedOk = await waitUntil(function () { return !!document.querySelector('[data-testid="tracked-request"]') }, 10000)
check('Publik: lacak tiket → status Dikerjakan + catatan Medkom, tanpa kontak pemohon', trackedOk && await call(function () {
  const box = document.querySelector('[data-testid="tracked-request"]').innerText
  return box.includes('Dikerjakan') && box.includes('Draft poster dikirim H-2') && !box.includes('081234567890')
}))
noErrors(from, 'Alur permintaan publikasi')

// ---------------------------------------------------------------- 13d. Konten situs Medkom: pengumuman, FAQ, showcase, brand kit, dokumentasi agenda
from = t.events.length
const brandBefore = await fetch(BASE + '/brand-kit')
check('Brand kit: 404 sebelum diterbitkan', brandBefore.status === 404, String(brandBefore.status))
await login('medkom@himatifa.test')
await waitPath('/admin/berita')

// F. Pengumuman
const ANN = 'Open Recruitment Staf E2E dibuka sampai akhir bulan!'
await go('/medkom/pengumuman')
await click('input[aria-label="Tayangkan pengumuman"]')
await fill('#ann-message', ANN)
await fill('#ann-link', 'javascript:alert(1)')
await fill('#ann-label', 'Daftar')
await clickText('Simpan Pengumuman')
await sleep(800)
check('Pengumuman: tautan javascript: ditolak sebelum disimpan', await hasText('harus diawali https://') && (await dbq(`select count(*)::int as n from public.site_settings where key = 'announcement'`))[0].n === 0)
await fill('#ann-link', '/events')
await clickText('Simpan Pengumuman')
await sleep(1500)
const annRow = await dbq(`select value from public.site_settings where key = 'announcement'`)
check('Pengumuman: tersimpan aktif', annRow[0]?.value?.active === true && annRow[0]?.value?.linkUrl === '/events', JSON.stringify(annRow))
await shot('dash-pengumuman')
await go('/')
const bannerShown = await waitUntil(function (msg) { const r = document.querySelector('[aria-label="Pengumuman"]'); return !!r && r.textContent.includes(msg) && !!r.querySelector('a[href="/events"]') }, 10000, ANN)
check('Publik: banner pengumuman tampil di beranda dengan tombol', bannerShown)
await shot('publik-banner-pengumuman')
await click('button[aria-label="Tutup pengumuman"]')
await sleep(300)
await go('/')
await sleep(800)
check('Publik: banner yang ditutup tidak muncul lagi', !(await call(function () { return !!document.querySelector('[aria-label="Pengumuman"]') })))

// I. FAQ & showcase
const FAQ_Q = 'Kapan Open Recruitment HIMATIFA E2E dibuka?'
await go('/medkom/konten')
await fill('input[aria-label="Pertanyaan 1"]', FAQ_Q)
await clickText('Simpan FAQ')
await sleep(1500)
await shot('dash-konten')
await go('/')
check('Publik: FAQ beranda memakai isi dari Medkom', await waitUntil(function (q) { return document.body.innerText.includes(q) }, 10000, FAQ_Q))
await go('/medkom/konten')
await call(function () { [...document.querySelectorAll('button[aria-pressed]')].find((b) => b.textContent.includes('Showcase'))?.click() })
await sleep(300)
await fill('input[aria-label="Repositori karya 1"]', 'javascript:alert(1)')
await clickText('Simpan Showcase')
await sleep(800)
check('Showcase: repositori javascript: ditolak', (await dbq(`select count(*)::int as n from public.site_settings where key = 'showcase'`))[0].n === 0 && await call(function () { return !!document.querySelector('[role="alert"]') }))
await fill('input[aria-label="Repositori karya 1"]', 'https://github.com/himatifa/e2e')
await fill('input[aria-label="Judul karya 1"]', 'Karya E2E Medkominfo')
await clickText('Simpan Showcase')
await sleep(1500)
await go('/showcase')
check('Publik: showcase memakai isi dari Medkom', await waitUntil(function () { return document.body.innerText.includes('Karya E2E Medkominfo') }, 10000))

// J. Brand kit
await go('/medkom/brand-kit')
await clickText('Simpan & Terbitkan')
await sleep(1500)
await shot('dash-brand-kit')
const bf = await go('/brand-kit')
check('Publik: brand kit terbit (logo, palet, tipografi) & noindex', await call(function () {
  const t = document.body.innerText
  return t.includes('Palet Warna') && t.includes('#2563EB') && t.includes('Plus Jakarta Sans') && (document.querySelector('meta[name="robots"]')?.content ?? '').includes('noindex')
}))
await shot('publik-brand-kit')
noErrors(bf, 'Brand kit publik')

// E. Dokumentasi agenda
const docDir = fs.mkdtempSync(path.join(os.tmpdir(), 'himatifa-e2e-doc-'))
const docPng = path.join(docDir, 'makrab.png')
fs.writeFileSync(docPng, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
await go('/admin/agenda')
await waitUntil(function () { return document.body.innerText.includes('Makrab 2026') }, 10000)
await call(function () {
  const btn = [...document.querySelectorAll('button[title="Edit Agenda"]')].find((b) => {
    let el = b
    for (let i = 0; i < 8 && el; i++) { el = el.parentElement; if (el && el.textContent.includes('Makrab 2026') && !el.textContent.includes('Bakti Sosial')) return true }
    return false
  })
  btn?.click()
})
await sleep(400)
await fill('#agenda-album', 'https://drive.google.com/drive/folders/makrab-e2e')
const docDom = await send('DOM.getDocument', { depth: -1, pierce: true })
const docNode = await send('DOM.querySelector', { nodeId: docDom.result.root.nodeId, selector: 'input[aria-label="Unggah foto dokumentasi"]' })
await send('DOM.setFileInputFiles', { nodeId: docNode.result.nodeId, files: [docPng] })
check('Agenda: foto dokumentasi terunggah', await waitUntil(function () { return !!document.querySelector('img[alt="Foto dokumentasi"]') }, 10000))
await submitFormOf('#agenda-album')
await sleep(1500)
fs.rmSync(docDir, { recursive: true, force: true })
const docRow = await dbq(`select documentation_url, gallery from public.agenda where title = 'Makrab 2026'`)
check('Agenda: album & galeri tersimpan', docRow[0]?.documentation_url === 'https://drive.google.com/drive/folders/makrab-e2e' && docRow[0]?.gallery?.length === 1 && /\/media\/agenda-/.test(docRow[0].gallery[0]), JSON.stringify(docRow))
const ef = await go('/events')
await waitUntil(function () { return document.body.innerText.includes('Lihat Dokumentasi') }, 10000)
check('Publik: tombol dokumentasi hanya di agenda yang punya dokumentasi', await call(function () {
  return [...document.querySelectorAll('button')].filter((b) => b.textContent.includes('Lihat Dokumentasi')).length === 1
}))
await clickText('Lihat Dokumentasi')
const docModal = await waitUntil(function () {
  const d = document.querySelector('[role="dialog"][aria-label="Dokumentasi Makrab 2026"]')
  return !!d && !!d.querySelector('img[src*="/media/agenda-"]') && !!d.querySelector('a[href="https://drive.google.com/drive/folders/makrab-e2e"]')
}, 8000)
check('Publik: galeri dokumentasi & album tampil', docModal)
// Tunggu animasi masuk selesai (opacity penuh) agar tangkapan layar tidak samar.
await waitUntil(function () {
  let el = document.querySelector('[role="dialog"][aria-label="Dokumentasi Makrab 2026"]')
  for (; el; el = el.parentElement) { if (Number(getComputedStyle(el).opacity) < 1) return false }
  return true
}, 5000)
await sleep(300)
await shot('publik-dokumentasi-agenda')
noErrors(ef, 'Dokumentasi agenda')
await go('/admin/berita')
await logout()
noErrors(from, 'Konten situs Medkom')

// ---------------------------------------------------------------- 14. MFA: tantangan TOTP + kebijakan wajib MFA
from = t.events.length
await login('mfa@himatifa.test', PASSWORD, '/admin/pengaturan')
check('MFA: akun berfaktor diarahkan ke /login/mfa', await waitPath('/login/mfa'), await pathname())
await go('/admin')
check('MFA: dashboard terkunci sebelum verifikasi kode', (await pathname()).startsWith('/login/mfa'), await pathname())
await hasText('Verifikasi')
await fill('#mfa-code', '000000')
await submitFormOf('#mfa-code')
await sleep(1200)
check('MFA: kode salah ditolak', (await pathname()).startsWith('/login/mfa'))
from = t.events.length // 422 dari kode salah memang diharapkan
await fill('#mfa-code', TOTP)
await submitFormOf('#mfa-code')
check('MFA: kode benar → masuk dashboard', await waitPath('/admin', 20000), await pathname())
await go('/admin/pengaturan')
await clickText('Sistem & SEO')
await sleep(500)
await click('input[aria-label="Wajibkan MFA untuk seluruh pengurus"]')
await sleep(1500)
const sec2 = await dbq(`select value from public.site_settings where key = 'security_config'`)
check('MFA: admin AAL2 berhasil mewajibkan MFA', sec2[0]?.value?.requireMfaForStaff === true, JSON.stringify(sec2))
noErrors(from, 'MFA admin')
await logout()

await login('bendum@himatifa.test')
check('MFA wajib: pengurus tanpa MFA diarahkan ke pendaftaran MFA', await waitPath('/login/mfa/setup'), await pathname())
await go('/bendum/kas')
check('MFA wajib: dashboard tetap terkunci', (await pathname()).startsWith('/login/mfa/setup'), await pathname())
const kasRls = await dbq(`select count(*)::int as n from public.kas_transactions`)
check('MFA wajib: data kas tetap utuh', kasRls[0]?.n >= 1)

await login('mfa@himatifa.test', PASSWORD, '/admin/pengaturan')
await waitPath('/login/mfa')
await fill('#mfa-code', TOTP)
await submitFormOf('#mfa-code')
await waitPath('/admin')
await go('/admin/pengaturan')
await clickText('Sistem & SEO')
await sleep(500)
await click('input[aria-label="Wajibkan MFA untuk seluruh pengurus"]')
await sleep(1500)
const sec3 = await dbq(`select value from public.site_settings where key = 'security_config'`)
check('MFA: kebijakan bisa dimatikan kembali (AAL2)', sec3[0]?.value?.requireMfaForStaff === false, JSON.stringify(sec3))
await logout()
await clearCookies()

process.exit(t.summary('HASIL DASHBOARD') ? 1 : 0)

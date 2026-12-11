// E2E browser nyata (Chrome headless via CDP) terhadap build produksi + gateway PGlite.
// Dijalankan oleh tests/e2e/ci.mjs (`pnpm test:e2e`), yang menyiapkan semua prosesnya.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '.artifacts')
fs.mkdirSync(OUT, { recursive: true })
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3100'
const DEBUG = process.env.E2E_CDP_URL ?? 'http://127.0.0.1:9333'
const INSPECTOR = process.env.E2E_INSPECTOR_URL ?? 'http://127.0.0.1:54329'

const page = (await (await fetch(`${DEBUG}/json/list`)).json()).find((t) => t.type === 'page')
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
let seq = 0; const pending = new Map(); const events = []
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id) } else if (d.method) events.push(d) }
const send = (method, params = {}) => new Promise((r) => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const evaluate = async (expression) => {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (res.result?.exceptionDetails) throw new Error('eval: ' + (res.result.exceptionDetails.exception?.description ?? res.result.exceptionDetails.text))
  return res.result?.result?.value
}
const dbq = async (sql, params = []) => (await fetch(INSPECTOR, { method: 'POST', body: JSON.stringify({ sql, params }) })).json()
await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })

let pass = 0, fail = 0
// Nilai dari halaman/DB di-escape (JSON) agar tidak bisa menyisipkan baris log palsu.
const check = (name, cond, info = '') => { if (cond) { pass++; console.log('PASS ', name) } else { fail++; console.log('FAIL ', name, JSON.stringify(String(info))) } }
const problems = (from) => events.slice(from).flatMap((e) => {
  // /_vercel/insights hanya ada di hosting Vercel (Vercel Analytics), bukan bug aplikasi.
  if (e.method === 'Log.entryAdded' && e.params.entry.level === 'error' && !/_vercel\/insights/.test(e.params.entry.text + (e.params.entry.url ?? ''))) return [`[log] ${e.params.entry.text} ${e.params.entry.url ?? ''}`]
  if (e.method === 'Runtime.exceptionThrown') return [`[exception] ${e.params.exceptionDetails.exception?.description ?? e.params.exceptionDetails.text}`]
  if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') return [`[console.error] ${e.params.args.map((a) => a.value ?? a.description).join(' ')}`]
  return []
})
async function go(path) { const from = events.length; await send('Page.navigate', { url: BASE + path }); await waitFor('document.readyState === "complete"'); await sleep(900); return from }
async function waitFor(expr, ms = 15000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await evaluate(expr)) return true } catch {} await sleep(200) } return false }
async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.result.data, 'base64')) }
// Panggil fungsi di halaman dengan argumen terpisah (Runtime.callFunctionOn): data tidak
// pernah disisipkan ke dalam teks kode yang dieksekusi.
async function call(fn, ...args) {
  const global = await send('Runtime.evaluate', { expression: 'globalThis' })
  const res = await send('Runtime.callFunctionOn', {
    functionDeclaration: fn.toString(),
    objectId: global.result.result.objectId,
    arguments: args.map((value) => ({ value })),
    awaitPromise: true,
    returnByValue: true,
  })
  if (res.result?.exceptionDetails) throw new Error('call: ' + (res.result.exceptionDetails.exception?.description ?? res.result.exceptionDetails.text))
  return res.result?.result?.value
}
// isi input React (setter native + event input)
const fill = (selector, value) => call(function (selector, value) {
  const el = document.querySelector(selector); if (!el) return false
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true })); return true
}, selector, value)
const clickText = (text, tag = 'button') => call(function (text, tag) {
  const el = [...document.querySelectorAll(tag)].find((b) => b.textContent.trim().includes(text)); if (!el) return false
  el.click(); return true
}, text, tag)

// ---------------------------------------------------------------- 1. Profil situs (footer & kontak)
let from = await go('/contact')
const contact = await evaluate(`document.body.innerText`)
check('Kontak: email dari Pengaturan', contact.includes('humas@himatifa.test'))
check('Kontak: telepon & jam pelayanan dari Pengaturan', contact.includes('+62 812-0000-1111') && contact.includes('Senin – Kamis (10.00 – 15.00 WIB)'))
check('Kontak: tautan WhatsApp memakai nomor baru', await evaluate(`!!document.querySelector('a[href="https://wa.me/6281200001111"]')`))
check('Footer: ikon LinkedIn muncul, GitHub (kosong) disembunyikan', await evaluate(`!!document.querySelector('footer a[href="https://www.linkedin.com/company/himatifa"]') && !document.querySelector('footer a[href*="github.com"]')`))
// Pengaturan publik dibaca di server: browser tidak lagi meminta site_settings ke Supabase.
const settingsReq = events.slice(from).filter((e) => e.method === 'Network.requestWillBeSent' && /site_settings/.test(e.params.request.url))
check('Kontak: tanpa request site_settings dari browser', settingsReq.length === 0, settingsReq.map((e) => e.params.request.url).join(' '))
const akademikHtml = await (await fetch(BASE + '/akademik')).text()
const aboutHtml = await (await fetch(BASE + '/about')).text()
check('Maintenance: overlay sudah ada di HTML server (/akademik)', akademikHtml.includes('maintenance-modal-title'))
check('Maintenance: halaman lain tidak terdampak (/about)', !aboutHtml.includes('maintenance-modal-title'))
check('Kontak: tanpa error JS/CSP', problems(from).length === 0, problems(from).join(' | '))

// ---------------------------------------------------------------- 2. Pendaftaran agenda
from = await go('/events')
await waitFor(`document.body.innerText.includes('Workshop Next.js')`)
check('Events: kuota tampil "0 / 2 pendaftar"', await waitFor(`document.body.innerText.includes('0 / 2 pendaftar')`))
// 3 agenda publik: 2 akan datang (bisa daftar) + 1 selesai (tanpa tombol daftar).
check('Events: tombol "Daftar Acara" hanya untuk 2 agenda aktif', (await evaluate(`[...document.querySelectorAll('button')].filter((b) => b.textContent.includes('Daftar Acara')).length`)) === 2)
async function openRegister(title) {
  return call(function (title) {
    let n = [...document.querySelectorAll('h3,h2')].find((x) => x.textContent.includes(title))
    for (let i = 0; i < 8 && n; i++) {
      const b = [...n.querySelectorAll('button')].find((b) => b.textContent.includes('Daftar Acara'))
      if (b) { b.click(); return true }
      n = n.parentElement
    }
    return false
  }, title)
}
async function submitRegistration(name, nim, wa) {
  await waitFor(`!!document.querySelector('input[name="fullName"]')`)
  await fill('input[name="fullName"]', name); await fill('input[name="nim"]', nim); await fill('input[name="whatsapp"]', wa)
  await evaluate(`(() => { const c = document.querySelector('input[name="consent"]'); if (!c.checked) c.click(); return true })()`)
  await evaluate(`document.querySelector('input[name="fullName"]').form.requestSubmit()`)
  await waitFor(`document.body.innerText.includes('Pendaftaran Tercatat') || !!document.querySelector('[role="alert"]')`)
  return evaluate(`document.body.innerText.includes('Pendaftaran Tercatat') ? 'ok' : (document.querySelector('[role="alert"]')?.innerText ?? '?')`)
}
check('Events: buka form pendaftaran', await openRegister('Workshop Next.js'))
check('Events: pendaftaran #1 tersimpan', (await submitRegistration('Rina Putri', '2201001', '0812-3456-7890')) === 'ok')
await shot('e2e-event-success')
await clickText('Tutup')
check('Events: hitungan naik ke 1 / 2', await waitFor(`document.body.innerText.includes('1 / 2 pendaftar')`))
await openRegister('Workshop Next.js')
const dup = await submitRegistration('Rina Lagi', '2201001', '081234567890')
check('Events: NIM ganda ditolak dengan pesan jelas', dup.includes('sudah terdaftar'), dup)
await shot('e2e-event-duplicate')
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape' })
await evaluate(`(() => { const b = document.querySelector('button[aria-label="Tutup"]'); b?.click(); return true })()`)
await sleep(300)
await openRegister('Workshop Next.js')
check('Events: pendaftaran #2 tersimpan', (await submitRegistration('Budi Santoso', '2201002', '081298765432')) === 'ok')
await clickText('Tutup')
check('Events: kuota penuh → tombol "Kuota Penuh"', await waitFor(`document.body.innerText.includes('Kuota Penuh')`))
const regs = await dbq(`select full_name, nim, whatsapp from public.event_registrations order by created_at`)
check('DB: 2 pendaftar tersimpan dengan WA ternormalisasi', regs.length === 2 && regs[0].whatsapp === '081234567890' && regs[1].nim === '2201002', JSON.stringify(regs))
check('Events: tanpa error JS/CSP', problems(from).filter((p) => !p.includes('400')).length === 0, problems(from).join(' | '))

// ---------------------------------------------------------------- 3. Berita & tracker
await go('/news/liputan-makrab-2026'); await sleep(800)
await go('/news/liputan-makrab-2026'); await sleep(800)
await go('/'); await sleep(1200)
const views = await dbq(`select path, referrer, device, duration_seconds is not null as has_duration from public.page_views order by created_at`)
check('Tracker: kunjungan halaman publik tercatat', views.some((v) => v.path === '/contact') && views.some((v) => v.path === '/events') && views.some((v) => v.path === '/news/liputan-makrab-2026'), JSON.stringify(views))
check('Tracker: perangkat desktop terdeteksi', views.every((v) => v.device === 'Desktop / PC'))
check('Tracker: durasi terisi saat pindah halaman', views.some((v) => v.has_duration))
const berita = await dbq(`select views from public.berita where slug = 'liputan-makrab-2026'`)
check('Berita: views bertambah 1 (kunjungan ulang tidak dihitung ganda)', berita[0]?.views === 1, JSON.stringify(berita))

// ---------------------------------------------------------------- 4. Checkout QRIS dinamis
await go('/ekrafstore')
await evaluate(`localStorage.setItem('himatifa_cart', JSON.stringify([{ id: '10000000-0000-4000-8000-000000000001', productId: '10000000-0000-4000-8000-000000000001', name: 'Canva Pro 1 Bulan', price: 15000, qty: 1, selected: true }]))`)
from = await go('/ekrafstore/checkout')
await waitFor(`document.body.innerText.includes('Canva Pro')`)
await fill('input[placeholder="Masukkan nama lengkap Anda..."]', 'Andi Pembeli')
await fill('input[placeholder="08xxxxxxxxxx"]', '081311112222')
await fill('input[placeholder="email@gmail.com"]', 'andi@contoh.test')
check('Checkout: rekening SeaBank/DANA dari Pengaturan', await evaluate(`document.body.innerText.includes('SeaBank (081299990000)') && document.body.innerText.includes('Bebas admin ke 081299990000')`))
await clickText('QRIS Dinamis')
await sleep(300)
await evaluate(`(() => { const b = [...document.querySelectorAll('button')].filter((b) => /Buat Pesanan|Bayar|Checkout|Pesan Sekarang|Konfirmasi/i.test(b.textContent) && !b.disabled); b[b.length - 1]?.click(); return b.length })()`)
check('Checkout: diarahkan ke halaman pesanan', await waitFor(`location.pathname.startsWith('/ekrafstore/orders/ORD-')`, 20000), await evaluate('location.href'))
check('Pesanan: QRIS dinamis dirender', await waitFor(`!!document.querySelector('canvas[data-testid="qris-dynamic"]')`, 20000))
await sleep(500)
await shot('e2e-qris-order')
const dataUrl = await evaluate(`document.querySelector('canvas[data-testid="qris-dynamic"]').toDataURL('image/png')`)
const png = PNG.sync.read(Buffer.from(dataUrl.split(',')[1], 'base64'))
const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)
fs.writeFileSync(`${OUT}/qris-from-browser.png`, Buffer.from(dataUrl.split(',')[1], 'base64'))
const payload = decoded?.data ?? ''
function crc(s) { let c = 0xffff; for (const b of Buffer.from(s, 'utf8')) { c ^= b << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff } return c.toString(16).toUpperCase().padStart(4, '0') }
check('QR terbaca dari canvas browser', !!decoded)
check('QR: nominal Rp16.000 (15.000 + biaya QRIS 1.000)', payload.includes('540516000'), payload)
check('QR: dinamis (tag 01 = 12) & merchant himatifa NMID ID1026574233668', payload.startsWith('000201010212') && payload.includes('5908himatifa') && payload.includes('ID1026574233668'))
check('QR: CRC valid', payload.length > 8 && crc(payload.slice(0, -4)) === payload.slice(-4))
const bodyText = await evaluate('document.body.innerText')
check('Pesanan: total Rp 16.000 & label QRIS Dinamis', bodyText.includes('16.000') && bodyText.includes('QRIS Dinamis'))
check('Pesanan: form unggah bukti tersedia untuk QRIS', bodyText.includes('Unggah Bukti Pembayaran'))
const orders = await dbq(`select payment_method, admin_fee, total_price from public.ekraf_orders`)
check('DB: payment_method = QRIS, total 16000', orders.length === 1 && orders[0].payment_method === 'QRIS' && Number(orders[0].total_price) === 16000, JSON.stringify(orders))
check('Checkout & pesanan: tanpa error JS/CSP', problems(from).length === 0, problems(from).join(' | '))

// ---------------------------------------------------------------- 5. Area admin tidak dilacak
const adminViews = await dbq(`select count(*)::int as n from public.page_views where path like '/admin%' or path like '/login%' or path like '/ekrafstore/orders/ORD%'`)
check('Tracker: area admin/login & kode pesanan tidak tersimpan', adminViews[0].n === 0)
const orderView = await dbq(`select count(*)::int as n from public.page_views where path = '/ekrafstore/orders/:kode'`)
check('Tracker: halaman pesanan disamarkan jadi /ekrafstore/orders/:kode', orderView[0].n >= 1)

console.log(`\nHASIL: ${pass} lulus, ${fail} gagal`)
ws.close(); process.exit(fail ? 1 : 0)

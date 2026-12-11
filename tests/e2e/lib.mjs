// Helper bersama skenario E2E: koneksi Chrome DevTools Protocol, interaksi halaman,
// akses DB uji (inspector gateway), dan pencatatan hasil PASS/FAIL.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '.artifacts')
fs.mkdirSync(OUT, { recursive: true })
export const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3100'
const DEBUG = process.env.E2E_CDP_URL ?? 'http://127.0.0.1:9333'
const INSPECTOR = process.env.E2E_INSPECTOR_URL ?? 'http://127.0.0.1:54329'

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const dbq = async (sql, params = []) => (await fetch(INSPECTOR, { method: 'POST', body: JSON.stringify({ sql, params }) })).json()

export async function connect() {
  const page = (await (await fetch(`${DEBUG}/json/list`)).json()).find((t) => t.type === 'page')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
  let seq = 0
  const pending = new Map()
  const events = []
  const send = (method, params = {}) => new Promise((r) => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data)
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); return }
    if (!d.method) return
    events.push(d)
    // Dialog native (confirm/alert) disetujui otomatis agar halaman tidak macet.
    if (d.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true })
  }
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })

  const evaluate = async (expression) => {
    const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (res.result?.exceptionDetails) throw new Error('eval: ' + (res.result.exceptionDetails.exception?.description ?? res.result.exceptionDetails.text))
    return res.result?.result?.value
  }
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
  async function waitFor(expr, ms = 15000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await evaluate(expr)) return true } catch {} await sleep(200) } return false }
  async function waitUntil(fn, ms = 15000, ...args) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await call(fn, ...args)) return true } catch {} await sleep(200) } return false }
  async function go(p) { const from = events.length; await send('Page.navigate', { url: BASE + p }); await waitFor('document.readyState === "complete"'); await sleep(900); return from }
  async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.result.data, 'base64')) }
  const pathname = () => evaluate('location.pathname + location.search')
  const bodyText = () => evaluate('document.body.innerText')
  const hasText = (text, ms = 15000) => waitUntil(function (t) { return document.body.innerText.includes(t) }, ms, text)
  // isi input/textarea/select React (setter native + event input/change)
  const fill = (selector, value) => call(function (selector, value) {
    const el = document.querySelector(selector); if (!el) return false
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); return true
  }, selector, value)
  // isi field berdasarkan teks label di dalam form/dialog yang terlihat (label tanpa htmlFor)
  const fillByLabel = (label, value) => call(function (label, value) {
    const lab = [...document.querySelectorAll('label')].find((l) => l.textContent.trim().startsWith(label) && l.offsetParent !== null)
    if (!lab) return false
    const el = lab.htmlFor ? document.getElementById(lab.htmlFor) : lab.parentElement.querySelector('input, textarea, select')
    if (!el) return false
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); return true
  }, label, value)
  const clickText = (text, tag = 'button') => call(function (text, tag) {
    const el = [...document.querySelectorAll(tag)].find((b) => b.textContent.trim().includes(text) && b.offsetParent !== null && !b.disabled)
      ?? [...document.querySelectorAll(tag)].find((b) => b.textContent.trim().includes(text)); if (!el) return false
    el.click(); return true
  }, text, tag)
  const click = (selector) => call(function (s) { const el = document.querySelector(s); if (!el) return false; el.click(); return true }, selector)
  // Kirim form yang memuat elemen `selector` (tombol submit di form itu).
  const submitFormOf = (selector) => call(function (s) {
    const form = document.querySelector(s)?.closest('form'); if (!form) return false
    form.requestSubmit(); return true
  }, selector)
  const clearCookies = () => send('Network.clearBrowserCookies')
  const summary = (label = 'HASIL') => { console.log(`\n${label}: ${pass} lulus, ${fail} gagal`); ws.close(); return fail }

  return { ws, send, events, evaluate, call, check, problems, waitFor, waitUntil, go, shot, pathname, bodyText, hasText, fill, fillByLabel, clickText, click, submitFormOf, clearCookies, summary }
}

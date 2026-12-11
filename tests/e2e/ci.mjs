// Orkestrator E2E (`pnpm test:e2e`): gateway PGlite → `next start` → Chrome headless → run.mjs.
// Prasyarat: `pnpm build` dengan NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
// (nilai yang sama dipakai CI). Pengaman: berhenti bila build mengarah ke Supabase sungguhan,
// karena uji ini menulis data (pendaftaran acara, pesanan).
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const GATEWAY_URL = 'http://127.0.0.1:54321'
const APP_PORT = 3100
const CDP_PORT = 9333
const children = []

function log(message) {
    console.log(`[e2e] ${message}`)
}

function fail(message) {
    console.error(`[e2e] GAGAL: ${message}`)
    cleanup()
    process.exit(1)
}

function start(name, command, args, env = {}) {
    const child = spawn(command, args, {
        cwd: ROOT,
        env: { ...process.env, ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: process.platform !== 'win32',
    })
    const logFile = fs.createWriteStream(path.join(ROOT, 'tests/e2e/.artifacts', `${name}.log`))
    child.stdout.pipe(logFile)
    child.stderr.pipe(logFile)
    child.on('exit', (code) => code && code !== 0 && log(`${name} berhenti (kode ${code})`))
    children.push(child)
    return child
}

function cleanup() {
    for (const child of children) {
        if (child.exitCode !== null) continue
        try {
            if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'])
            else process.kill(-child.pid, 'SIGTERM')
        } catch {
            // proses sudah berhenti
        }
    }
}

async function waitFor(name, check, timeoutMs = 120_000) {
    const started = Date.now()
    while (Date.now() - started < timeoutMs) {
        try {
            if (await check()) return
        } catch {
            // belum siap
        }
        await new Promise((r) => setTimeout(r, 500))
    }
    fail(`${name} tidak siap dalam ${timeoutMs / 1000} detik (lihat tests/e2e/.artifacts/*.log)`)
}

function findChrome() {
    if (process.env.CHROME_PATH) return process.env.CHROME_PATH
    const candidates = {
        win32: [
            'C:/Program Files/Google/Chrome/Application/chrome.exe',
            'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
        ],
        darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
        linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'],
    }[process.platform] ?? []
    return candidates.find((p) => fs.existsSync(p)) ?? fail('Chrome tidak ditemukan; set CHROME_PATH.')
}

function assertBuildTargetsGateway() {
    const chunks = path.join(ROOT, '.next/static')
    if (!fs.existsSync(chunks)) fail('Folder .next belum ada. Jalankan `pnpm build` dulu (lihat komentar di atas).')
    const stack = [chunks]
    let sawGateway = false
    while (stack.length) {
        const dir = stack.pop()
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name)
            if (entry.isDirectory()) stack.push(full)
            else if (entry.name.endsWith('.js')) {
                const text = fs.readFileSync(full, 'utf8')
                if (/[a-z0-9]{20}\.supabase\.co/.test(text)) {
                    fail('Build mengarah ke Supabase sungguhan. Build ulang dengan NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321.')
                }
                if (text.includes('127.0.0.1:54321')) sawGateway = true
            }
        }
    }
    if (!sawGateway) fail('Build tidak memuat alamat gateway E2E (127.0.0.1:54321).')
}

process.on('SIGINT', () => {
    cleanup()
    process.exit(130)
})

fs.mkdirSync(path.join(ROOT, 'tests/e2e/.artifacts'), { recursive: true })
assertBuildTargetsGateway()
// Cache data Next (unstable_cache) dari run sebelumnya tidak boleh terbawa.
fs.rmSync(path.join(ROOT, '.next/cache/fetch-cache'), { recursive: true, force: true })

log('menyalakan gateway PGlite (migration + seed)…')
start('gateway', process.execPath, ['tests/e2e/gateway.mjs'])
await waitFor('gateway', async () => (await fetch(`${GATEWAY_URL}/rest/v1/agenda?select=id`)).ok)

log(`menyalakan next start di port ${APP_PORT}…`)
start('next', process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(APP_PORT)], {
    NEXT_PUBLIC_SUPABASE_URL: GATEWAY_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'ci-placeholder-anon-key',
    SUPABASE_SECRET_KEY: 'e2e-service-key',
    RATE_LIMIT_SECRET: 'e2e-rate-limit-secret-0123456789abcdef',
    NEXT_TELEMETRY_DISABLED: '1',
})
await waitFor('next', async () => (await fetch(`http://localhost:${APP_PORT}/api/health`)).ok)

log('menyalakan Chrome headless…')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'himatifa-e2e-'))
start('chrome', findChrome(), [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    ...(process.env.CI ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
    'about:blank',
])
await waitFor('chrome', async () => {
    const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()
    return targets.some((t) => t.type === 'page')
})

log('menjalankan skenario…')
// Urutan penting: dashboard memakai data yang dibuat skenario publik (mis. pesanan QRIS).
let status = 0
for (const script of ['tests/e2e/run.mjs', 'tests/e2e/dashboard.mjs']) {
    const result = spawnSync(process.execPath, [script], {
        cwd: ROOT,
        stdio: 'inherit',
        env: { ...process.env, E2E_BASE_URL: `http://localhost:${APP_PORT}`, E2E_CDP_URL: `http://127.0.0.1:${CDP_PORT}` },
    })
    if (result.status !== 0) status = result.status ?? 1
}
cleanup()
try {
    // Di Windows Chrome bisa masih memegang berkas profil sesaat setelah dihentikan.
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
} catch (err) {
    log(`profil Chrome sementara tidak terhapus (${err.code}); diabaikan`)
}
process.exit(status)

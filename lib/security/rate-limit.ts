import 'server-only'
import { LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_MINUTES } from '@/lib/auth/constants'
import { getAdminClient, isAdminClientConfigured } from '@/lib/supabase/admin'

export interface RateLimitRule {
    bucket: string
    limit: number
    windowSeconds: number
}

/**
 * Kebijakan rate limit terpusat (mudah diaudit & diubah).
 *
 * Kunci per-IP di-hash (HMAC). Batas publik sengaja cukup longgar karena banyak
 * mahasiswa berbagi satu IP publik (NAT Wi-Fi kampus); perlindungan utama tetap
 * validasi server, constraint database, honeypot & token yang tidak bisa ditebak.
 */
export const RATE_LIMITS = {
    loginIp: { bucket: 'login-ip', limit: 30, windowSeconds: 15 * 60 },
    loginAccount: { bucket: 'login-account', limit: LOGIN_MAX_ATTEMPTS, windowSeconds: LOGIN_WINDOW_MINUTES * 60 },
    aspirasiSubmit: { bucket: 'aspirasi-submit', limit: 20, windowSeconds: 60 * 60 },
    aspirasiTrack: { bucket: 'aspirasi-track', limit: 60, windowSeconds: 10 * 60 },
    orderCreate: { bucket: 'order-create', limit: 20, windowSeconds: 10 * 60 },
    orderLookup: { bucket: 'order-lookup', limit: 300, windowSeconds: 10 * 60 },
    proofUpload: { bucket: 'proof-upload', limit: 15, windowSeconds: 60 * 60 },
    contact: { bucket: 'contact', limit: 10, windowSeconds: 60 * 60 },
    publicationRequest: { bucket: 'publication-request', limit: 10, windowSeconds: 60 * 60 },
    publicationTrack: { bucket: 'publication-track', limit: 60, windowSeconds: 10 * 60 },
    // Banyak mahasiswa mendaftar dari satu Wi-Fi kampus; duplikasi NIM dicegah database.
    eventRegister: { bucket: 'event-register', limit: 40, windowSeconds: 10 * 60 },
    // Pencatat kunjungan: longgar (NAT kampus), hanya mencegah banjir data palsu.
    pageView: { bucket: 'page-view', limit: 600, windowSeconds: 10 * 60 },
    // Check-in presensi terjadi serentak dari satu jaringan; duplikasi NIM dicegah database.
    presensi: { bucket: 'presensi', limit: 300, windowSeconds: 10 * 60 },
    presensiLookup: { bucket: 'presensi-lookup', limit: 600, windowSeconds: 10 * 60 },
    chatIp: { bucket: 'chat-ip', limit: 30, windowSeconds: 5 * 60 },
    chatGlobal: { bucket: 'chat-global', limit: Number(process.env.CHAT_DAILY_LIMIT) || 1500, windowSeconds: 24 * 60 * 60 },
    cspReport: { bucket: 'csp-report', limit: 30, windowSeconds: 10 * 60 },
} satisfies Record<string, RateLimitRule>

export interface RateLimitResult {
    allowed: boolean
    hits: number
    remaining: number
    retryAfterSeconds: number
}

// Fallback per-instance bila database tidak tersedia (lebih baik daripada tanpa limit).
const memoryStore = new Map<string, { hits: number; resetAt: number }>()

function memoryConsume(rule: RateLimitRule, key: string, cost: number) {
    const now = Date.now()
    const id = `${rule.bucket}:${key}`
    const entry = memoryStore.get(id)
    if (!entry || entry.resetAt <= now) {
        const fresh = { hits: cost, resetAt: now + rule.windowSeconds * 1000 }
        memoryStore.set(id, fresh)
        if (memoryStore.size > 10_000) {
            for (const [k, v] of memoryStore) if (v.resetAt <= now) memoryStore.delete(k)
        }
        return fresh
    }
    entry.hits += cost
    return entry
}

function toResult(rule: RateLimitRule, hits: number, resetAt: number, cost: number): RateLimitResult {
    // cost 0 (peek): diblokir bila kuota sudah habis; cost > 0: diblokir bila melewati batas.
    const allowed = cost === 0 ? hits < rule.limit : hits <= rule.limit
    return {
        allowed,
        hits,
        remaining: Math.max(rule.limit - hits, 0),
        retryAfterSeconds: allowed ? 0 : Math.max(Math.ceil((resetAt - Date.now()) / 1000), 1),
    }
}

async function consumeInternal(rule: RateLimitRule, key: string, cost: number): Promise<RateLimitResult> {
    if (isAdminClientConfigured()) {
        try {
            const { data, error } = await getAdminClient().rpc('consume_rate_limit', {
                p_bucket: rule.bucket,
                p_key: key,
                p_window_seconds: rule.windowSeconds,
                p_cost: cost,
            })
            if (error) throw error
            const row = Array.isArray(data) ? data[0] : data
            if (row && typeof row.hits === 'number') {
                return toResult(rule, row.hits, new Date(row.reset_at).getTime(), cost)
            }
        } catch (err) {
            console.error('[rate-limit] fallback ke memori:', (err as Error).message)
        }
    }
    const entry = memoryConsume(rule, key, cost)
    return toResult(rule, entry.hits, entry.resetAt, cost)
}

export function consumeRateLimit(rule: RateLimitRule, key: string, cost = 1): Promise<RateLimitResult> {
    return consumeInternal(rule, key, cost)
}

export function peekRateLimit(rule: RateLimitRule, key: string): Promise<RateLimitResult> {
    return consumeInternal(rule, key, 0)
}

export async function resetRateLimit(rule: RateLimitRule, key: string): Promise<void> {
    memoryStore.delete(`${rule.bucket}:${key}`)
    if (!isAdminClientConfigured()) return
    try {
        await getAdminClient().rpc('reset_rate_limit', { p_bucket: rule.bucket, p_key: key })
    } catch (err) {
        console.error('[rate-limit] reset gagal:', (err as Error).message)
    }
}

export function formatRetryAfter(seconds: number): string {
    const minutes = Math.floor(seconds / 60)
    const rest = seconds % 60
    return minutes > 0 ? `${minutes} menit ${String(rest).padStart(2, '0')} detik` : `${rest} detik`
}

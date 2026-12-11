import 'server-only'
import { createHmac } from 'node:crypto'

type HeaderSource = Pick<Headers, 'get'>

/**
 * IP klien. Di Vercel, `x-real-ip`/`x-forwarded-for` ditulis ulang oleh edge
 * (nilai dari klien tidak diteruskan), sehingga tidak bisa dipalsukan.
 */
export function getClientIp(headers: HeaderSource): string {
    const realIp = headers.get('x-real-ip')?.trim()
    if (realIp) return realIp
    const forwarded = headers.get('x-forwarded-for')
    if (forwarded) {
        const first = forwarded.split(',')[0]?.trim()
        if (first) return first
    }
    return 'unknown'
}

let warnedMissingSecret = false

function hashingSecret(): string {
    const secret = process.env.RATE_LIMIT_SECRET || process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
    if (secret) return secret
    if (process.env.NODE_ENV === 'production' && !warnedMissingSecret) {
        warnedMissingSecret = true
        console.warn('[security] RATE_LIMIT_SECRET belum diatur; memakai secret pengembangan.')
    }
    return 'himatifa-dev-only-secret'
}

/**
 * Pseudonimisasi identifier (IP, email) sebelum disimpan untuk rate limiting:
 * database tidak pernah menyimpan IP/email mentah.
 */
export function hashIdentifier(purpose: string, value: string): string {
    return createHmac('sha256', hashingSecret()).update(`${purpose}:${value.toLowerCase()}`).digest('hex').slice(0, 48)
}

/**
 * Proteksi CSRF untuk Route Handler (Server Action sudah dicek otomatis oleh Next.js):
 * hanya terima request dari origin yang sama.
 */
export function isSameOriginRequest(headers: HeaderSource): boolean {
    const fetchSite = headers.get('sec-fetch-site')
    if (fetchSite && fetchSite !== 'same-origin') return false

    const origin = headers.get('origin')
    const host = headers.get('x-forwarded-host') || headers.get('host')
    if (!origin) return fetchSite === 'same-origin'
    if (!host) return false
    try {
        return new URL(origin).host === host
    } catch {
        return false
    }
}

/**
 * Content Security Policy ketat berbasis nonce (per request) + 'strict-dynamic'.
 * Tidak ada 'unsafe-inline'/'unsafe-eval' untuk script di production.
 * style-src tetap 'unsafe-inline' karena atribut style dari React/framer-motion
 * tidak dapat diberi nonce (risiko injeksi CSS jauh lebih rendah daripada script).
 */

export interface CspOptions {
    nonce: string
    isDev: boolean
    supabaseUrl?: string | null
    reportPath?: string
}

function supabaseOrigins(supabaseUrl?: string | null): string[] {
    if (!supabaseUrl) return []
    try {
        const url = new URL(supabaseUrl)
        const wsProtocol = url.protocol === 'http:' ? 'ws:' : 'wss:'
        return [url.origin, `${wsProtocol}//${url.host}`]
    } catch {
        return []
    }
}

export function buildContentSecurityPolicy({ nonce, isDev, supabaseUrl, reportPath = '/api/csp-report' }: CspOptions): string {
    const connect = ["'self'", ...supabaseOrigins(supabaseUrl)]
    if (isDev) connect.push('ws:', 'wss:')

    const directives: Record<string, string[]> = {
        'default-src': ["'self'"],
        'script-src': ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(isDev ? ["'unsafe-eval'"] : [])],
        'style-src': ["'self'", "'unsafe-inline'"],
        // Origin Supabase http hanya ada di lokal/E2E; di produksi (https) sudah tercakup `https:`.
        'img-src': ["'self'", 'data:', 'blob:', 'https:', ...supabaseOrigins(supabaseUrl).filter((o) => o.startsWith('http:'))],
        'font-src': ["'self'", 'data:'],
        'media-src': ["'self'", 'blob:'],
        'connect-src': connect,
        'frame-src': ["'none'"],
        'worker-src': ["'self'", 'blob:'],
        'manifest-src': ["'self'"],
        'object-src': ["'none'"],
        'base-uri': ["'self'"],
        'form-action': ["'self'"],
        'frame-ancestors': ["'none'"],
        'report-uri': [reportPath],
        'report-to': ['csp-endpoint'],
    }

    const policy = Object.entries(directives).map(([name, values]) => `${name} ${values.join(' ')}`)
    if (!isDev) policy.push('upgrade-insecure-requests')
    return policy.join('; ')
}

/** Nonce 128-bit dari CSPRNG (Web Crypto: tersedia di runtime Node.js proxy). */
export function generateNonce(): string {
    const bytes = new Uint8Array(16)
    crypto.getRandomValues(bytes)
    let binary = ''
    for (const byte of bytes) binary += String.fromCharCode(byte)
    return btoa(binary)
}

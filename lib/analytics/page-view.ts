import { z } from '@/lib/zod'

/** Halaman yang TIDAK dicatat: area staf, login, API, dan data pribadi. */
const EXCLUDED_PREFIXES = ['/admin', '/adminekraf', '/bendum', '/sekum', '/login', '/api', '/auth']

/** Segmen dinamis yang memuat kode pribadi diganti placeholder sebelum disimpan. */
const DYNAMIC_SEGMENTS: [RegExp, string][] = [
    [/^\/ekrafstore\/orders\/[^/]+/i, '/ekrafstore/orders/:kode'],
    [/^\/presensi\/[^/]+/i, '/presensi/:kode'],
]

export const DEVICES = ['Mobile', 'Desktop / PC', 'Tablet / iPad'] as const
export type Device = (typeof DEVICES)[number]

export const INTERNAL_REFERRER = 'Navigasi Internal Portal'

/** Normalisasi path; null berarti halaman tidak dicatat. */
export function normalizeTrackedPath(rawPath: string): string | null {
    if (typeof rawPath !== 'string' || !rawPath.startsWith('/')) return null
    let path = rawPath.split(/[?#]/)[0]
    try {
        path = decodeURI(path)
    } catch {
        return null
    }
    path = path.replace(/\/{2,}/g, '/')
    if (path.length > 1) path = path.replace(/\/+$/, '')
    const lower = path.toLowerCase()
    if (EXCLUDED_PREFIXES.some((p) => lower === p || lower.startsWith(`${p}/`))) return null
    for (const [pattern, replacement] of DYNAMIC_SEGMENTS) {
        if (pattern.test(path)) return replacement
    }
    if (path.length > 300 || !/^\/[A-Za-z0-9/_.~%:-]*$/.test(path)) return null
    return path
}

export function categorizePath(path: string): string {
    if (path === '/') return 'Beranda'
    if (path.startsWith('/news')) return 'Berita'
    if (path.startsWith('/events')) return 'Agenda'
    if (path.startsWith('/ekrafstore')) return 'Ekraf Store'
    if (path.startsWith('/aspirasi') || path.startsWith('/presensi') || path.startsWith('/contact')) return 'Layanan'
    if (path.startsWith('/akademik') || path.startsWith('/showcase')) return 'Akademik'
    return 'Halaman Publik'
}

const KNOWN_SOURCES: [RegExp, string][] = [
    [/(^|\.)google\./, 'Google Search'],
    [/(^|\.)bing\.com$/, 'Bing'],
    [/(^|\.)duckduckgo\.com$/, 'DuckDuckGo'],
    [/(^|\.)(instagram\.com|l\.instagram\.com)$/, 'Instagram'],
    [/(^|\.)(facebook\.com|fb\.com|l\.facebook\.com)$/, 'Facebook'],
    [/(^|\.)(t\.co|twitter\.com|x\.com)$/, 'X / Twitter'],
    [/(^|\.)linkedin\.com$/, 'LinkedIn'],
    [/(^|\.)(wa\.me|whatsapp\.com)$/, 'WhatsApp'],
    [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'],
    [/(^|\.)tiktok\.com$/, 'TikTok'],
    [/(^|\.)um-surabaya\.ac\.id$/, 'Website UMSURA'],
]

/**
 * Sumber kunjungan sebagai label ringkas (hanya host, tanpa path/query yang bisa
 * memuat data pribadi). null = akses langsung.
 */
export function classifyReferrer(referrer: string, ownHost: string): string | null {
    if (!referrer) return null
    let host: string
    try {
        host = new URL(referrer).hostname.toLowerCase()
    } catch {
        return null
    }
    if (!host) return null
    if (host === ownHost.toLowerCase()) return INTERNAL_REFERRER
    for (const [pattern, label] of KNOWN_SOURCES) {
        if (pattern.test(host)) return label
    }
    return host.replace(/^www\./, '').slice(0, 120)
}

export function detectDevice(userAgent: string, viewportWidth: number): Device {
    const ua = userAgent || ''
    if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) return 'Tablet / iPad'
    if (/Mobi|iPhone|iPod|Android.*Mobile|Windows Phone/i.test(ua)) return 'Mobile'
    if (viewportWidth > 0 && viewportWidth < 768) return 'Mobile'
    return 'Desktop / PC'
}

const uuid = z.uuid()

export const pageViewPayloadSchema = z.discriminatedUnion('type', [
    z.object({
        type: z.literal('view'),
        path: z.string().max(400),
        title: z.string().max(400).optional(),
        referrer: z.string().max(120).nullable().optional(),
        device: z.enum(DEVICES),
        visitorId: uuid,
        sessionId: uuid,
    }),
    z.object({
        type: z.literal('duration'),
        viewId: uuid,
        visitorId: uuid,
        seconds: z.number().int().min(0).max(24 * 60 * 60),
    }),
])
export type PageViewPayload = z.infer<typeof pageViewPayloadSchema>

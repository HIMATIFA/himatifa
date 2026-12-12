/**
 * Tipe & helper murni berita — aman dipakai di server maupun client component.
 * (Query database ada di `berita.ts` yang server-only.)
 */

export const SITE_URL = 'https://himatifa.or.id'

export interface BeritaPublik {
    id: string
    title: string
    slug: string | null
    category: string | null
    author: string | null
    image: string | null
    link: string | null
    excerpt: string | null
    published_at: string | null
    /** Isi artikel (Markdown). Hanya dimuat di halaman detail. */
    content?: string | null
}

/** Format slug dari dashboard admin (`generateSlug`): huruf kecil, angka, tanda hubung. */
const SLUG_PATTERN = /^[a-z0-9-]{1,200}$/

export function isValidBeritaSlug(slug: string | null | undefined): slug is string {
    return !!slug && SLUG_PATTERN.test(slug) && /[a-z0-9]/.test(slug)
}

/** Path halaman detail, atau `null` bila berita tidak punya slug yang valid. */
export function beritaDetailPath(article: Pick<BeritaPublik, 'slug'>): string | null {
    return isValidBeritaSlug(article.slug) ? `/news/${article.slug}` : null
}

/**
 * Hanya URL http(s) absolut yang boleh dirender sebagai tautan keluar. Menolak skema lain
 * (`javascript:`, `data:`, dll.) sebagai lapisan tambahan di atas proteksi React & CSP.
 */
export function safeExternalUrl(value: string | null | undefined): string | null {
    if (!value) return null
    try {
        const url = new URL(value.trim())
        return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null
    } catch {
        return null
    }
}

export function isKompasianaUrl(url: string | null): boolean {
    if (!url) return false
    try {
        const host = new URL(url).hostname.toLowerCase()
        return host === 'kompasiana.com' || host.endsWith('.kompasiana.com')
    } catch {
        return false
    }
}

/** Sumber gambar yang aman: path lokal (`/…`, bukan `//…`) atau URL http(s) absolut. */
export function safeImageSrc(value: string | null | undefined): string | null {
    if (!value) return null
    const trimmed = value.trim()
    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed
    return safeExternalUrl(trimmed)
}

/** URL absolut untuk metadata/JSON-LD (Open Graph membutuhkan URL penuh). */
export function absoluteUrl(src: string): string {
    return src.startsWith('/') ? `${SITE_URL}${src}` : src
}

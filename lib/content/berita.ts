import 'server-only'
import { cache } from 'react'
import { getPublicClient } from '@/lib/supabase/public'
import { isValidBeritaSlug, type BeritaPublik } from './berita-shared'

export * from './berita-shared'

/**
 * Akses data berita untuk halaman publik (server-rendered agar terindeks mesin pencari).
 * Memakai client ANON: RLS hanya mengizinkan baris berstatus `Published`, dan filter
 * status di bawah tetap dipasang sebagai lapisan kedua.
 */

const COLUMNS = 'id, title, slug, category, author, image, link, excerpt, published_at'
/** Detail juga memuat isi artikel (daftar & sitemap tidak butuh isi panjang). */
const DETAIL_COLUMNS = `${COLUMNS}, content`
// Anggaran waktu total per query (postgrest-js me-retry GET 1s/2s/4s saat jaringan gagal).
const QUERY_TIMEOUT_MS = 5_000
/** Batas atas baris yang diambil untuk daftar & sitemap (melindungi memori/latensi). */
const LIST_LIMIT = 300

export type BeritaListResult = { articles: BeritaPublik[]; failed: boolean }

export async function listPublishedBerita(): Promise<BeritaListResult> {
    try {
        const { data, error } = await getPublicClient()
            .from('berita')
            .select(COLUMNS)
            .eq('status', 'Published')
            .order('published_at', { ascending: false, nullsFirst: false })
            .order('created_at', { ascending: false })
            .limit(LIST_LIMIT)
            .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS))
        if (error) throw new Error(error.message)
        return { articles: (data ?? []) as BeritaPublik[], failed: false }
    } catch (err) {
        console.error('[berita] gagal memuat daftar berita publik:', err instanceof Error ? err.message : err)
        return { articles: [], failed: true }
    }
}

export class BeritaUnavailableError extends Error {
    constructor() {
        super('Berita tidak dapat dimuat saat ini.')
        this.name = 'BeritaUnavailableError'
    }
}

/**
 * Satu berita berdasarkan slug. `null` = tidak ada / belum dipublikasikan (→ 404).
 * Gangguan database melempar `BeritaUnavailableError` (→ 500) agar mesin pencari
 * mencoba lagi alih-alih menghapus halaman dari indeks.
 * Dibungkus `cache()` sehingga `generateMetadata` dan halaman berbagi satu query per request.
 */
export const getPublishedBeritaBySlug = cache(async (slug: string): Promise<BeritaPublik | null> => {
    if (!isValidBeritaSlug(slug)) return null
    try {
        const { data, error } = await getPublicClient()
            .from('berita')
            .select(DETAIL_COLUMNS)
            .eq('slug', slug)
            .eq('status', 'Published')
            .order('published_at', { ascending: false, nullsFirst: false })
            .limit(1)
            .abortSignal(AbortSignal.timeout(QUERY_TIMEOUT_MS))
        if (error) throw new Error(error.message)
        return ((data ?? [])[0] as BeritaPublik | undefined) ?? null
    } catch (err) {
        console.error('[berita] gagal memuat berita:', err instanceof Error ? err.message : err)
        throw new BeritaUnavailableError()
    }
})

/** Slug + tanggal untuk sitemap. Gagal → daftar kosong (sitemap tetap valid). */
export async function listPublishedBeritaSlugs(): Promise<Array<{ slug: string; published_at: string | null }>> {
    const { articles } = await listPublishedBerita()
    const result: Array<{ slug: string; published_at: string | null }> = []
    for (const article of articles) {
        if (isValidBeritaSlug(article.slug)) result.push({ slug: article.slug, published_at: article.published_at })
    }
    return result
}

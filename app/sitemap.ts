import type { MetadataRoute } from 'next'
import { SITE_URL, listPublishedBeritaSlugs } from '@/lib/content/berita'

// Sitemap di-generate ulang paling lama tiap jam (ISR) agar berita baru ikut terindeks.
export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const lastModified = new Date()

    const publicRoutes: Array<{
        path: string
        changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency']
        priority: number
    }> = [
        { path: '', changeFrequency: 'weekly', priority: 1.0 },
        { path: '/about', changeFrequency: 'monthly', priority: 0.8 },
        { path: '/departement', changeFrequency: 'monthly', priority: 0.8 },
        { path: '/events', changeFrequency: 'weekly', priority: 0.9 },
        { path: '/news', changeFrequency: 'weekly', priority: 0.9 },
        { path: '/contact', changeFrequency: 'monthly', priority: 0.7 },
        { path: '/akademik', changeFrequency: 'monthly', priority: 0.8 },
        { path: '/aspirasi', changeFrequency: 'monthly', priority: 0.7 },
        { path: '/showcase', changeFrequency: 'weekly', priority: 0.8 },
        { path: '/ekrafstore', changeFrequency: 'weekly', priority: 0.8 },
    ]

    const staticEntries: MetadataRoute.Sitemap = publicRoutes.map((route) => ({
        url: `${SITE_URL}${route.path}`,
        lastModified,
        changeFrequency: route.changeFrequency,
        priority: route.priority,
    }))

    // Gagal memuat berita → sitemap tetap valid berisi halaman statis.
    const berita = await listPublishedBeritaSlugs()
    const beritaEntries: MetadataRoute.Sitemap = berita.map(({ slug, published_at }) => {
        const published = published_at ? new Date(published_at) : null
        return {
            url: `${SITE_URL}/news/${slug}`,
            lastModified: published && !Number.isNaN(published.getTime()) ? published : lastModified,
            changeFrequency: 'monthly',
            priority: 0.7,
        }
    })

    return [...staticEntries, ...beritaEntries]
}

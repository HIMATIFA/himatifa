import { JsonLd } from '@/components/seo/JsonLd'
import { SITE_URL, beritaDetailPath, listPublishedBerita, safeExternalUrl, safeImageSrc } from '@/lib/content/berita'
import NewsClient from './NewsClient'

/**
 * Daftar berita di-render di server: konten berita langsung ada di HTML sehingga
 * terindeks mesin pencari. Pencarian & filter tetap interaktif di `NewsClient`.
 */
export default async function NewsPage() {
    const { articles: rows, failed } = await listPublishedBerita()
    // Sanitasi di batas server: URL tidak aman tidak pernah ikut terkirim ke browser.
    const articles = rows.map((row) => ({ ...row, link: safeExternalUrl(row.link), image: safeImageSrc(row.image) }))

    const listed = articles
        .map((article) => ({ article, path: beritaDetailPath(article) }))
        .filter((item): item is { article: (typeof articles)[number]; path: string } => item.path !== null)
        .slice(0, 30)

    const collectionJsonLd = {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Berita & Artikel HIMATIFA UMSURA',
        description:
            'Kumpulan berita terbaru, artikel teknologi, liputan kegiatan, dan prestasi mahasiswa Informatika UMSURA.',
        url: `${SITE_URL}/news`,
        isPartOf: { '@type': 'WebSite', name: 'HIMATIFA UMSURA', url: SITE_URL },
        mainEntity: {
            '@type': 'ItemList',
            itemListElement: listed.map(({ article, path }, index) => ({
                '@type': 'ListItem',
                position: index + 1,
                url: `${SITE_URL}${path}`,
                name: article.title,
            })),
        },
    }

    return (
        <>
            <JsonLd data={collectionJsonLd} />
            <NewsClient initialArticles={articles} loadFailed={failed} />
        </>
    )
}

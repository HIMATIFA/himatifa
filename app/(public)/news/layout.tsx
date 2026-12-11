import type { Metadata } from 'next'

export const metadata: Metadata = {
    title: 'Berita & Artikel',
    description:
        'Kumpulan berita terbaru, artikel teknologi, liputan kegiatan, dan prestasi mahasiswa Informatika Universitas Muhammadiyah Surabaya.',
    alternates: {
        canonical: '/news',
    },
    openGraph: {
        title: 'Berita & Artikel | HIMATIFA UMSURA',
        description:
            'Berita terbaru, liputan kegiatan, dan informasi prestasi mahasiswa Informatika UMSURA.',
        url: 'https://himatifa.or.id/news',
        siteName: 'HIMATIFA UMSURA',
        images: [
            {
                url: '/himatifabg.png',
                width: 1200,
                height: 630,
                alt: 'Berita HIMATIFA UMSURA',
            },
        ],
        locale: 'id_ID',
        type: 'website',
    },
}

// JSON-LD halaman daftar ada di page.tsx; halaman detail punya NewsArticle sendiri.
export default function NewsLayout({ children }: { children: React.ReactNode }) {
    return children
}

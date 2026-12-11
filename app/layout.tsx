import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { headers } from 'next/headers'
import { Plus_Jakarta_Sans, Geist_Mono } from 'next/font/google'
import { PageViewTracker } from '@/components/analytics/PageViewTracker'
import { JsonLd } from '@/components/seo/JsonLd'
import { SiteSettingsProvider } from '@/components/providers/SiteSettingsProvider'
import { getPublicSiteSettings } from '@/lib/content/site-settings.server'
import './globals.css'

const jakarta = Plus_Jakarta_Sans({
    subsets: ['latin'],
    variable: '--font-jakarta',
    weight: ['400', '500', '600', '700', '800'],
})

const geistMono = Geist_Mono({
    variable: '--font-geist-mono',
    subsets: ['latin'],
})

export const metadata: Metadata = {
    metadataBase: new URL('https://himatifa.or.id'),
    title: {
        default: 'Himpunan Mahasiswa Informatika UMSURA — Website Resmi HIMATIFA',
        template: '%s | Himpunan Mahasiswa Informatika UMSURA',
    },
    description:
        'HIMATIFA (Himpunan Mahasiswa Informatika) UMSURA adalah organisasi mahasiswa yang berfokus pada pengembangan potensi akademik, non-akademik, serta riset teknologi di Universitas Muhammadiyah Surabaya.',
    applicationName: 'Himpunan Mahasiswa Informatika UMSURA',
    icons: {
        icon: [
            {
                url: '/himatifabg.png',
                sizes: '192x192',
                type: 'image/png',
            },
            {
                url: '/himatifabg.png',
                sizes: '48x48',
                type: 'image/png',
            },
        ],
        shortcut: '/himatifabg.png',
        apple: [
            {
                url: '/himatifabg.png',
                sizes: '180x180',
                type: 'image/png',
            },
        ],
    },
    openGraph: {
        title: 'Himpunan Mahasiswa Informatika UMSURA — Inovasi Tanpa Batas',
        description:
            'Website Resmi Himpunan Mahasiswa Informatika Universitas Muhammadiyah Surabaya.',
        url: 'https://himatifa.or.id',
        siteName: 'Himpunan Mahasiswa Informatika UMSURA',
        images: [
            {
                url: '/himatifabg.png',
                width: 1200,
                height: 630,
                alt: 'Logo HIMATIFA UMSURA',
            },
        ],
        locale: 'id_ID',
        type: 'website',
    },
    twitter: {
        card: 'summary_large_image',
        title: 'Himpunan Mahasiswa Informatika UMSURA — Inovasi Tanpa Batas',
        description:
            'Website Resmi Himpunan Mahasiswa Informatika Universitas Muhammadiyah Surabaya.',
        images: ['/himatifabg.png'],
    },
}

export const viewport: Viewport = {
    colorScheme: 'light dark',
    themeColor: [
        { media: '(prefers-color-scheme: light)', color: 'white' },
        { media: '(prefers-color-scheme: dark)', color: 'black' },
    ],
}

export default async function RootLayout({
                                       children,
                                   }: Readonly<{
    children: React.ReactNode
}>) {
    // Membaca nonce CSP dari proxy.ts. Ini juga membuat semua halaman dirender
    // dinamis (wajib untuk CSP berbasis nonce: tiap respons punya nonce unik).
    const nonce = (await headers()).get('x-nonce') ?? undefined
    // Pengaturan publik (kontak, fitur, maintenance) dibaca di server & dicache:
    // tanpa permintaan tambahan dari browser dan tanpa kedipan nilai bawaan.
    const siteSettings = await getPublicSiteSettings()

    const websiteSchema = {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: 'Himpunan Mahasiswa Informatika UMSURA',
        alternateName: ['HIMATIFA UMSURA', 'HIMATIFA'],
        url: 'https://himatifa.or.id/',
    }

    return (
        <html lang="id" className={`${jakarta.variable} ${geistMono.variable} bg-[#f4f8fc]`}>
        <head>
            <JsonLd data={websiteSchema} nonce={nonce} />
        </head>
        <body className={`${jakarta.className} font-sans antialiased`}>
        <SiteSettingsProvider value={siteSettings}>{children}</SiteSettingsProvider>
        <PageViewTracker />
        {process.env.NODE_ENV === 'production' && <Analytics />}
        </body>
        </html>
    )
}
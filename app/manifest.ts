import type { MetadataRoute } from 'next'

/** Web App Manifest: nama, warna & ikon resmi saat situs disimpan ke layar utama. */
export default function manifest(): MetadataRoute.Manifest {
    return {
        name: 'Himpunan Mahasiswa Informatika UMSURA',
        short_name: 'HIMATIFA',
        description: 'Website Resmi Himpunan Mahasiswa Informatika Universitas Muhammadiyah Surabaya.',
        id: '/',
        start_url: '/',
        scope: '/',
        display: 'browser',
        lang: 'id',
        background_color: '#f4f8fc',
        theme_color: '#ffffff',
        icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-500.png', sizes: '500x500', type: 'image/png', purpose: 'any' },
        ],
    }
}

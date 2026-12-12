import type { Metadata } from 'next'

// Formulir internal antar-departemen: dibagikan lewat tautan oleh Medkominfo,
// tidak ditautkan dari navigasi publik dan tidak diindeks mesin pencari.
export const metadata: Metadata = {
    title: 'Permintaan Publikasi Medkominfo',
    description: 'Formulir pengajuan publikasi (poster, video, liputan, rilis berita) ke Departemen Medkominfo HIMATIFA UMSURA.',
    alternates: { canonical: '/permintaan-publikasi' },
    robots: { index: false, follow: false },
}

export default function PermintaanPublikasiLayout({ children }: { children: React.ReactNode }) {
    return children
}

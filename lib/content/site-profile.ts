/**
 * Tipe & nilai bawaan profil situs — tanpa dependensi validasi, aman untuk bundle browser.
 * Skema & penggabungan ada di `site-profile-schema.ts` (server/admin).
 */

export const SOCIAL_KEYS = ['instagram', 'linkedin', 'github', 'youtube', 'tiktok'] as const
export type SocialKey = (typeof SOCIAL_KEYS)[number]

export interface SiteProfile {
    siteName: string
    tagline: string
    description: string
    email: string
    phone: string
    address: string
    officeHours: string
    /** WhatsApp admin Ekraf Store (CS & konfirmasi pesanan). */
    ekrafPhone: string
    /** Nomor tujuan transfer SeaBank / DANA untuk pesanan Ekraf. */
    ekrafAccountNumber: string
    /** Nama pemilik rekening tujuan transfer. */
    ekrafAccountHolder: string
    social: Record<SocialKey, string>
}

export interface SiteFeatures {
    allowEventRegistration: boolean
}

/** Nilai bawaan = data yang sebelumnya ditulis langsung di footer & halaman kontak. */
export const DEFAULT_SITE_PROFILE: SiteProfile = {
    siteName: 'HIMATIFA UMSURA',
    tagline: 'Himpunan Mahasiswa Informatika',
    description:
        'Himpunan Mahasiswa Informatika Universitas Muhammadiyah Surabaya. Bertumbuh, berkolaborasi, dan menghadirkan dampak positif berkelanjutan.',
    email: 'himatifa@um-surabaya.ac.id',
    phone: '+62 896-0126-1250',
    address: 'Gedung F Lt. 3, Universitas Muhammadiyah Surabaya\nJl. Sutorejo No. 59, Mulyorejo, Surabaya, Jawa Timur 60113',
    officeHours: 'Senin – Jumat (09.00 – 16.30 WIB)',
    ekrafPhone: '0877-6272-8979',
    ekrafAccountNumber: '087762728979',
    ekrafAccountHolder: 'HIMATIFA PREMIUM SERVICES',
    social: {
        instagram: 'https://instagram.com/himatifa_umsurabaya',
        linkedin: '',
        github: 'https://github.com/himatifa',
        youtube: 'https://youtube.com/@himatifa',
        tiktok: '',
    },
}

export const DEFAULT_SITE_FEATURES: SiteFeatures = { allowEventRegistration: true }

/** "+62 896-0126-1250" → "6289601261250" untuk tautan wa.me / tel:. */
export function phoneDigits(phone: string): string {
    const digits = phone.replace(/\D/g, '')
    return digits.startsWith('0') ? `62${digits.slice(1)}` : digits
}

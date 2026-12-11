import { z } from '@/lib/zod'
import { sanitizeText } from '@/lib/security/validation'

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
    social: {
        instagram: 'https://instagram.com/himatifa_umsurabaya',
        linkedin: '',
        github: 'https://github.com/himatifa',
        youtube: 'https://youtube.com/@himatifa',
        tiktok: '',
    },
}

export const DEFAULT_SITE_FEATURES: SiteFeatures = { allowEventRegistration: true }

const field = (min: number, max: number, label: string) =>
    z.preprocess(sanitizeText, z.string().min(min, `${label} wajib diisi.`).max(max, `${label} maksimal ${max} karakter.`))

/** Tautan sosial: kosong atau URL https (mencegah javascript:/data: di href publik). */
const socialUrl = z.preprocess(
    sanitizeText,
    z.union([
        z.literal(''),
        z
            .string()
            .max(200, 'Tautan maksimal 200 karakter.')
            .regex(/^https:\/\/[^\s"<>]+$/, 'Tautan media sosial harus diawali https://'),
    ])
)

export const siteProfileSchema = z.object({
    siteName: field(2, 80, 'Nama situs'),
    tagline: field(2, 120, 'Tagline'),
    description: field(10, 400, 'Deskripsi'),
    email: z.preprocess((v) => sanitizeText(v).toLowerCase(), z.email('Format email tidak valid.').max(254)),
    phone: z.preprocess(
        sanitizeText,
        z.string().regex(/^\+?[0-9][0-9\s-]{7,20}$/, 'Nomor telepon tidak valid (contoh: +62 896-0126-1250).')
    ),
    address: field(5, 300, 'Alamat'),
    officeHours: field(3, 120, 'Jam pelayanan'),
    social: z.object(Object.fromEntries(SOCIAL_KEYS.map((k) => [k, socialUrl])) as Record<SocialKey, typeof socialUrl>),
})

/** Gabungkan nilai tersimpan dengan bawaan; nilai yang tidak valid diabaikan per-field. */
export function mergeSiteProfile(stored: unknown): SiteProfile {
    if (!stored || typeof stored !== 'object') return DEFAULT_SITE_PROFILE
    const source = stored as Record<string, unknown>
    const result: SiteProfile = { ...DEFAULT_SITE_PROFILE, social: { ...DEFAULT_SITE_PROFILE.social } }
    const textKeys = ['siteName', 'tagline', 'description', 'email', 'phone', 'address', 'officeHours'] as const
    for (const key of textKeys) {
        const parsed = siteProfileSchema.shape[key].safeParse(source[key])
        if (parsed.success) result[key] = parsed.data as string
    }
    const social = (source.social && typeof source.social === 'object' ? source.social : {}) as Record<string, unknown>
    for (const key of SOCIAL_KEYS) {
        if (!(key in social)) continue
        const parsed = socialUrl.safeParse(social[key])
        if (parsed.success) result.social[key] = parsed.data
    }
    return result
}

/** "+62 896-0126-1250" → "6289601261250" untuk tautan wa.me / tel:. */
export function phoneDigits(phone: string): string {
    const digits = phone.replace(/\D/g, '')
    return digits.startsWith('0') ? `62${digits.slice(1)}` : digits
}

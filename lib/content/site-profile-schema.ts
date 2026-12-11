import { z } from '@/lib/zod'
import { sanitizeText } from '@/lib/security/sanitize'
import { DEFAULT_SITE_PROFILE, SOCIAL_KEYS, type SiteProfile, type SocialKey } from '@/lib/content/site-profile'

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
    ekrafPhone: z.preprocess(
        sanitizeText,
        z.string().regex(/^\+?[0-9][0-9\s-]{7,20}$/, 'Nomor WhatsApp Ekraf tidak valid (contoh: 0877-6272-8979).')
    ),
    ekrafAccountNumber: z.preprocess(
        (v) => sanitizeText(v).replace(/[\s-]/g, ''),
        z.string().regex(/^[0-9]{6,20}$/, 'Nomor rekening/e-wallet hanya angka (6–20 digit).')
    ),
    ekrafAccountHolder: field(2, 80, 'Nama pemilik rekening'),
    social: z.object(Object.fromEntries(SOCIAL_KEYS.map((k) => [k, socialUrl])) as Record<SocialKey, typeof socialUrl>),
})

/** Gabungkan nilai tersimpan dengan bawaan; nilai yang tidak valid diabaikan per-field. */
export function mergeSiteProfile(stored: unknown): SiteProfile {
    if (!stored || typeof stored !== 'object') return DEFAULT_SITE_PROFILE
    const source = stored as Record<string, unknown>
    const result: SiteProfile = { ...DEFAULT_SITE_PROFILE, social: { ...DEFAULT_SITE_PROFILE.social } }
    const textKeys = [
        'siteName',
        'tagline',
        'description',
        'email',
        'phone',
        'address',
        'officeHours',
        'ekrafPhone',
        'ekrafAccountNumber',
        'ekrafAccountHolder',
    ] as const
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

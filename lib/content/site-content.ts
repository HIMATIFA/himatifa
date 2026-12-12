/**
 * Konten situs yang dikelola Kadep Medkominfo dari dashboard: pengumuman beranda,
 * FAQ beranda, showcase karya, dan brand kit. Disimpan di site_settings (JSON),
 * divalidasi trigger database DAN skema di bawah. Bila belum diisi atau tidak
 * valid, dipakai isi bawaan (data lama di app/data.ts) sehingga tampilan publik
 * tidak berubah sampai Medkom menyimpan sesuatu.
 */
import { z } from '@/lib/zod'
import { sanitizeText } from '@/lib/security/sanitize'
import { faqData, showcaseProjects } from '@/app/data'

export const SITE_CONTENT_KEYS = ['announcement', 'home_faq', 'showcase', 'brand_kit'] as const
export type SiteContentKey = (typeof SITE_CONTENT_KEYS)[number]

// ---------------------------------------------------------------------------
// Validator dasar (selaras dengan private.site_content_valid di database)
// ---------------------------------------------------------------------------
const HTTPS = /^https:\/\/[^\s"<>]+$/
const RELATIVE = /^\/(?![/\\])[^\s"<>]*$/

const text = (max: number, label: string, min = 0) =>
    z.preprocess(
        sanitizeText,
        z
            .string()
            .min(min, min > 0 ? `${label} wajib diisi.` : undefined)
            .max(max, `${label} maksimal ${max} karakter.`)
    )

/** '' | https://… | /path (opsional) | # (opsional). */
const url = (label: string, { relative = false, hash = false } = {}) =>
    z.preprocess(
        sanitizeText,
        z
            .string()
            .max(500, `${label} maksimal 500 karakter.`)
            .refine(
                (v) => v === '' || HTTPS.test(v) || (relative && RELATIVE.test(v)) || (hash && v === '#'),
                `${label} harus diawali https://${relative ? ' atau /' : ''}.`
            )
    )

// ---------------------------------------------------------------------------
// F. Pengumuman beranda
// ---------------------------------------------------------------------------
export const ANNOUNCEMENT_TONES = ['info', 'success', 'warning'] as const

export const announcementSchema = z.object({
    active: z.boolean(),
    message: text(280, 'Isi pengumuman'),
    linkUrl: url('Tautan', { relative: true }),
    linkLabel: text(40, 'Teks tombol'),
    tone: z.enum(ANNOUNCEMENT_TONES),
    expiresAt: z.preprocess(sanitizeText, z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal berakhir tidak valid.')])),
}).refine((v) => !v.active || v.message.length >= 5, { message: 'Isi pengumuman minimal 5 karakter saat diaktifkan.', path: ['message'] })

export type Announcement = z.infer<typeof announcementSchema>

export const DEFAULT_ANNOUNCEMENT: Announcement = {
    active: false,
    message: '',
    linkUrl: '',
    linkLabel: '',
    tone: 'info',
    expiresAt: '',
}

/** Pengumuman tampil bila aktif, berisi, dan belum melewati tanggal berakhir (WIB). */
export function isAnnouncementVisible(a: Announcement, now = new Date()): boolean {
    if (!a.active || a.message.trim().length < 5) return false
    if (!a.expiresAt) return true
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(now)
    return today <= a.expiresAt
}

// ---------------------------------------------------------------------------
// I. FAQ beranda & showcase
// ---------------------------------------------------------------------------
export const FAQ_MAX_ITEMS = 20
export const faqItemSchema = z.object({
    question: text(200, 'Pertanyaan', 3),
    answer: text(1500, 'Jawaban', 3),
    linkToAspirasi: z.boolean(),
})
export type FaqItem = z.infer<typeof faqItemSchema>
export const homeFaqSchema = z.object({ items: z.array(faqItemSchema).max(FAQ_MAX_ITEMS, `Maksimal ${FAQ_MAX_ITEMS} pertanyaan.`) })

export const DEFAULT_FAQ: FaqItem[] = faqData.map((f) => ({ question: f.question, answer: f.answer, linkToAspirasi: f.hasLink }))

export const SHOWCASE_MAX_ITEMS = 30
export const showcaseItemSchema = z.object({
    title: text(120, 'Judul karya', 2),
    developer: text(120, 'Pengembang', 2),
    desc: text(600, 'Deskripsi', 5),
    tags: z.array(text(30, 'Tag', 1)).max(8, 'Maksimal 8 tag.'),
    link: url('Tautan demo', { relative: true, hash: true }),
    repo: url('Tautan repositori', { hash: true }),
    image: url('Gambar', { relative: true }),
})
export type ShowcaseItem = z.infer<typeof showcaseItemSchema>
export const showcaseSchema = z.object({ items: z.array(showcaseItemSchema).max(SHOWCASE_MAX_ITEMS, `Maksimal ${SHOWCASE_MAX_ITEMS} karya.`) })

export const DEFAULT_SHOWCASE: ShowcaseItem[] = showcaseProjects.map(({ title, developer, desc, tags, link, repo, image }) => ({
    title,
    developer,
    desc,
    tags,
    link,
    repo,
    image,
}))

// ---------------------------------------------------------------------------
// J. Brand kit
// ---------------------------------------------------------------------------
export const brandKitSchema = z.object({
    published: z.boolean(),
    colors: z
        .array(
            z.object({
                name: text(40, 'Nama warna', 1),
                hex: z.preprocess((v) => sanitizeText(v).toUpperCase(), z.string().regex(/^#[0-9A-F]{6}$/, 'Kode warna harus format #RRGGBB.')),
                usage: text(120, 'Kegunaan warna'),
            })
        )
        .max(16, 'Maksimal 16 warna.'),
    fonts: z
        .array(z.object({ name: text(60, 'Nama font', 1), usage: text(120, 'Kegunaan font'), url: url('Tautan font') }))
        .max(8, 'Maksimal 8 font.'),
    assets: z
        .array(z.object({ label: text(80, 'Nama aset', 1), url: url('Tautan aset', { relative: true }), note: text(160, 'Keterangan aset') }))
        .max(24, 'Maksimal 24 aset.'),
    guidelines: text(4000, 'Panduan'),
})
export type BrandKit = z.infer<typeof brandKitSchema>

export const DEFAULT_BRAND_KIT: BrandKit = {
    published: false,
    colors: [
        { name: 'Biru HIMATIFA', hex: '#2563EB', usage: 'Warna utama: tombol, tautan, aksen judul' },
        { name: 'Biru Gelap', hex: '#1E40AF', usage: 'Hover & latar penekanan' },
        { name: 'Slate 900', hex: '#0F172A', usage: 'Teks judul & latar gelap' },
        { name: 'Slate 600', hex: '#475569', usage: 'Teks isi' },
        { name: 'Latar Terang', hex: '#F4F8FC', usage: 'Latar halaman' },
        { name: 'Putih', hex: '#FFFFFF', usage: 'Kartu & teks di atas biru' },
    ],
    fonts: [
        { name: 'Plus Jakarta Sans', usage: 'Semua teks (judul ExtraBold, isi Regular/Medium)', url: 'https://fonts.google.com/specimen/Plus+Jakarta+Sans' },
        { name: 'Geist Mono', usage: 'Kode, nomor tiket, angka teknis', url: 'https://fonts.google.com/specimen/Geist+Mono' },
    ],
    assets: [
        { label: 'Logo HIMATIFA (PNG)', url: '/logo.png', note: 'Logo utama berlatar transparan' },
        { label: 'Logo dengan latar', url: '/himatifabg.png', note: 'Untuk avatar media sosial / latar gelap' },
    ],
    guidelines: '',
}

// ---------------------------------------------------------------------------
// Penggabungan nilai tersimpan dengan bawaan
// ---------------------------------------------------------------------------
export interface SiteContent {
    announcement: Announcement
    faq: FaqItem[]
    showcase: ShowcaseItem[]
    brandKit: BrandKit
}

export const DEFAULT_SITE_CONTENT: SiteContent = {
    announcement: DEFAULT_ANNOUNCEMENT,
    faq: DEFAULT_FAQ,
    showcase: DEFAULT_SHOWCASE,
    brandKit: DEFAULT_BRAND_KIT,
}

export function mergeSiteContent(byKey: Map<string, unknown>): SiteContent {
    const announcement = announcementSchema.safeParse(byKey.get('announcement'))
    const faq = homeFaqSchema.safeParse(byKey.get('home_faq'))
    const showcase = showcaseSchema.safeParse(byKey.get('showcase'))
    const brandKit = brandKitSchema.safeParse(byKey.get('brand_kit'))
    return {
        announcement: announcement.success ? announcement.data : DEFAULT_ANNOUNCEMENT,
        faq: faq.success && faq.data.items.length > 0 ? faq.data.items : DEFAULT_FAQ,
        showcase: showcase.success && showcase.data.items.length > 0 ? showcase.data.items : DEFAULT_SHOWCASE,
        brandKit: brandKit.success ? brandKit.data : DEFAULT_BRAND_KIT,
    }
}

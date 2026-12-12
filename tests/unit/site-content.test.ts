import { describe, expect, it } from 'vitest'
import {
    DEFAULT_FAQ,
    DEFAULT_SHOWCASE,
    DEFAULT_ANNOUNCEMENT,
    announcementSchema,
    brandKitSchema,
    isAnnouncementVisible,
    mergeSiteContent,
    showcaseSchema,
} from '@/lib/content/site-content'
import { faqData, showcaseProjects } from '@/app/data'

describe('mergeSiteContent', () => {
    it('tanpa data tersimpan → isi bawaan identik dengan data lama (tampilan tidak berubah)', () => {
        const merged = mergeSiteContent(new Map())
        expect(merged.faq.map((f) => f.question)).toEqual(faqData.map((f) => f.question))
        expect(merged.faq.map((f) => f.linkToAspirasi)).toEqual(faqData.map((f) => f.hasLink))
        expect(merged.showcase.map((s) => s.title)).toEqual(showcaseProjects.map((p) => p.title))
        expect(merged.announcement.active).toBe(false)
        expect(merged.brandKit.published).toBe(false)
    })

    it('data tidak valid atau daftar kosong → kembali ke bawaan', () => {
        const merged = mergeSiteContent(new Map<string, unknown>([
            ['home_faq', { items: [] }],
            ['showcase', { items: [{ title: 'x' }] }],
            ['announcement', { active: true, message: 'Halo semua!', linkUrl: 'javascript:alert(1)', linkLabel: '', tone: 'info', expiresAt: '' }],
        ]))
        expect(merged.faq).toEqual(DEFAULT_FAQ)
        expect(merged.showcase).toEqual(DEFAULT_SHOWCASE)
        expect(merged.announcement).toEqual(DEFAULT_ANNOUNCEMENT)
    })

    it('data valid dipakai', () => {
        const merged = mergeSiteContent(new Map<string, unknown>([
            ['home_faq', { items: [{ question: 'Kapan oprec?', answer: 'Januari.', linkToAspirasi: false }] }],
        ]))
        expect(merged.faq).toHaveLength(1)
    })
})

describe('skema konten', () => {
    it('pengumuman: tautan internal/https diterima, protokol lain ditolak', () => {
        const base = { active: true, message: 'Oprec dibuka!', linkLabel: 'Daftar', tone: 'info', expiresAt: '' }
        expect(announcementSchema.safeParse({ ...base, linkUrl: '/events' }).success).toBe(true)
        expect(announcementSchema.safeParse({ ...base, linkUrl: 'https://forms.gle/x' }).success).toBe(true)
        for (const linkUrl of ['javascript:alert(1)', '//evil.example', '/\\evil.example', 'http://x.example', 'data:text/html,x']) {
            expect(announcementSchema.safeParse({ ...base, linkUrl }).success, linkUrl).toBe(false)
        }
        expect(announcementSchema.safeParse({ ...base, message: 'Hai', linkUrl: '' }).success).toBe(false)
        expect(announcementSchema.safeParse({ ...base, active: false, message: '', linkUrl: '' }).success).toBe(true)
    })

    it('pengumuman tampil sampai tanggal berakhir (WIB) saja', () => {
        const a = { ...DEFAULT_ANNOUNCEMENT, active: true, message: 'Libur layanan' }
        expect(isAnnouncementVisible(a)).toBe(true)
        expect(isAnnouncementVisible({ ...a, expiresAt: '2026-12-11' }, new Date('2026-12-12T03:00:00Z'))).toBe(false)
        expect(isAnnouncementVisible({ ...a, expiresAt: '2026-12-12' }, new Date('2026-12-12T16:00:00Z'))).toBe(true)
        expect(isAnnouncementVisible({ ...a, expiresAt: '2026-12-12' }, new Date('2026-12-12T17:30:00Z'))).toBe(false)
        expect(isAnnouncementVisible({ ...a, active: false })).toBe(false)
    })

    it('showcase & brand kit menolak URL berbahaya dan warna tidak valid', () => {
        const item = { ...DEFAULT_SHOWCASE[0] }
        expect(showcaseSchema.safeParse({ items: [item] }).success).toBe(true)
        expect(showcaseSchema.safeParse({ items: [{ ...item, repo: 'javascript:alert(1)' }] }).success).toBe(false)
        expect(showcaseSchema.safeParse({ items: [{ ...item, image: 'http://x.example/a.png' }] }).success).toBe(false)
        const kit = { published: true, colors: [{ name: 'Biru', hex: '#2563eb', usage: '' }], fonts: [], assets: [], guidelines: '' }
        const parsed = brandKitSchema.safeParse(kit)
        expect(parsed.success && parsed.data.colors[0].hex).toBe('#2563EB')
        expect(brandKitSchema.safeParse({ ...kit, colors: [{ name: 'X', hex: 'red', usage: '' }] }).success).toBe(false)
    })
})

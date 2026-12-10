import { describe, expect, it } from 'vitest'
import {
    categorizePath,
    classifyReferrer,
    detectDevice,
    INTERNAL_REFERRER,
    normalizeTrackedPath,
    pageViewPayloadSchema,
} from '@/lib/analytics/page-view'
import { DEFAULT_SITE_PROFILE, mergeSiteProfile, phoneDigits, siteProfileSchema } from '@/lib/content/site-profile'
import { slugifyCategory, withCurrentOption } from '@/lib/content/categories'
import { eventRegistrationSchema } from '@/lib/security/validation'

describe('normalizeTrackedPath', () => {
    it('tidak mencatat area staf, login & API', () => {
        for (const path of ['/admin', '/admin/berita', '/adminekraf', '/bendum/kas', '/sekum/lpj', '/login', '/login/mfa', '/api/track']) {
            expect(normalizeTrackedPath(path)).toBeNull()
        }
    })

    it('menyamarkan segmen yang memuat kode pribadi', () => {
        expect(normalizeTrackedPath('/ekrafstore/orders/ORD-ABC123')).toBe('/ekrafstore/orders/:kode')
        expect(normalizeTrackedPath('/presensi/PRES-XYZ12')).toBe('/presensi/:kode')
    })

    it('membuang query/fragment & garis miring berlebih', () => {
        expect(normalizeTrackedPath('/news/judul-berita?utm_source=ig#t=abc')).toBe('/news/judul-berita')
        expect(normalizeTrackedPath('/events/')).toBe('/events')
        expect(normalizeTrackedPath('/')).toBe('/')
    })

    it('menolak path yang aneh', () => {
        expect(normalizeTrackedPath('https://evil.test/')).toBeNull()
        expect(normalizeTrackedPath('/<script>')).toBeNull()
    })
})

describe('classifyReferrer', () => {
    it('mengelompokkan sumber umum & hanya menyimpan host', () => {
        expect(classifyReferrer('https://www.google.co.id/search?q=himatifa', 'himatifa.or.id')).toBe('Google Search')
        expect(classifyReferrer('https://l.instagram.com/?u=x', 'himatifa.or.id')).toBe('Instagram')
        expect(classifyReferrer('https://blog.contoh.id/post/123?token=rahasia', 'himatifa.or.id')).toBe('blog.contoh.id')
        expect(classifyReferrer('https://himatifa.or.id/news', 'himatifa.or.id')).toBe(INTERNAL_REFERRER)
        expect(classifyReferrer('', 'himatifa.or.id')).toBeNull()
        expect(classifyReferrer('bukan url', 'himatifa.or.id')).toBeNull()
    })
})

describe('detectDevice & categorizePath', () => {
    it('mendeteksi perangkat dari user agent', () => {
        expect(detectDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile', 390)).toBe('Mobile')
        expect(detectDevice('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)', 1024)).toBe('Tablet / iPad')
        expect(detectDevice('Mozilla/5.0 (Linux; Android 14; SM-X200)', 1200)).toBe('Tablet / iPad')
        expect(detectDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 1440)).toBe('Desktop / PC')
    })

    it('mengategorikan halaman', () => {
        expect(categorizePath('/')).toBe('Beranda')
        expect(categorizePath('/news/abc')).toBe('Berita')
        expect(categorizePath('/ekrafstore/orders/:kode')).toBe('Ekraf Store')
    })
})

describe('pageViewPayloadSchema', () => {
    const id = '11111111-1111-4111-8111-111111111111'
    it('menerima payload view & duration yang valid', () => {
        expect(pageViewPayloadSchema.safeParse({ type: 'view', path: '/', device: 'Mobile', visitorId: id, sessionId: id }).success).toBe(true)
        expect(pageViewPayloadSchema.safeParse({ type: 'duration', viewId: id, visitorId: id, seconds: 30 }).success).toBe(true)
    })
    it('menolak perangkat/ID yang tidak dikenal', () => {
        expect(pageViewPayloadSchema.safeParse({ type: 'view', path: '/', device: 'Kulkas', visitorId: id, sessionId: id }).success).toBe(false)
        expect(pageViewPayloadSchema.safeParse({ type: 'duration', viewId: 'x', visitorId: id, seconds: 30 }).success).toBe(false)
    })
})

describe('profil situs', () => {
    it('bawaan lolos validasi', () => {
        expect(siteProfileSchema.safeParse(DEFAULT_SITE_PROFILE).success).toBe(true)
    })

    it('menolak tautan sosial non-https', () => {
        for (const bad of ['javascript:alert(1)', 'http://instagram.com/x', 'data:text/html,hi']) {
            const res = siteProfileSchema.safeParse({ ...DEFAULT_SITE_PROFILE, social: { ...DEFAULT_SITE_PROFILE.social, instagram: bad } })
            expect(res.success).toBe(false)
        }
    })

    it('menggabungkan nilai tersimpan per-field & membuang nilai berbahaya', () => {
        const merged = mergeSiteProfile({
            email: 'HUMAS@HIMATIFA.OR.ID',
            phone: 'bukan nomor',
            social: { instagram: 'javascript:alert(1)', linkedin: 'https://linkedin.com/company/himatifa' },
        })
        expect(merged.email).toBe('humas@himatifa.or.id')
        expect(merged.phone).toBe(DEFAULT_SITE_PROFILE.phone)
        expect(merged.social.instagram).toBe(DEFAULT_SITE_PROFILE.social.instagram)
        expect(merged.social.linkedin).toBe('https://linkedin.com/company/himatifa')
        expect(mergeSiteProfile(null)).toEqual(DEFAULT_SITE_PROFILE)
    })

    it('phoneDigits untuk wa.me / tel:', () => {
        expect(phoneDigits('+62 896-0126-1250')).toBe('6289601261250')
        expect(phoneDigits('0896 0126 1250')).toBe('6289601261250')
    })
})

describe('kategori', () => {
    it('slugifyCategory', () => {
        expect(slugifyCategory('Seminar / Workshop')).toBe('seminar-workshop')
        expect(slugifyCategory('Opini & Artikel')).toBe('opini-artikel')
        expect(slugifyCategory('  Prestasi Mahasiswa  ')).toBe('prestasi-mahasiswa')
    })
    it('withCurrentOption mempertahankan nilai lama', () => {
        expect(withCurrentOption(['A', 'B'], 'C')).toEqual(['A', 'B', 'C'])
        expect(withCurrentOption(['A', 'B'], 'A')).toEqual(['A', 'B'])
    })
})

describe('eventRegistrationSchema', () => {
    const base = {
        agendaId: '11111111-1111-4111-8111-111111111111',
        fullName: 'Rina Putri',
        nim: '2201 abc',
        whatsapp: '0812-3456-7890',
        consent: 'on',
        website: '',
    }
    it('menormalisasi input yang valid', () => {
        const res = eventRegistrationSchema.safeParse(base)
        expect(res.success).toBe(true)
        expect(res.data).toMatchObject({ nim: '2201ABC', whatsapp: '081234567890', consent: true })
    })
    it('wajib persetujuan data & honeypot kosong', () => {
        expect(eventRegistrationSchema.safeParse({ ...base, consent: null }).success).toBe(false)
        expect(eventRegistrationSchema.safeParse({ ...base, website: 'http://spam' }).success).toBe(false)
    })
})

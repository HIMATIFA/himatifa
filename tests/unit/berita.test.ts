import { describe, expect, it } from 'vitest'
import {
    SITE_URL,
    absoluteUrl,
    beritaDetailPath,
    isKompasianaUrl,
    isValidBeritaSlug,
    safeExternalUrl,
    safeImageSrc,
} from '@/lib/content/berita-shared'

describe('isValidBeritaSlug', () => {
    it('menerima slug hasil generateSlug dashboard', () => {
        expect(isValidBeritaSlug('liputan-makrab-2026')).toBe(true)
        expect(isValidBeritaSlug('-diawali-tanda-hubung')).toBe(true)
    })

    it('menolak slug kosong, tanpa huruf/angka, atau berkarakter lain', () => {
        for (const slug of ['', '---', 'Huruf-Besar', 'a/b', '../etc', 'dua kata', '%2e%2e', 'x'.repeat(201)]) {
            expect(isValidBeritaSlug(slug)).toBe(false)
        }
        expect(isValidBeritaSlug(null)).toBe(false)
        expect(isValidBeritaSlug(undefined)).toBe(false)
    })
})

describe('beritaDetailPath', () => {
    it('membangun path detail hanya untuk slug valid', () => {
        expect(beritaDetailPath({ slug: 'rilis-pers' })).toBe('/news/rilis-pers')
        expect(beritaDetailPath({ slug: null })).toBeNull()
        expect(beritaDetailPath({ slug: 'Tidak Valid' })).toBeNull()
    })
})

describe('safeExternalUrl', () => {
    it('menerima URL http(s) absolut', () => {
        expect(safeExternalUrl('https://www.kompasiana.com/himatifa/abc')).toBe('https://www.kompasiana.com/himatifa/abc')
        expect(safeExternalUrl(' http://contoh.ac.id/x ')).toBe('http://contoh.ac.id/x')
    })

    it('menolak skema berbahaya, URL relatif, dan teks bebas', () => {
        for (const value of [
            'javascript:alert(1)',
            ' JaVaScRiPt:alert(1)',
            'data:text/html,<script>alert(1)</script>',
            'vbscript:msgbox(1)',
            '//evil.example/x',
            '/news/relatif',
            'bukan url',
            '',
            null,
            undefined,
        ]) {
            expect(safeExternalUrl(value)).toBeNull()
        }
    })
})

describe('isKompasianaUrl', () => {
    it('mencocokkan domain Kompasiana beserta subdomainnya saja', () => {
        expect(isKompasianaUrl('https://www.kompasiana.com/himatifa/abc')).toBe(true)
        expect(isKompasianaUrl('https://kompasiana.com/abc')).toBe(true)
        expect(isKompasianaUrl('https://kompasiana.com.evil.example/abc')).toBe(false)
        expect(isKompasianaUrl('https://evilkompasiana.com/abc')).toBe(false)
        expect(isKompasianaUrl(null)).toBe(false)
    })
})

describe('safeImageSrc & absoluteUrl', () => {
    it('menerima path lokal dan URL http(s), menolak protocol-relative & skema lain', () => {
        expect(safeImageSrc('/bpi/andi.webp')).toBe('/bpi/andi.webp')
        expect(safeImageSrc('https://abc.supabase.co/storage/v1/object/public/x.png')).toBe(
            'https://abc.supabase.co/storage/v1/object/public/x.png',
        )
        expect(safeImageSrc('//evil.example/x.png')).toBeNull()
        expect(safeImageSrc('javascript:alert(1)')).toBeNull()
        expect(safeImageSrc(null)).toBeNull()
    })

    it('mengubah path lokal menjadi URL absolut situs', () => {
        expect(absoluteUrl('/himatifabg.png')).toBe(`${SITE_URL}/himatifabg.png`)
        expect(absoluteUrl('https://cdn.example/x.png')).toBe('https://cdn.example/x.png')
    })
})

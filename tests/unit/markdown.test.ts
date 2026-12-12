import { describe, expect, it } from 'vitest'
import { markdownToPlainText, parseInline, parseMarkdown, safeHref, safeImageSrc } from '@/lib/content/markdown'

describe('parseMarkdown — struktur', () => {
    it('subjudul, paragraf, daftar, kutipan, pemisah, gambar', () => {
        const blocks = parseMarkdown([
            '# Judul besar jadi h2',
            '',
            '### Rincian',
            'Baris pertama',
            'baris kedua tetap satu paragraf',
            '',
            '- satu',
            '- dua',
            '1. langkah',
            '2. lanjut',
            '> kata narasumber',
            '---',
            '![Peserta seminar](https://cdn.example.com/a.webp)',
        ].join('\n'))
        expect(blocks.map((b) => b.type)).toEqual(['heading', 'heading', 'paragraph', 'list', 'list', 'quote', 'hr', 'image'])
        expect(blocks[0]).toMatchObject({ level: 2 })
        expect(blocks[1]).toMatchObject({ level: 3 })
        expect(blocks[2]).toMatchObject({ children: [{ type: 'text', value: 'Baris pertama' }, { type: 'br' }, { type: 'text', value: 'baris kedua tetap satu paragraf' }] })
        expect(blocks[3]).toMatchObject({ ordered: false, items: [[{ value: 'satu' }], [{ value: 'dua' }]] })
        expect(blocks[4]).toMatchObject({ ordered: true })
        expect(blocks[7]).toEqual({ type: 'image', src: 'https://cdn.example.com/a.webp', alt: 'Peserta seminar' })
    })

    it('format sebaris: tebal, miring, kode, tautan', () => {
        expect(parseInline('**tebal** dan *miring* serta `kode` [web](https://himatifa.or.id/news)')).toEqual([
            { type: 'strong', children: [{ type: 'text', value: 'tebal' }] },
            { type: 'text', value: ' dan ' },
            { type: 'em', children: [{ type: 'text', value: 'miring' }] },
            { type: 'text', value: ' serta ' },
            { type: 'code', value: 'kode' },
            { type: 'text', value: ' ' },
            { type: 'link', href: 'https://himatifa.or.id/news', children: [{ type: 'text', value: 'web' }] },
        ])
    })

    it('kosong / null menghasilkan daftar kosong', () => {
        expect(parseMarkdown('')).toEqual([])
        expect(parseMarkdown(null)).toEqual([])
        expect(parseMarkdown('\n\n  \n')).toEqual([])
    })
})

describe('parseMarkdown — keamanan', () => {
    it('HTML mentah tetap teks biasa', () => {
        const blocks = parseMarkdown('<script>alert(1)</script> <img src=x onerror=alert(1)>')
        expect(blocks).toEqual([{ type: 'paragraph', children: [{ type: 'text', value: '<script>alert(1)</script> <img src=x onerror=alert(1)>' }] }])
    })

    it('tautan berprotokol berbahaya diturunkan menjadi teks', () => {
        const hasLink = (nodes: ReturnType<typeof parseInline>): boolean =>
            nodes.some((n) => n.type === 'link' || ('children' in n && hasLink(n.children)))
        for (const href of ['javascript:alert(1)', 'JaVaScRiPt:alert%281%29', 'data:text/html,x', 'vbscript:x', '//evil.example', '/\\evil.example']) {
            const nodes = parseInline(`[klik](${href})`)
            expect(hasLink(nodes), href).toBe(false)
        }
        expect(parseInline('[klik](javascript:void0)')).toEqual([{ type: 'text', value: 'klik' }])
    })

    it('gambar hanya https atau path internal', () => {
        expect(parseMarkdown('![x](http://insecure.example/a.jpg)')).toEqual([])
        expect(parseMarkdown('![x](javascript:alert(1))')).toEqual([{ type: 'paragraph', children: expect.any(Array) }])
        expect(parseMarkdown('![Logo](/img/logo-full.webp)')).toEqual([{ type: 'image', src: '/img/logo-full.webp', alt: 'Logo' }])
    })

    it('tidak ada tautan di dalam tautan', () => {
        const nested = (nodes: ReturnType<typeof parseInline>, inLink = false): boolean =>
            nodes.some((n) => (n.type === 'link' && inLink) || ('children' in n && nested(n.children, inLink || n.type === 'link')))
        expect(nested(parseInline('[a [b](https://x.example)](https://y.example)'))).toBe(false)
        expect(nested(parseInline('[**[b](https://x.example)**](https://y.example)'))).toBe(false)
    })

    it('safeHref / safeImageSrc', () => {
        expect(safeHref('https://example.com/a b')).toBe('https://example.com/a%20b')
        expect(safeHref('mailto:humas@himatifa.or.id')).toBe('mailto:humas@himatifa.or.id')
        expect(safeHref('/events')).toBe('/events')
        expect(safeHref('#bagian-2')).toBe('#bagian-2')
        expect(safeHref('ftp://x')).toBeNull()
        expect(safeImageSrc('https://x.example/a.png')).toBe('https://x.example/a.png')
        expect(safeImageSrc('data:image/png;base64,AAAA')).toBeNull()
    })

    it('masukan panjang dengan pembatas tak berpasangan tetap cepat (tanpa ReDoS)', () => {
        const evil = '*'.repeat(50_000) + '['.repeat(20_000) + '_'.repeat(20_000)
        const started = Date.now()
        parseMarkdown(evil)
        expect(Date.now() - started).toBeLessThan(1500)
    })
})

describe('markdownToPlainText', () => {
    it('meratakan isi menjadi teks untuk deskripsi', () => {
        expect(markdownToPlainText('## Hasil\n**Seminar** diikuti [120 peserta](https://x.example).\n\n- sesi 1\n- sesi 2')).toBe(
            'Hasil Seminar diikuti 120 peserta. sesi 1 sesi 2'
        )
    })
})

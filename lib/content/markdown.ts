/**
 * Markdown sederhana untuk isi artikel berita (ditulis Medkominfo di dashboard).
 *
 * Sengaja hanya subset kecil yang dibutuhkan penulis berita: subjudul, paragraf,
 * tebal/miring, tautan, gambar, daftar, kutipan, garis pemisah, dan kode sebaris.
 * Hasil parsing berupa struktur data yang dirender menjadi elemen React (lihat
 * components/content/ArticleBody.tsx) — tidak pernah menjadi HTML mentah, sehingga
 * tag HTML di dalam naskah tampil sebagai teks biasa (aman dari XSS). Tautan dan
 * gambar hanya diterima bila protokolnya aman.
 */

export type Inline =
    | { type: 'text'; value: string }
    | { type: 'strong'; children: Inline[] }
    | { type: 'em'; children: Inline[] }
    | { type: 'code'; value: string }
    | { type: 'link'; href: string; children: Inline[] }
    | { type: 'br' }

export type Block =
    | { type: 'heading'; level: 2 | 3; children: Inline[] }
    | { type: 'paragraph'; children: Inline[] }
    | { type: 'list'; ordered: boolean; items: Inline[][] }
    | { type: 'quote'; children: Inline[] }
    | { type: 'image'; src: string; alt: string }
    | { type: 'hr' }

/** Batas panjang naskah (selaras dengan constraint database). */
export const ARTICLE_MAX_LENGTH = 100_000

/** Tautan: http(s), mailto, atau path internal / anchor. Selain itu ditolak. */
export function safeHref(raw: string): string | null {
    const url = raw.trim()
    if (url.startsWith('#')) return url
    if (url.startsWith('/') && !url.startsWith('//') && !url.includes('\\')) return url
    if (/^mailto:[^\s<>"]+$/i.test(url)) return url
    try {
        const parsed = new URL(url)
        return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null
    } catch {
        return null
    }
}

/** Gambar: hanya https atau path internal. */
export function safeImageSrc(raw: string): string | null {
    const url = raw.trim()
    if (url.startsWith('/') && !url.startsWith('//') && !url.includes('\\')) return url
    try {
        const parsed = new URL(url)
        return parsed.protocol === 'https:' ? parsed.href : null
    } catch {
        return null
    }
}

const HEADING = /^(#{1,3})[ \t]+(.+)$/
const HR = /^[ \t]*([-*_])([ \t]*\1){2,}[ \t]*$/
const QUOTE = /^>[ \t]?(.*)$/
const BULLET = /^[ \t]*[-*+][ \t]+(.+)$/
const ORDERED = /^[ \t]*\d{1,3}[.)][ \t]+(.+)$/
const IMAGE = /^!\[([^\]\n]{0,300})\]\(([^()\s]{1,2000})\)[ \t]*$/

export function parseMarkdown(source: string | null | undefined): Block[] {
    if (!source) return []
    const lines = source.slice(0, ARTICLE_MAX_LENGTH).replace(/\r\n?/g, '\n').split('\n')
    const blocks: Block[] = []
    let paragraph: string[] = []

    const flush = () => {
        if (paragraph.length) {
            blocks.push({ type: 'paragraph', children: parseInlineLines(paragraph) })
            paragraph = []
        }
    }

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        const trimmed = line.trim()

        if (trimmed === '') {
            flush()
            continue
        }

        const heading = HEADING.exec(trimmed)
        if (heading) {
            flush()
            blocks.push({ type: 'heading', level: heading[1].length === 3 ? 3 : 2, children: parseInline(trimClosingHashes(heading[2])) })
            continue
        }

        if (HR.test(trimmed)) {
            flush()
            blocks.push({ type: 'hr' })
            continue
        }

        const image = IMAGE.exec(trimmed)
        if (image) {
            flush()
            const src = safeImageSrc(image[2])
            if (src) blocks.push({ type: 'image', src, alt: image[1].trim() })
            continue
        }

        if (QUOTE.test(trimmed)) {
            flush()
            const quoted: string[] = []
            while (i < lines.length && QUOTE.test(lines[i].trim())) {
                quoted.push((QUOTE.exec(lines[i].trim()) as RegExpExecArray)[1])
                i++
            }
            i--
            blocks.push({ type: 'quote', children: parseInlineLines(quoted.filter((q) => q.trim() !== '')) })
            continue
        }

        const ordered = ORDERED.test(line)
        if (ordered || BULLET.test(line)) {
            flush()
            const pattern = ordered ? ORDERED : BULLET
            const items: Inline[][] = []
            while (i < lines.length && pattern.test(lines[i])) {
                items.push(parseInline((pattern.exec(lines[i]) as RegExpExecArray)[1].trim()))
                i++
            }
            i--
            blocks.push({ type: 'list', ordered, items })
            continue
        }

        paragraph.push(trimmed)
    }
    flush()
    return blocks
}

/** `## Judul ##` → `Judul` (tanpa regex agar tetap linear). */
function trimClosingHashes(text: string): string {
    let end = text.length
    while (end > 0 && (text[end - 1] === '#' || text[end - 1] === ' ' || text[end - 1] === '\t')) end--
    return text.slice(0, end) || text.trim()
}

/** Baris-baris satu paragraf: pindah baris tunggal dipertahankan sebagai <br>. */
function parseInlineLines(lines: string[]): Inline[] {
    const out: Inline[] = []
    lines.forEach((line, index) => {
        if (index > 0) out.push({ type: 'br' })
        out.push(...parseInline(line))
    })
    return out
}

// Token sebaris. Kelas karakter negasi tidak tumpang tindih dengan pembatasnya
// dan setiap isi token dibatasi panjangnya, sehingga biaya per posisi konstan dan
// total pencocokan linear walau ada ribuan pembatas tanpa pasangan (anti-ReDoS).
const INLINE =
    /`([^`\n]{1,500})`|\*\*([^*\n]{1,500})\*\*|__([^_\n]{1,500})__|\*([^*\s][^*\n]{0,499})\*|_([^_\s][^_\n]{0,499})_|\[([^\]\n]{1,300})\]\(([^()\s]{1,2000})\)/g

export function parseInline(text: string, allowLinks = true): Inline[] {
    const out: Inline[] = []
    let last = 0
    const matches = [...text.matchAll(INLINE)]
    for (const m of matches) {
        const index = m.index ?? 0
        if (index > last) out.push({ type: 'text', value: text.slice(last, index) })
        const [whole, code, strong1, strong2, em1, em2, linkText, linkHref] = m
        if (code !== undefined) {
            out.push({ type: 'code', value: code })
        } else if (strong1 !== undefined || strong2 !== undefined) {
            out.push({ type: 'strong', children: parseInline(strong1 ?? strong2, allowLinks) })
        } else if (em1 !== undefined || em2 !== undefined) {
            out.push({ type: 'em', children: parseInline(em1 ?? em2, allowLinks) })
        } else if (linkText !== undefined) {
            const href = allowLinks ? safeHref(linkHref) : null
            const children = parseInline(linkText, false)
            if (href) out.push({ type: 'link', href, children })
            else out.push(...children)
        } else {
            out.push({ type: 'text', value: whole })
        }
        last = index + whole.length
    }
    if (last < text.length) out.push({ type: 'text', value: text.slice(last) })
    return out
}

/** Teks polos (untuk deskripsi otomatis / jumlah kata). */
export function markdownToPlainText(source: string | null | undefined): string {
    const walk = (nodes: Inline[]): string =>
        nodes
            .map((n) => {
                if (n.type === 'text' || n.type === 'code') return n.value
                if (n.type === 'br') return ' '
                return walk(n.children)
            })
            .join('')
    return parseMarkdown(source)
        .map((b) => {
            if (b.type === 'heading' || b.type === 'paragraph' || b.type === 'quote') return walk(b.children)
            if (b.type === 'list') return b.items.map(walk).join(' ')
            if (b.type === 'image') return b.alt
            return ''
        })
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
}

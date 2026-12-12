import { Fragment, type ReactNode } from 'react'
import { parseMarkdown, type Block, type Inline } from '@/lib/content/markdown'

/**
 * Isi artikel berita: Markdown → elemen React (tanpa HTML mentah). Dipakai di
 * halaman publik /news/[slug] (server) dan pratinjau editor dashboard (klien).
 */

const INTERNAL_HOSTS = new Set(['himatifa.or.id', 'www.himatifa.or.id'])

function isExternal(href: string): boolean {
    if (!/^https?:/i.test(href)) return false
    try {
        return !INTERNAL_HOSTS.has(new URL(href).hostname)
    } catch {
        return true
    }
}

const SITE_ORIGIN = 'https://himatifa.or.id'

/** URL gambar yang boleh dirender: https absolut, atau path internal (diselesaikan ke origin situs). */
function imageSrc(raw: string): string | null {
    let url: URL
    try {
        url = new URL(raw, SITE_ORIGIN)
    } catch {
        return null
    }
    if (url.protocol !== 'https:') return null
    return url.origin === SITE_ORIGIN && raw.startsWith('/') ? `${url.pathname}${url.search}` : url.href
}

function renderInline(nodes: Inline[], keyPrefix = 'i'): ReactNode[] {
    return nodes.map((node, index) => {
        const key = `${keyPrefix}-${index}`
        switch (node.type) {
            case 'text':
                return <Fragment key={key}>{node.value}</Fragment>
            case 'br':
                return <br key={key} />
            case 'code':
                return (
                    <code key={key} className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[0.9em] text-slate-800">
                        {node.value}
                    </code>
                )
            case 'strong':
                return (
                    <strong key={key} className="font-bold text-slate-900">
                        {renderInline(node.children, key)}
                    </strong>
                )
            case 'em':
                return <em key={key}>{renderInline(node.children, key)}</em>
            case 'link': {
                const external = isExternal(node.href)
                return (
                    <a
                        key={key}
                        href={node.href}
                        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                        className="font-semibold text-blue-600 underline decoration-blue-200 underline-offset-2 transition hover:text-blue-500 hover:decoration-blue-400"
                    >
                        {renderInline(node.children, key)}
                    </a>
                )
            }
        }
    })
}

function renderBlock(block: Block, index: number): ReactNode {
    const key = `b-${index}`
    switch (block.type) {
        case 'heading':
            return block.level === 2 ? (
                <h2 key={key} className="mt-10 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                    {renderInline(block.children, key)}
                </h2>
            ) : (
                <h3 key={key} className="mt-8 text-lg font-bold tracking-tight text-slate-900">
                    {renderInline(block.children, key)}
                </h3>
            )
        case 'paragraph':
            return (
                <p key={key} className="mt-5 text-base leading-relaxed text-slate-700">
                    {renderInline(block.children, key)}
                </p>
            )
        case 'list': {
            const items = block.items.map((item, i) => (
                <li key={`${key}-${i}`} className="pl-1">
                    {renderInline(item, `${key}-${i}`)}
                </li>
            ))
            return block.ordered ? (
                <ol key={key} className="mt-5 list-decimal space-y-2 pl-6 text-base leading-relaxed text-slate-700 marker:font-bold marker:text-blue-600">
                    {items}
                </ol>
            ) : (
                <ul key={key} className="mt-5 list-disc space-y-2 pl-6 text-base leading-relaxed text-slate-700 marker:text-blue-600">
                    {items}
                </ul>
            )
        }
        case 'quote':
            return (
                <blockquote key={key} className="mt-6 rounded-r-2xl border-l-4 border-blue-500 bg-blue-50/60 px-5 py-4 text-base italic leading-relaxed text-slate-700">
                    {renderInline(block.children, key)}
                </blockquote>
            )
        case 'image': {
            // Lapis kedua di titik render: hanya https atau path internal yang dirender.
            const src = imageSrc(block.src)
            if (!src) return null
            return (
                <figure key={key} className="mt-8">
                    <img
                        src={src}
                        alt={block.alt}
                        loading="lazy"
                        decoding="async"
                        className="w-full rounded-2xl border border-slate-200 bg-slate-100 object-cover"
                    />
                    {block.alt && <figcaption className="mt-2 text-center text-xs font-medium text-slate-500">{block.alt}</figcaption>}
                </figure>
            )
        }
        case 'hr':
            return <hr key={key} className="my-10 border-slate-200" />
    }
}

export function ArticleBody({ content, className = '' }: { content: string | null | undefined; className?: string }) {
    const blocks = parseMarkdown(content)
    if (blocks.length === 0) return null
    return <div className={className}>{blocks.map(renderBlock)}</div>
}

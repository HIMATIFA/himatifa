import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ArrowUpRight, Calendar, Newspaper, UserRound } from 'lucide-react'
import { JsonLd } from '@/components/seo/JsonLd'
import { ArticleBody } from '@/components/content/ArticleBody'
import { markdownToPlainText } from '@/lib/content/markdown'
import {
    SITE_URL,
    absoluteUrl,
    getPublishedBeritaBySlug,
    isKompasianaUrl,
    safeExternalUrl,
    safeImageSrc,
} from '@/lib/content/berita'

type Props = { params: Promise<{ slug: string }> }

const DEFAULT_DESCRIPTION = 'Liputan kegiatan dan rilis pers resmi HIMATIFA UMSURA.'
const DEFAULT_OG_IMAGE = '/himatifabg.png'

function isoDate(value: string | null): string | undefined {
    if (!value) return undefined
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

function formatTanggal(value: string | null): string | null {
    if (!value) return null
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return null
    return date.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'Asia/Jakarta',
    })
}

/** Deskripsi cadangan dari isi artikel bila ringkasan kosong (maks ±160 karakter). */
function summarize(content: string | null | undefined): string | null {
    const text = markdownToPlainText(content)
    if (!text) return null
    return text.length > 160 ? `${text.slice(0, 157).trimEnd()}…` : text
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { slug } = await params
    const article = await getPublishedBeritaBySlug(slug)
    if (!article) {
        return { title: 'Berita tidak ditemukan', robots: { index: false, follow: true } }
    }

    const description = article.excerpt?.trim() || summarize(article.content) || DEFAULT_DESCRIPTION
    const image = absoluteUrl(safeImageSrc(article.image) ?? DEFAULT_OG_IMAGE)
    const path = `/news/${slug}`

    return {
        // Absolut: layout /news memakai judul string sehingga template induk tidak diwariskan.
        title: { absolute: `${article.title} | HIMATIFA UMSURA` },
        description,
        alternates: { canonical: path },
        openGraph: {
            type: 'article',
            url: `${SITE_URL}${path}`,
            title: article.title,
            description,
            siteName: 'HIMATIFA UMSURA',
            locale: 'id_ID',
            publishedTime: isoDate(article.published_at),
            authors: article.author ? [article.author] : undefined,
            section: article.category ?? undefined,
            images: [{ url: image, alt: article.title }],
        },
        twitter: {
            card: 'summary_large_image',
            title: article.title,
            description,
            images: [image],
        },
    }
}

export default async function BeritaDetailPage({ params }: Props) {
    const { slug } = await params
    const article = await getPublishedBeritaBySlug(slug)
    if (!article) notFound()

    const url = `${SITE_URL}/news/${slug}`
    const tanggal = formatTanggal(article.published_at)
    const image = safeImageSrc(article.image)
    const externalLink = safeExternalUrl(article.link)
    const fromKompasiana = isKompasianaUrl(externalLink)
    const hasBody = Boolean(article.content?.trim())
    const plainBody = hasBody ? markdownToPlainText(article.content) : ''

    const articleJsonLd = {
        '@context': 'https://schema.org',
        '@type': 'NewsArticle',
        headline: article.title.slice(0, 110),
        description: article.excerpt || summarize(article.content) || undefined,
        articleBody: plainBody || undefined,
        wordCount: plainBody ? plainBody.split(' ').length : undefined,
        image: image ? [absoluteUrl(image)] : undefined,
        datePublished: isoDate(article.published_at),
        author: article.author
            ? { '@type': 'Person', name: article.author }
            : { '@type': 'Organization', name: 'HIMATIFA UMSURA', url: SITE_URL },
        publisher: {
            '@type': 'Organization',
            name: 'HIMATIFA UMSURA',
            url: SITE_URL,
            logo: { '@type': 'ImageObject', url: `${SITE_URL}/logo.png` },
        },
        mainEntityOfPage: { '@type': 'WebPage', '@id': url },
        url,
        isBasedOn: externalLink ?? undefined,
    }

    const breadcrumbJsonLd = {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Beranda', item: SITE_URL },
            { '@type': 'ListItem', position: 2, name: 'Berita', item: `${SITE_URL}/news` },
            { '@type': 'ListItem', position: 3, name: article.title, item: url },
        ],
    }

    return (
        <main className="relative min-h-screen bg-transparent text-slate-900 font-sans antialiased selection:bg-blue-100 selection:text-blue-900">
            <JsonLd data={articleJsonLd} />
            <JsonLd data={breadcrumbJsonLd} />

            <article className="relative z-10 mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:py-12">
                <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-xs font-medium text-slate-500">
                    <Link href="/" className="shrink-0 transition hover:text-slate-700">
                        Beranda
                    </Link>
                    <span aria-hidden>/</span>
                    <Link href="/news" className="shrink-0 transition hover:text-slate-700">
                        Berita
                    </Link>
                    <span aria-hidden>/</span>
                    <span aria-current="page" className="min-w-0 truncate text-slate-700">
                        {article.title}
                    </span>
                </nav>

                <header className="mt-6">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-blue-600/90 px-3 py-1 text-xs font-bold text-white shadow-xs">
                            {article.category || 'Berita'}
                        </span>
                        {fromKompasiana && (
                            <span className="rounded-lg border border-sky-100 bg-sky-50 px-2.5 py-1 text-[10px] font-extrabold text-sky-700">
                                Kompasiana
                            </span>
                        )}
                    </div>

                    <h1 className="mt-4 text-2xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-3xl">
                        {article.title}
                    </h1>

                    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-100 pb-4 text-xs font-medium text-slate-500">
                        {tanggal && (
                            <span className="flex items-center gap-1.5">
                                <Calendar className="size-3.5 text-blue-600" />
                                <time dateTime={isoDate(article.published_at)}>{tanggal}</time>
                            </span>
                        )}
                        <span className="flex items-center gap-1.5">
                            <UserRound className="size-3.5" />
                            <span>{article.author || 'Divisi Medkominfo'}</span>
                        </span>
                    </div>
                </header>

                <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
                    {image ? (
                        <img src={image} alt={article.title} className="aspect-video w-full object-cover" />
                    ) : (
                        <div className="flex aspect-video w-full items-center justify-center text-slate-300">
                            <Newspaper className="size-12" />
                        </div>
                    )}
                </div>

                {article.excerpt && (
                    <p
                        className={`mt-6 whitespace-pre-line text-base leading-relaxed ${
                            hasBody ? 'font-medium text-slate-800' : 'text-slate-700'
                        }`}
                    >
                        {article.excerpt}
                    </p>
                )}

                {hasBody && <ArticleBody content={article.content} className="mt-2" />}

                {(externalLink || !hasBody) && (
                <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex sm:items-center sm:justify-between sm:gap-4">
                    <p className="text-sm font-medium text-slate-600">
                        {externalLink
                            ? hasBody
                                ? fromKompasiana
                                    ? 'Artikel ini juga dipublikasikan di akun Kompasiana resmi HIMATIFA.'
                                    : 'Sumber atau tautan terkait artikel ini.'
                                : fromKompasiana
                                  ? 'Artikel lengkap dipublikasikan di akun Kompasiana resmi HIMATIFA.'
                                  : 'Artikel lengkap tersedia di tautan berikut.'
                            : 'Artikel lengkap belum tersedia secara daring.'}
                    </p>
                    {externalLink && (
                        <a
                            href={externalLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-3 inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-blue-600/10 transition hover:bg-blue-500 active:scale-[0.98] sm:mt-0"
                        >
                            <span>{fromKompasiana ? 'Baca di Kompasiana' : 'Baca selengkapnya'}</span>
                            <ArrowUpRight className="size-3.5" />
                        </a>
                    )}
                </div>
                )}

                <Link
                    href="/news"
                    className="mt-10 inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 transition hover:text-blue-700"
                >
                    <ArrowLeft className="size-3.5" />
                    <span>Kembali ke daftar berita</span>
                </Link>
            </article>
        </main>
    )
}

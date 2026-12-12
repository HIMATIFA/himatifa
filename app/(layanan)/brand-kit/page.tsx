import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Download, ExternalLink, Palette, Type } from 'lucide-react'
import { getPublicSiteSettings } from '@/lib/content/site-settings.server'
import { CopyButton } from '@/components/content/CopyButton'
import { ArticleBody } from '@/components/content/ArticleBody'

// Panduan identitas visual untuk panitia & departemen. Hanya tampil setelah
// Kadep Medkominfo menerbitkannya; belum diindeks mesin pencari.
export const metadata: Metadata = {
    title: 'Brand Kit',
    description: 'Logo, warna, dan tipografi resmi HIMATIFA UMSURA untuk materi publikasi.',
    alternates: { canonical: '/brand-kit' },
    robots: { index: false, follow: false },
}

const HTTPS = /^https:\/\/[^\s"<>]+$/
const RELATIVE = /^\/(?![/\\])[^\s"<>]*$/
const safeUrl = (u: string, relative = false) => (HTTPS.test(u) || (relative && RELATIVE.test(u)) ? u : null)

export default async function BrandKitPage() {
    const { brandKit } = (await getPublicSiteSettings()).content
    if (!brandKit.published) notFound()

    const assets = brandKit.assets.map((a) => ({ ...a, href: safeUrl(a.url, true) })).filter((a) => a.href)

    return (
        <main className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased relative overflow-hidden">
            <div className="absolute inset-0 -z-10 feed-grid-squares opacity-40 pointer-events-none" />
            <div className="absolute top-20 right-1/4 -z-10 size-[380px] rounded-full bg-blue-400/10 blur-[130px] pointer-events-none" />

            <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
                <Link
                    href="/"
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white/90 px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-xs transition hover:border-slate-300 hover:bg-white hover:text-slate-900"
                >
                    <ArrowLeft className="size-3.5" />
                    <span>Kembali ke Beranda</span>
                </Link>

                <div className="mt-8 mb-10 max-w-2xl">
                    <div className="mb-3 flex items-center gap-3">
                        <div className="h-[1px] w-6 bg-blue-600/40 sm:w-12" />
                        <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-blue-600 sm:text-xs">Identitas Visual</span>
                    </div>
                    <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-4xl lg:text-5xl">
                        Brand <span className="text-blue-600">Kit</span>
                    </h1>
                    <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                        Logo, warna, dan tipografi resmi HIMATIFA UMSURA. Gunakan untuk poster, slide, dan materi publikasi agar tampil konsisten.
                    </p>
                </div>

                {assets.length > 0 && (
                    <section className="mb-10">
                        <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
                            <Download className="size-4 text-blue-600" /> Logo & Aset
                        </h2>
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            {assets.map((a) => (
                                <a
                                    key={a.href}
                                    href={a.href as string}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    download
                                    className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition hover:border-blue-300 hover:shadow-md"
                                >
                                    <div className="grid aspect-video place-items-center bg-[conic-gradient(#f1f5f9_25%,#fff_0_50%,#f1f5f9_0_75%,#fff_0)] bg-[length:16px_16px] p-6">
                                        <img src={a.href as string} alt={a.label} loading="lazy" className="max-h-full max-w-full object-contain" />
                                    </div>
                                    <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-3">
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-bold text-slate-900">{a.label}</p>
                                            {a.note && <p className="truncate text-[11px] text-slate-500">{a.note}</p>}
                                        </div>
                                        <Download className="size-4 shrink-0 text-slate-400 transition group-hover:text-blue-600" />
                                    </div>
                                </a>
                            ))}
                        </div>
                    </section>
                )}

                {brandKit.colors.length > 0 && (
                    <section className="mb-10">
                        <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
                            <Palette className="size-4 text-blue-600" /> Palet Warna
                        </h2>
                        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                            {brandKit.colors.map((c) => (
                                <div key={`${c.name}-${c.hex}`} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                                    <div className="h-20 border-b border-slate-100" style={{ backgroundColor: c.hex }} />
                                    <div className="space-y-0.5 px-3 py-2.5">
                                        <p className="text-xs font-bold text-slate-900">{c.name}</p>
                                        <CopyButton value={c.hex} label={`Salin kode warna ${c.name}`} />
                                        {c.usage && <p className="text-[11px] leading-snug text-slate-500">{c.usage}</p>}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                {brandKit.fonts.length > 0 && (
                    <section className="mb-10">
                        <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
                            <Type className="size-4 text-blue-600" /> Tipografi
                        </h2>
                        <div className="grid gap-4 sm:grid-cols-2">
                            {brandKit.fonts.map((f) => {
                                const href = safeUrl(f.url)
                                return (
                                    <div key={f.name} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                                        <p className="text-2xl font-extrabold tracking-tight text-slate-900">{f.name}</p>
                                        {f.usage && <p className="mt-1 text-xs text-slate-500">{f.usage}</p>}
                                        {href && (
                                            <a href={href} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700">
                                                Unduh font <ExternalLink className="size-3.5" />
                                            </a>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    </section>
                )}

                {brandKit.guidelines.trim() && (
                    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                        <h2 className="text-lg font-bold text-slate-900">Panduan Penggunaan</h2>
                        <ArticleBody content={brandKit.guidelines} />
                    </section>
                )}
            </div>
        </main>
    )
}

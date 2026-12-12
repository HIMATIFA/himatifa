'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, ExternalLink, Images, X } from 'lucide-react'
import { isGalleryUrl } from '@/lib/content/gallery-url'

const HTTPS = /^https:\/\/[^\s"<>]+$/

/** Hanya URL https yang dirender (data juga dibatasi constraint database). */
export function safeGallery(urls: readonly string[] | null | undefined): string[] {
    return (urls ?? []).filter(isGalleryUrl).slice(0, 12)
}

export function safeAlbum(url: string | null | undefined): string | null {
    return url && HTTPS.test(url) ? url : null
}

interface Props {
    title: string
    gallery: string[]
    albumUrl: string | null
    onClose: () => void
}

export function EventDocumentationModal({ title, gallery, albumUrl, onClose }: Props) {
    const [index, setIndex] = useState(0)
    const total = gallery.length

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose()
            if (e.key === 'ArrowRight' && total > 1) setIndex((i) => (i + 1) % total)
            if (e.key === 'ArrowLeft' && total > 1) setIndex((i) => (i - 1 + total) % total)
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [onClose, total])

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
            onClick={onClose}
            role="dialog"
            aria-modal="true"
            aria-label={`Dokumentasi ${title}`}
        >
            <motion.div
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.98 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            >
                <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
                    <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-blue-600">Dokumentasi Kegiatan</p>
                        <h2 className="truncate text-sm font-bold text-slate-900 sm:text-base">{title}</h2>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Tutup dokumentasi"
                        className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                    >
                        <X className="size-4" />
                    </button>
                </div>

                {total > 0 ? (
                    <div className="p-4">
                        <div className="relative overflow-hidden rounded-xl bg-slate-100">
                            <img
                                src={gallery[index]}
                                alt={`Dokumentasi ${title} (${index + 1} dari ${total})`}
                                className="aspect-video w-full object-contain"
                            />
                            {total > 1 && (
                                <>
                                    <button
                                        type="button"
                                        aria-label="Foto sebelumnya"
                                        onClick={() => setIndex((i) => (i - 1 + total) % total)}
                                        className="absolute left-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-slate-700 shadow transition hover:bg-white cursor-pointer"
                                    >
                                        <ChevronLeft className="size-4" />
                                    </button>
                                    <button
                                        type="button"
                                        aria-label="Foto berikutnya"
                                        onClick={() => setIndex((i) => (i + 1) % total)}
                                        className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-slate-700 shadow transition hover:bg-white cursor-pointer"
                                    >
                                        <ChevronRight className="size-4" />
                                    </button>
                                    <span className="absolute bottom-2 right-2 rounded-md bg-slate-900/70 px-2 py-0.5 text-[10px] font-bold text-white">
                                        {index + 1} / {total}
                                    </span>
                                </>
                            )}
                        </div>
                        {total > 1 && (
                            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                                {gallery.map((src, i) => (
                                    <button
                                        key={src}
                                        type="button"
                                        onClick={() => setIndex(i)}
                                        aria-label={`Lihat foto ${i + 1}`}
                                        className={`shrink-0 overflow-hidden rounded-lg border-2 transition cursor-pointer ${
                                            i === index ? 'border-blue-600' : 'border-transparent opacity-70 hover:opacity-100'
                                        }`}
                                    >
                                        <img src={src} alt="" loading="lazy" className="h-14 w-20 object-cover" />
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="flex flex-col items-center gap-2 px-5 py-10 text-center text-xs text-slate-500">
                        <Images className="size-8 text-slate-300" />
                        Foto kegiatan tersedia di album lengkap.
                    </div>
                )}

                {albumUrl && (
                    <div className="border-t border-slate-100 px-5 py-3.5">
                        <a
                            href={albumUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500"
                        >
                            Buka album lengkap
                            <ExternalLink className="size-3.5" />
                        </a>
                    </div>
                )}
            </motion.div>
        </motion.div>
    )
}

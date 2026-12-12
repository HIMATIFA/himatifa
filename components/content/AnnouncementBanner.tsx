'use client'

import { useCallback, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { ArrowRight, Megaphone, PartyPopper, TriangleAlert, X } from 'lucide-react'
import { isAnnouncementVisible, type Announcement } from '@/lib/content/site-content'

const TONES = {
    info: { box: 'border-blue-200 bg-white/95', icon: 'bg-blue-600 text-white', Icon: Megaphone, button: 'bg-blue-600 hover:bg-blue-500' },
    success: { box: 'border-emerald-200 bg-white/95', icon: 'bg-emerald-600 text-white', Icon: PartyPopper, button: 'bg-emerald-600 hover:bg-emerald-500' },
    warning: { box: 'border-amber-200 bg-white/95', icon: 'bg-amber-500 text-white', Icon: TriangleAlert, button: 'bg-amber-500 hover:bg-amber-400' },
} as const

const STORAGE_KEY = 'himatifa:announcement-dismissed'

/** Sidik jari isi pengumuman: pengumuman baru muncul lagi walau yang lama pernah ditutup. */
function fingerprint(a: Announcement): string {
    const source = `${a.message}|${a.linkUrl}|${a.expiresAt}`
    let hash = 0
    for (let i = 0; i < source.length; i++) hash = (Math.imul(31, hash) + source.charCodeAt(i)) | 0
    return String(hash)
}

function subscribe(onChange: () => void) {
    window.addEventListener('storage', onChange)
    window.addEventListener('himatifa:announcement', onChange)
    return () => {
        window.removeEventListener('storage', onChange)
        window.removeEventListener('himatifa:announcement', onChange)
    }
}

interface Props {
    announcement: Announcement
    /** Pratinjau di dashboard: selalu tampil, tidak melayang, tanpa penyimpanan status tutup. */
    preview?: boolean
}

export function AnnouncementBanner({ announcement, preview = false }: Props) {
    const id = fingerprint(announcement)
    const dismissed = useSyncExternalStore(
        subscribe,
        () => {
            try {
                return window.localStorage.getItem(STORAGE_KEY) === id
            } catch {
                return false
            }
        },
        () => true // server: jangan render, hindari kedipan/hidrasi tidak cocok
    )

    const dismiss = useCallback(() => {
        try {
            window.localStorage.setItem(STORAGE_KEY, id)
        } catch {
            /* penyimpanan tidak tersedia */
        }
        window.dispatchEvent(new Event('himatifa:announcement'))
    }, [id])

    if (!preview && (dismissed || !isAnnouncementVisible(announcement))) return null

    const tone = TONES[announcement.tone] ?? TONES.info
    const { Icon } = tone
    const href = announcement.linkUrl
    const external = /^https:/i.test(href)

    return (
        <div
            role="region"
            aria-label="Pengumuman"
            className={
                preview
                    ? 'w-full'
                    : 'pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex justify-center px-4 lg:bottom-6'
            }
        >
            <div
                className={`pointer-events-auto flex w-full max-w-2xl items-center gap-3 rounded-2xl border p-3 pr-2 shadow-lg shadow-slate-900/10 backdrop-blur-md ${tone.box}`}
            >
                <div className={`grid size-9 shrink-0 place-items-center rounded-xl ${tone.icon}`}>
                    <Icon className="size-4" />
                </div>
                <p className="min-w-0 flex-1 text-xs font-semibold leading-relaxed text-slate-800 sm:text-sm">
                    {announcement.message || <span className="text-slate-400">Isi pengumuman…</span>}
                </p>
                {href && announcement.linkLabel && (
                    external ? (
                        <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-white transition ${tone.button}`}
                        >
                            {announcement.linkLabel}
                            <ArrowRight className="size-3.5" />
                        </a>
                    ) : (
                        <Link
                            href={href}
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-white transition ${tone.button}`}
                        >
                            {announcement.linkLabel}
                            <ArrowRight className="size-3.5" />
                        </Link>
                    )
                )}
                <button
                    type="button"
                    onClick={preview ? undefined : dismiss}
                    aria-label="Tutup pengumuman"
                    className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                    <X className="size-4" />
                </button>
            </div>
        </div>
    )
}


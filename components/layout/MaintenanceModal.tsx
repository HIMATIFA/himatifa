'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { Wrench, Home, RefreshCw, Clock, Mail, ShieldAlert } from 'lucide-react'
import {
    DEFAULT_MAINTENANCE_SETTINGS,
    MAINTENANCE_EVENT_NAME,
    MAINTENANCE_STORAGE_KEY,
    fetchMaintenanceSettings,
    getPublicPageMeta,
    isPathInMaintenance,
    readLocalMaintenanceSettings,
    type MaintenanceSettings,
} from '@/app/utils/maintenance'

interface MaintenanceModalProps {
    previewSettings?: MaintenanceSettings
    previewPath?: string
    onClosePreview?: () => void
}

export function MaintenanceModal({
    previewSettings,
    previewPath,
    onClosePreview,
}: MaintenanceModalProps) {
    const actualPathname = usePathname()
    const isPreview = Boolean(previewSettings)
    const pathname = previewPath || actualPathname || '/'

    const [settings, setSettings] = useState<MaintenanceSettings>(
        previewSettings || DEFAULT_MAINTENANCE_SETTINGS
    )
    const [mounted, setMounted] = useState(false)

    useEffect(() => {
        if (previewSettings) {
            setSettings(previewSettings)
            setMounted(true)
            return
        }

        setSettings(readLocalMaintenanceSettings())
        setMounted(true)

        fetchMaintenanceSettings().then((remote) => {
            setSettings(remote)
        })

        const handleCustomUpdate = (e: Event) => {
            const detail = (e as CustomEvent<MaintenanceSettings>).detail
            if (detail) setSettings(detail)
        }

        const handleStorage = (e: StorageEvent) => {
            if (e.key === MAINTENANCE_STORAGE_KEY) {
                setSettings(readLocalMaintenanceSettings())
            }
        }

        window.addEventListener(MAINTENANCE_EVENT_NAME, handleCustomUpdate)
        window.addEventListener('storage', handleStorage)

        return () => {
            window.removeEventListener(MAINTENANCE_EVENT_NAME, handleCustomUpdate)
            window.removeEventListener('storage', handleStorage)
        }
    }, [previewSettings])

    const isMaintenanceActive = mounted && (isPreview || isPathInMaintenance(pathname, settings))

    useEffect(() => {
        if (!isMaintenanceActive || isPreview) return
        const prev = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        return () => {
            document.body.style.overflow = prev
        }
    }, [isMaintenanceActive, isPreview])

    const pageMeta = getPublicPageMeta(pathname)
    const canGoHome = pathname !== '/' && !settings.globalMaintenance && !settings.maintenancePages['/']

    return (
        <AnimatePresence>
            {isMaintenanceActive && (
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="maintenance-modal-title"
                >
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: 12 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 12 }}
                        transition={{ duration: 0.25, ease: 'easeOut' }}
                        className="relative w-full max-w-md overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-2xl"
                    >
                        <div className="h-1.5 w-full bg-gradient-to-r from-amber-500 via-orange-500 to-blue-600" />

                        <div className="p-6 sm:p-8 text-center">
                            <div className="mx-auto mb-5 grid size-16 place-items-center rounded-2xl border border-amber-200 bg-amber-50 text-amber-600 shadow-xs">
                                <Wrench className="size-8" />
                            </div>

                            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-700 mb-3">
                                <ShieldAlert className="size-3.5" />
                                <span>Pemeliharaan Sistem</span>
                            </div>

                            <h2
                                id="maintenance-modal-title"
                                className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900"
                            >
                                Halaman Sedang Maintenance
                            </h2>

                            {pageMeta && (
                                <p className="mt-1.5 text-xs font-semibold text-blue-600">
                                    {pageMeta.label} ({pageMeta.path})
                                </p>
                            )}

                            <p className="mt-3 text-xs sm:text-sm leading-relaxed text-slate-600">
                                {settings.maintenanceMessage}
                            </p>

                            {settings.estimatedFinish && (
                                <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700">
                                    <Clock className="size-3.5 text-blue-600 shrink-0" />
                                    <span>Estimasi Selesai: {settings.estimatedFinish}</span>
                                </div>
                            )}

                            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
                                {isPreview && onClosePreview ? (
                                    <button
                                        type="button"
                                        onClick={onClosePreview}
                                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 cursor-pointer"
                                    >
                                        Tutup Pratinjau
                                    </button>
                                ) : (
                                    <>
                                        {canGoHome && (
                                            <Link
                                                href="/"
                                                className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-500 active:scale-[0.98]"
                                            >
                                                <Home className="size-3.5" />
                                                <span>Kembali ke Beranda</span>
                                            </Link>
                                        )}

                                        <button
                                            type="button"
                                            onClick={() => window.location.reload()}
                                            className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold transition active:scale-[0.98] cursor-pointer ${
                                                canGoHome
                                                    ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                                    : 'bg-blue-600 text-white shadow-sm hover:bg-blue-500'
                                            }`}
                                        >
                                            <RefreshCw className="size-3.5" />
                                            <span>Muat Ulang</span>
                                        </button>
                                    </>
                                )}
                            </div>

                            {!isPreview && (
                                <div className="mt-5 border-t border-slate-100 pt-4 text-[11px] text-slate-400">
                                    Butuh bantuan mendesak?{' '}
                                    <a
                                        href="mailto:himatifa@um-surabaya.ac.id"
                                        className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
                                    >
                                        <Mail className="size-3" />
                                        himatifa@um-surabaya.ac.id
                                    </a>
                                </div>
                            )}
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}

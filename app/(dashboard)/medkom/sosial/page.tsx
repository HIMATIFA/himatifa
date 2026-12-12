'use client'

import { useState, useMemo, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronRight, Loader2, Save, Share2 } from 'lucide-react'
import { getBrowserClient } from '@/lib/supabase/browser'
import { useSiteProfile } from '@/lib/content/use-site-profile'
import { SOCIAL_KEYS, type SocialKey } from '@/lib/content/site-profile'
import { friendlyDbError } from '@/lib/security/db-errors'
import { refreshPublicSiteSettingsAction } from '@/app/actions/site-settings'
import { showCrudToast } from '@/app/utils/swal'

const LABELS: Record<SocialKey, { label: string; placeholder: string }> = {
    instagram: { label: 'Instagram', placeholder: 'https://www.instagram.com/...' },
    linkedin: { label: 'LinkedIn', placeholder: 'https://www.linkedin.com/company/...' },
    github: { label: 'GitHub Organization', placeholder: 'https://github.com/...' },
    youtube: { label: 'YouTube Channel', placeholder: 'https://www.youtube.com/@...' },
    tiktok: { label: 'TikTok', placeholder: 'https://www.tiktok.com/@...' },
}

const HTTPS_URL = /^https:\/\/[^\s"<>]+$/

export default function MedkomSosialPage() {
    const router = useRouter()
    const profile = useSiteProfile()
    const supabase = useMemo(() => getBrowserClient(), [])
    const [links, setLinks] = useState<Record<SocialKey, string>>(() => ({ ...profile.social }))
    const [error, setError] = useState<string | null>(null)
    const [isSaving, setIsSaving] = useState(false)
    const [, startTransition] = useTransition()

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError(null)
        const cleaned = Object.fromEntries(SOCIAL_KEYS.map((k) => [k, (links[k] || '').trim()])) as Record<SocialKey, string>
        const invalid = SOCIAL_KEYS.find((k) => cleaned[k] !== '' && (!HTTPS_URL.test(cleaned[k]) || cleaned[k].length > 200))
        if (invalid) {
            setError(`Tautan ${LABELS[invalid].label} harus diawali https:// (maksimal 200 karakter).`)
            return
        }

        setIsSaving(true)
        const { error: rpcError } = await supabase.rpc('update_site_social', { p_social: cleaned })
        if (rpcError) {
            const message = friendlyDbError(rpcError, 'Gagal menyimpan tautan media sosial.')
            setError(message)
            showCrudToast(message, 'error')
            setIsSaving(false)
            return
        }
        await refreshPublicSiteSettingsAction()
        setLinks(cleaned)
        showCrudToast('Tautan media sosial diperbarui di seluruh halaman publik.', 'success')
        setIsSaving(false)
        startTransition(() => router.refresh())
    }

    return (
        <div className="space-y-6">
            <div className="border-b border-slate-200 pb-5">
                <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-blue-600">
                    <span>SIM HIMATIFA</span>
                    <ChevronRight className="size-3 text-slate-400" />
                    <span className="text-slate-500">Medkominfo</span>
                </div>
                <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Media Sosial</h1>
                <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                    Tautan akun resmi yang tampil sebagai ikon di footer dan halaman kontak.
                </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
                <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                    <div className="grid size-10 place-items-center rounded-xl bg-rose-50 text-rose-600">
                        <Share2 className="size-5" />
                    </div>
                    <div>
                        <h2 className="text-base font-bold text-slate-900">Tautan Media Sosial</h2>
                        <p className="text-xs text-slate-500">Ikon media sosial di footer seluruh halaman publik.</p>
                    </div>
                </div>

                {error && (
                    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
                        {error}
                    </div>
                )}

                <div className="space-y-4">
                    {SOCIAL_KEYS.map((key) => (
                        <div key={key}>
                            <label htmlFor={`social-${key}`} className="mb-2 block text-xs font-semibold text-slate-700">
                                {LABELS[key].label}
                            </label>
                            <input
                                id={`social-${key}`}
                                type="url"
                                value={links[key] ?? ''}
                                onChange={(e) => setLinks({ ...links, [key]: e.target.value })}
                                placeholder={LABELS[key].placeholder}
                                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10"
                            />
                        </div>
                    ))}
                    <p className="text-[11px] text-slate-400">
                        Kosongkan untuk menyembunyikan ikon. Hanya tautan yang diawali <code>https://</code> yang diterima.
                    </p>
                </div>

                <div className="flex justify-end border-t border-slate-100 pt-4">
                    <button
                        type="submit"
                        disabled={isSaving}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-blue-600/10 transition hover:bg-blue-500 disabled:opacity-50"
                    >
                        {isSaving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                        <span>Simpan Tautan</span>
                    </button>
                </div>
            </form>
        </div>
    )
}

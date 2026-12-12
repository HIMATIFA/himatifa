'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Eye, Loader2, Megaphone, Save } from 'lucide-react'
import { getBrowserClient } from '@/lib/supabase/browser'
import { useSiteContent } from '@/components/providers/SiteSettingsProvider'
import { AnnouncementBanner } from '@/components/content/AnnouncementBanner'
import { MedkomPageHeader, inputClass } from '@/components/admin/MedkomPageHeader'
import { announcementSchema, isAnnouncementVisible, type Announcement } from '@/lib/content/site-content'
import { saveSiteContent } from '@/lib/content/save-site-content'
import { showCrudToast } from '@/app/utils/swal'

const TONE_LABEL: Record<Announcement['tone'], string> = { info: 'Informasi (biru)', success: 'Kabar gembira (hijau)', warning: 'Penting (kuning)' }

export default function PengumumanPage() {
    const router = useRouter()
    const supabase = useMemo(() => getBrowserClient(), [])
    const { announcement: current } = useSiteContent()
    const [form, setForm] = useState<Announcement>(current)
    const [error, setError] = useState<string | null>(null)
    const [isSaving, setIsSaving] = useState(false)
    const [, startTransition] = useTransition()

    const set = <K extends keyof Announcement>(key: K, value: Announcement[K]) => setForm((f) => ({ ...f, [key]: value }))

    const save = async (e: React.FormEvent) => {
        e.preventDefault()
        setError(null)
        setIsSaving(true)
        const result = await saveSiteContent(supabase, 'announcement', announcementSchema, form)
        setIsSaving(false)
        if (!result.ok) {
            setError(result.error)
            showCrudToast(result.error, 'error')
            return
        }
        setForm(result.value)
        showCrudToast(
            isAnnouncementVisible(result.value) ? 'Pengumuman tayang di beranda.' : 'Pengumuman disimpan (tidak tayang).',
            'success'
        )
        startTransition(() => router.refresh())
    }

    const live = isAnnouncementVisible(form)

    return (
        <div className="space-y-6">
            <MedkomPageHeader
                title="Pengumuman Beranda"
                description="Banner kecil di bagian bawah beranda untuk info penting: open recruitment, pendaftaran acara, libur layanan, dsb."
            >
                <span
                    className={`inline-flex items-center gap-1.5 self-start rounded-full border px-3 py-1 text-[11px] font-bold ${
                        isAnnouncementVisible(current) ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-50 text-slate-500'
                    }`}
                >
                    <span className={`size-1.5 rounded-full ${isAnnouncementVisible(current) ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                    {isAnnouncementVisible(current) ? 'Sedang tayang' : 'Tidak tayang'}
                </span>
            </MedkomPageHeader>

            <form onSubmit={save} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-xs sm:p-6">
                {error && (
                    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 font-semibold text-red-700">
                        {error}
                    </div>
                )}

                <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                    <span>
                        <span className="block font-bold text-slate-900">Tayangkan pengumuman</span>
                        <span className="text-[11px] text-slate-500">Pengunjung dapat menutupnya; pengumuman baru akan muncul lagi.</span>
                    </span>
                    <input
                        type="checkbox"
                        role="switch"
                        aria-label="Tayangkan pengumuman"
                        checked={form.active}
                        onChange={(e) => set('active', e.target.checked)}
                        className="size-5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                </label>

                <div>
                    <div className="mb-1.5 flex justify-between">
                        <label htmlFor="ann-message" className="font-semibold text-slate-700">Isi pengumuman</label>
                        <span className="font-mono text-[11px] text-slate-400">{form.message.length} / 280</span>
                    </div>
                    <textarea
                        id="ann-message"
                        rows={3}
                        maxLength={280}
                        value={form.message}
                        onChange={(e) => set('message', e.target.value)}
                        placeholder="Contoh: Open Recruitment Staf HIMATIFA 2027 dibuka sampai 20 Januari!"
                        className={inputClass}
                    />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                        <label htmlFor="ann-link" className="mb-1.5 block font-semibold text-slate-700">
                            Tautan tombol <span className="font-normal text-slate-400">(opsional)</span>
                        </label>
                        <input id="ann-link" maxLength={500} value={form.linkUrl} onChange={(e) => set('linkUrl', e.target.value)} placeholder="/events atau https://..." className={inputClass} />
                    </div>
                    <div>
                        <label htmlFor="ann-label" className="mb-1.5 block font-semibold text-slate-700">Teks tombol</label>
                        <input id="ann-label" maxLength={40} value={form.linkLabel} onChange={(e) => set('linkLabel', e.target.value)} placeholder="Daftar sekarang" className={inputClass} />
                    </div>
                    <div>
                        <label htmlFor="ann-tone" className="mb-1.5 block font-semibold text-slate-700">Gaya</label>
                        <select id="ann-tone" value={form.tone} onChange={(e) => set('tone', e.target.value as Announcement['tone'])} className={inputClass}>
                            {(Object.keys(TONE_LABEL) as Announcement['tone'][]).map((t) => (
                                <option key={t} value={t}>{TONE_LABEL[t]}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label htmlFor="ann-expires" className="mb-1.5 block font-semibold text-slate-700">
                            Tayang sampai <span className="font-normal text-slate-400">(opsional, WIB)</span>
                        </label>
                        <input id="ann-expires" type="date" value={form.expiresAt} onChange={(e) => set('expiresAt', e.target.value)} className={inputClass} />
                    </div>
                </div>

                <div className="space-y-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/50 p-4">
                    <p className="flex items-center gap-1.5 font-bold text-slate-600">
                        <Eye className="size-3.5" /> Pratinjau {live ? '' : <span className="font-normal text-slate-400">(tidak akan tayang dengan pengaturan ini)</span>}
                    </p>
                    <AnnouncementBanner announcement={form} preview />
                </div>

                <div className="flex justify-end border-t border-slate-100 pt-4">
                    <button
                        type="submit"
                        disabled={isSaving}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 font-bold text-white shadow-md shadow-blue-600/10 transition hover:bg-blue-500 disabled:opacity-50"
                    >
                        {isSaving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                        Simpan Pengumuman
                    </button>
                </div>
            </form>

            <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Megaphone className="size-3.5" /> Tautan hanya boleh path internal (mis. <code>/events</code>) atau diawali <code>https://</code>.
            </p>
        </div>
    )
}

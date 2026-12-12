'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowDown, ArrowUp, ExternalLink, HelpCircle, ImagePlus, LayoutGrid, Loader2, Plus, RotateCcw, Save, Trash2 } from 'lucide-react'
import { getBrowserClient } from '@/lib/supabase/browser'
import { useSiteContent } from '@/components/providers/SiteSettingsProvider'
import { MedkomPageHeader, inputClass } from '@/components/admin/MedkomPageHeader'
import {
    DEFAULT_FAQ,
    DEFAULT_SHOWCASE,
    FAQ_MAX_ITEMS,
    SHOWCASE_MAX_ITEMS,
    homeFaqSchema,
    showcaseSchema,
    type FaqItem,
    type ShowcaseItem,
} from '@/lib/content/site-content'
import { saveSiteContent } from '@/lib/content/save-site-content'
import { uploadContentImage } from '@/lib/media/upload-media'
import { showCrudToast } from '@/app/utils/swal'

type Tab = 'faq' | 'showcase'
type ShowcaseDraft = Omit<ShowcaseItem, 'tags'> & { tagsText: string }

function move<T>(list: T[], index: number, delta: number): T[] {
    const target = index + delta
    if (target < 0 || target >= list.length) return list
    const next = [...list]
    ;[next[index], next[target]] = [next[target], next[index]]
    return next
}

const toDraft = (items: ShowcaseItem[]): ShowcaseDraft[] => items.map(({ tags, ...rest }) => ({ ...rest, tagsText: tags.join(', ') }))
const fromDraft = (items: ShowcaseDraft[]): ShowcaseItem[] =>
    items.map(({ tagsText, ...rest }) => ({
        ...rest,
        tags: tagsText.split(',').map((t) => t.trim()).filter(Boolean),
    }))

function ItemToolbar({ index, total, onMove, onRemove, label }: { index: number; total: number; onMove: (d: number) => void; onRemove: () => void; label: string }) {
    return (
        <div className="flex items-center gap-1">
            <span className="mr-1 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">#{index + 1}</span>
            <button type="button" aria-label={`Naikkan ${label} ${index + 1}`} disabled={index === 0} onClick={() => onMove(-1)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30">
                <ArrowUp className="size-3.5" />
            </button>
            <button type="button" aria-label={`Turunkan ${label} ${index + 1}`} disabled={index === total - 1} onClick={() => onMove(1)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30">
                <ArrowDown className="size-3.5" />
            </button>
            <button type="button" aria-label={`Hapus ${label} ${index + 1}`} onClick={onRemove} className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-50 hover:text-rose-600">
                <Trash2 className="size-3.5" />
            </button>
        </div>
    )
}

export default function KontenSitusPage() {
    const router = useRouter()
    const supabase = useMemo(() => getBrowserClient(), [])
    const content = useSiteContent()
    const [tab, setTab] = useState<Tab>('faq')
    const [faq, setFaq] = useState<FaqItem[]>(content.faq)
    const [showcase, setShowcase] = useState<ShowcaseDraft[]>(() => toDraft(content.showcase))
    const [error, setError] = useState<string | null>(null)
    const [isSaving, setIsSaving] = useState(false)
    const [uploadingIndex, setUploadingIndex] = useState<number | null>(null)
    const [, startTransition] = useTransition()

    const updateFaq = (i: number, patch: Partial<FaqItem>) => setFaq((list) => list.map((f, j) => (j === i ? { ...f, ...patch } : f)))
    const updateShowcase = (i: number, patch: Partial<ShowcaseDraft>) => setShowcase((list) => list.map((p, j) => (j === i ? { ...p, ...patch } : p)))

    const uploadShowcaseImage = async (i: number, file: File | undefined) => {
        if (!file) return
        setUploadingIndex(i)
        const result = await uploadContentImage(supabase, file, { prefix: 'showcase', maxSize: 1200 })
        setUploadingIndex(null)
        if ('error' in result) {
            showCrudToast(result.error, 'error')
            return
        }
        updateShowcase(i, { image: result.url })
    }

    const save = async () => {
        setError(null)
        setIsSaving(true)
        const result =
            tab === 'faq'
                ? await saveSiteContent(supabase, 'home_faq', homeFaqSchema, { items: faq })
                : await saveSiteContent(supabase, 'showcase', showcaseSchema, { items: fromDraft(showcase) })
        setIsSaving(false)
        if (!result.ok) {
            setError(result.error)
            showCrudToast(result.error, 'error')
            return
        }
        showCrudToast(tab === 'faq' ? 'FAQ beranda diperbarui.' : 'Showcase karya diperbarui.', 'success')
        startTransition(() => router.refresh())
    }

    return (
        <div className="space-y-6">
            <MedkomPageHeader title="Konten Situs" description="Kelola FAQ di beranda dan daftar karya di halaman Showcase tanpa mengubah kode.">
                <div className="flex gap-1 self-start rounded-xl border border-slate-200 bg-white p-1">
                    {([
                        ['faq', 'FAQ Beranda', HelpCircle],
                        ['showcase', 'Showcase', LayoutGrid],
                    ] as const).map(([key, label, Icon]) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => {
                                setTab(key)
                                setError(null)
                            }}
                            aria-pressed={tab === key}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${tab === key ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                        >
                            <Icon className="size-3.5" /> {label}
                        </button>
                    ))}
                </div>
            </MedkomPageHeader>

            {error && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
                    {error}
                </div>
            )}

            {tab === 'faq' ? (
                <div className="space-y-3 text-xs">
                    <p className="text-[11px] text-slate-500">
                        Beranda menampilkan <b>3 pertanyaan teratas</b>. Atur urutan dengan tombol panah.
                    </p>
                    {faq.map((item, i) => (
                        <div key={i} className={`space-y-3 rounded-2xl border bg-white p-4 shadow-xs ${i < 3 ? 'border-blue-200' : 'border-slate-200'}`}>
                            <div className="flex items-center justify-between gap-2">
                                <span className={`text-[10px] font-bold uppercase tracking-wider ${i < 3 ? 'text-blue-600' : 'text-slate-400'}`}>
                                    {i < 3 ? 'Tampil di beranda' : 'Cadangan'}
                                </span>
                                <ItemToolbar index={i} total={faq.length} label="pertanyaan" onMove={(d) => setFaq((l) => move(l, i, d))} onRemove={() => setFaq((l) => l.filter((_, j) => j !== i))} />
                            </div>
                            <input aria-label={`Pertanyaan ${i + 1}`} maxLength={200} value={item.question} onChange={(e) => updateFaq(i, { question: e.target.value })} placeholder="Pertanyaan" className={inputClass} />
                            <textarea aria-label={`Jawaban ${i + 1}`} rows={3} maxLength={1500} value={item.answer} onChange={(e) => updateFaq(i, { answer: e.target.value })} placeholder="Jawaban" className={inputClass} />
                            <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-600">
                                <input type="checkbox" checked={item.linkToAspirasi} onChange={(e) => updateFaq(i, { linkToAspirasi: e.target.checked })} className="size-4 rounded border-slate-300 text-blue-600" />
                                Tampilkan tombol &quot;Buka Layanan Suara Mahasiswa&quot;
                            </label>
                        </div>
                    ))}
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            disabled={faq.length >= FAQ_MAX_ITEMS}
                            onClick={() => setFaq((l) => [...l, { question: '', answer: '', linkToAspirasi: false }])}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-2 font-semibold text-slate-600 hover:border-blue-400 hover:text-blue-600 disabled:opacity-40"
                        >
                            <Plus className="size-3.5" /> Tambah pertanyaan
                        </button>
                        <button type="button" onClick={() => setFaq(DEFAULT_FAQ)} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 font-semibold text-slate-400 hover:text-slate-700">
                            <RotateCcw className="size-3.5" /> Isi bawaan
                        </button>
                    </div>
                </div>
            ) : (
                <div className="space-y-3 text-xs">
                    {showcase.map((item, i) => (
                        <div key={i} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                            <div className="flex items-center justify-between gap-2">
                                <span className="truncate font-bold text-slate-800">{item.title || 'Karya baru'}</span>
                                <ItemToolbar index={i} total={showcase.length} label="karya" onMove={(d) => setShowcase((l) => move(l, i, d))} onRemove={() => setShowcase((l) => l.filter((_, j) => j !== i))} />
                            </div>
                            <div className="grid gap-3 sm:grid-cols-[96px_1fr]">
                                <label className="group relative grid aspect-square cursor-pointer place-items-center overflow-hidden rounded-xl border border-dashed border-slate-300 bg-slate-50 text-slate-400 hover:border-blue-400">
                                    {item.image ? <img src={item.image} alt={`Gambar ${item.title}`} className="h-full w-full object-cover" /> : <ImagePlus className="size-5" />}
                                    {uploadingIndex === i && (
                                        <span className="absolute inset-0 grid place-items-center bg-white/70">
                                            <Loader2 className="size-5 animate-spin text-blue-600" />
                                        </span>
                                    )}
                                    <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label={`Unggah gambar karya ${i + 1}`} onChange={(e) => { uploadShowcaseImage(i, e.target.files?.[0]); e.target.value = '' }} />
                                </label>
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <input aria-label={`Judul karya ${i + 1}`} maxLength={120} value={item.title} onChange={(e) => updateShowcase(i, { title: e.target.value })} placeholder="Judul karya" className={inputClass} />
                                    <input aria-label={`Pengembang karya ${i + 1}`} maxLength={120} value={item.developer} onChange={(e) => updateShowcase(i, { developer: e.target.value })} placeholder="Pengembang / tim" className={inputClass} />
                                    <textarea aria-label={`Deskripsi karya ${i + 1}`} rows={2} maxLength={600} value={item.desc} onChange={(e) => updateShowcase(i, { desc: e.target.value })} placeholder="Deskripsi singkat" className={`${inputClass} sm:col-span-2`} />
                                    <input aria-label={`Tag karya ${i + 1}`} value={item.tagsText} onChange={(e) => updateShowcase(i, { tagsText: e.target.value })} placeholder="Tag, pisahkan koma (Next.js, Supabase)" className={`${inputClass} sm:col-span-2`} />
                                    <input aria-label={`Tautan demo karya ${i + 1}`} maxLength={500} value={item.link} onChange={(e) => updateShowcase(i, { link: e.target.value })} placeholder="Tautan demo (https://… atau #)" className={inputClass} />
                                    <input aria-label={`Repositori karya ${i + 1}`} maxLength={500} value={item.repo} onChange={(e) => updateShowcase(i, { repo: e.target.value })} placeholder="Repositori (https://github.com/…)" className={inputClass} />
                                </div>
                            </div>
                        </div>
                    ))}
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            disabled={showcase.length >= SHOWCASE_MAX_ITEMS}
                            onClick={() => setShowcase((l) => [...l, { title: '', developer: '', desc: '', tagsText: '', link: '#', repo: '', image: '' }])}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-2 font-semibold text-slate-600 hover:border-blue-400 hover:text-blue-600 disabled:opacity-40"
                        >
                            <Plus className="size-3.5" /> Tambah karya
                        </button>
                        <button type="button" onClick={() => setShowcase(toDraft(DEFAULT_SHOWCASE))} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 font-semibold text-slate-400 hover:text-slate-700">
                            <RotateCcw className="size-3.5" /> Isi bawaan
                        </button>
                        <a href="/showcase" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 font-semibold text-slate-400 hover:text-slate-700">
                            <ExternalLink className="size-3.5" /> Lihat halaman Showcase
                        </a>
                    </div>
                </div>
            )}

            <div className="sticky bottom-4 flex justify-end">
                <button
                    type="button"
                    onClick={save}
                    disabled={isSaving}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-500 disabled:opacity-50"
                >
                    {isSaving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                    {tab === 'faq' ? 'Simpan FAQ' : 'Simpan Showcase'}
                </button>
            </div>
        </div>
    )
}

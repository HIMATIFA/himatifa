'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ExternalLink, ImagePlus, Loader2, Palette, Plus, Save, Trash2, Type, Upload } from 'lucide-react'
import { getBrowserClient } from '@/lib/supabase/browser'
import { useSiteContent } from '@/components/providers/SiteSettingsProvider'
import { MedkomPageHeader, inputClass } from '@/components/admin/MedkomPageHeader'
import { brandKitSchema, type BrandKit } from '@/lib/content/site-content'
import { saveSiteContent } from '@/lib/content/save-site-content'
import { uploadContentImage } from '@/lib/media/upload-media'
import { showCrudToast } from '@/app/utils/swal'

const HEX = /^#[0-9A-Fa-f]{6}$/

function Section({ icon: Icon, title, children, action }: { icon: React.ElementType; title: string; children: React.ReactNode; action?: React.ReactNode }) {
    return (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Icon className="size-4 text-blue-600" /> {title}
                </h2>
                {action}
            </div>
            {children}
        </section>
    )
}

const removeBtn = 'grid size-9 shrink-0 place-items-center rounded-xl text-rose-400 hover:bg-rose-50 hover:text-rose-600'
const addBtn = 'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-blue-600 hover:bg-blue-50 disabled:opacity-40'

export default function BrandKitEditorPage() {
    const router = useRouter()
    const supabase = useMemo(() => getBrowserClient(), [])
    const { brandKit } = useSiteContent()
    const [kit, setKit] = useState<BrandKit>(brandKit)
    const [error, setError] = useState<string | null>(null)
    const [isSaving, setIsSaving] = useState(false)
    const [uploading, setUploading] = useState<number | 'new' | null>(null)
    const [, startTransition] = useTransition()

    const patchList = <K extends 'colors' | 'fonts' | 'assets'>(key: K, i: number, patch: Partial<BrandKit[K][number]>) =>
        setKit((k) => ({ ...k, [key]: (k[key] as BrandKit[K][number][]).map((item, j) => (j === i ? { ...item, ...patch } : item)) }))
    const removeFrom = (key: 'colors' | 'fonts' | 'assets', i: number) =>
        setKit((k) => ({ ...k, [key]: (k[key] as unknown[]).filter((_, j) => j !== i) }))

    const uploadAsset = async (i: number | 'new', file: File | undefined) => {
        if (!file) return
        setUploading(i)
        // Logo: jaga resolusi tinggi & transparansi (WebP mendukung alfa).
        const result = await uploadContentImage(supabase, file, { prefix: 'brand', maxSize: 2400 })
        setUploading(null)
        if ('error' in result) {
            showCrudToast(result.error, 'error')
            return
        }
        if (i === 'new') {
            setKit((k) => ({ ...k, assets: [...k.assets, { label: file.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Aset baru', url: result.url, note: '' }] }))
        } else {
            patchList('assets', i, { url: result.url })
        }
    }

    const save = async (publish?: boolean) => {
        setError(null)
        setIsSaving(true)
        const next = publish === undefined ? kit : { ...kit, published: publish }
        const result = await saveSiteContent(supabase, 'brand_kit', brandKitSchema, next)
        setIsSaving(false)
        if (!result.ok) {
            setError(result.error)
            showCrudToast(result.error, 'error')
            return
        }
        setKit(result.value)
        showCrudToast(result.value.published ? 'Brand kit diterbitkan di /brand-kit.' : 'Brand kit disimpan (belum diterbitkan).', 'success')
        startTransition(() => router.refresh())
    }

    return (
        <div className="space-y-6 text-xs">
            <MedkomPageHeader title="Brand Kit" description="Logo, palet warna, dan font resmi yang dapat diunduh panitia di halaman /brand-kit.">
                <div className="flex items-center gap-2 self-start">
                    <span className={`rounded-full border px-3 py-1 text-[11px] font-bold ${kit.published ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-50 text-slate-500'}`}>
                        {kit.published ? 'Diterbitkan' : 'Belum diterbitkan'}
                    </span>
                    {kit.published && (
                        <a href="/brand-kit" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-blue-600 hover:text-blue-700">
                            Lihat <ExternalLink className="size-3.5" />
                        </a>
                    )}
                </div>
            </MedkomPageHeader>

            {error && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 font-semibold text-red-700">
                    {error}
                </div>
            )}

            <Section
                icon={ImagePlus}
                title="Logo & Aset"
                action={
                    <label className={`${addBtn} cursor-pointer`}>
                        {uploading === 'new' ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />} Unggah aset
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Unggah aset brand baru" disabled={kit.assets.length >= 24} onChange={(e) => { uploadAsset('new', e.target.files?.[0]); e.target.value = '' }} />
                    </label>
                }
            >
                {kit.assets.map((a, i) => (
                    <div key={i} className="flex items-start gap-3">
                        <label className="relative grid size-16 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                            {a.url ? <img src={a.url} alt={a.label} className="max-h-full max-w-full object-contain" /> : <ImagePlus className="size-4 text-slate-300" />}
                            {uploading === i && <span className="absolute inset-0 grid place-items-center bg-white/70"><Loader2 className="size-4 animate-spin text-blue-600" /></span>}
                            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label={`Ganti berkas ${a.label}`} onChange={(e) => { uploadAsset(i, e.target.files?.[0]); e.target.value = '' }} />
                        </label>
                        <div className="grid flex-1 gap-2 sm:grid-cols-2">
                            <input aria-label={`Nama aset ${i + 1}`} maxLength={80} value={a.label} onChange={(e) => patchList('assets', i, { label: e.target.value })} placeholder="Nama aset" className={inputClass} />
                            <input aria-label={`Keterangan aset ${i + 1}`} maxLength={160} value={a.note} onChange={(e) => patchList('assets', i, { note: e.target.value })} placeholder="Keterangan" className={inputClass} />
                            <input aria-label={`Tautan aset ${i + 1}`} maxLength={500} value={a.url} onChange={(e) => patchList('assets', i, { url: e.target.value })} placeholder="/logo.png atau https://…" className={`${inputClass} sm:col-span-2`} />
                        </div>
                        <button type="button" aria-label={`Hapus aset ${i + 1}`} onClick={() => removeFrom('assets', i)} className={removeBtn}>
                            <Trash2 className="size-4" />
                        </button>
                    </div>
                ))}
            </Section>

            <Section
                icon={Palette}
                title="Palet Warna"
                action={
                    <button type="button" disabled={kit.colors.length >= 16} onClick={() => setKit((k) => ({ ...k, colors: [...k.colors, { name: '', hex: '#2563EB', usage: '' }] }))} className={addBtn}>
                        <Plus className="size-3.5" /> Tambah warna
                    </button>
                }
            >
                {kit.colors.map((c, i) => (
                    <div key={i} className="flex items-center gap-2">
                        <input type="color" aria-label={`Pilih warna ${i + 1}`} value={HEX.test(c.hex) ? c.hex : '#000000'} onChange={(e) => patchList('colors', i, { hex: e.target.value.toUpperCase() })} className="size-10 shrink-0 cursor-pointer rounded-lg border border-slate-200 bg-white p-0.5" />
                        <input aria-label={`Kode warna ${i + 1}`} maxLength={7} value={c.hex} onChange={(e) => patchList('colors', i, { hex: e.target.value })} className={`${inputClass} w-28 shrink-0 font-mono`} />
                        <input aria-label={`Nama warna ${i + 1}`} maxLength={40} value={c.name} onChange={(e) => patchList('colors', i, { name: e.target.value })} placeholder="Nama" className={inputClass} />
                        <input aria-label={`Kegunaan warna ${i + 1}`} maxLength={120} value={c.usage} onChange={(e) => patchList('colors', i, { usage: e.target.value })} placeholder="Kegunaan" className={`${inputClass} hidden sm:block`} />
                        <button type="button" aria-label={`Hapus warna ${i + 1}`} onClick={() => removeFrom('colors', i)} className={removeBtn}>
                            <Trash2 className="size-4" />
                        </button>
                    </div>
                ))}
            </Section>

            <Section
                icon={Type}
                title="Tipografi"
                action={
                    <button type="button" disabled={kit.fonts.length >= 8} onClick={() => setKit((k) => ({ ...k, fonts: [...k.fonts, { name: '', usage: '', url: '' }] }))} className={addBtn}>
                        <Plus className="size-3.5" /> Tambah font
                    </button>
                }
            >
                {kit.fonts.map((f, i) => (
                    <div key={i} className="flex items-center gap-2">
                        <input aria-label={`Nama font ${i + 1}`} maxLength={60} value={f.name} onChange={(e) => patchList('fonts', i, { name: e.target.value })} placeholder="Nama font" className={inputClass} />
                        <input aria-label={`Kegunaan font ${i + 1}`} maxLength={120} value={f.usage} onChange={(e) => patchList('fonts', i, { usage: e.target.value })} placeholder="Kegunaan" className={inputClass} />
                        <input aria-label={`Tautan font ${i + 1}`} maxLength={500} value={f.url} onChange={(e) => patchList('fonts', i, { url: e.target.value })} placeholder="https://fonts.google.com/…" className={`${inputClass} hidden sm:block`} />
                        <button type="button" aria-label={`Hapus font ${i + 1}`} onClick={() => removeFrom('fonts', i)} className={removeBtn}>
                            <Trash2 className="size-4" />
                        </button>
                    </div>
                ))}
            </Section>

            <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex justify-between">
                    <label htmlFor="brand-guidelines" className="text-sm font-bold text-slate-900">Panduan Penggunaan <span className="text-xs font-normal text-slate-400">(opsional, Markdown)</span></label>
                    <span className="font-mono text-[11px] text-slate-400">{kit.guidelines.length} / 4000</span>
                </div>
                <textarea
                    id="brand-guidelines"
                    rows={6}
                    maxLength={4000}
                    value={kit.guidelines}
                    onChange={(e) => setKit((k) => ({ ...k, guidelines: e.target.value }))}
                    placeholder={'## Area aman logo\nBeri jarak minimal setinggi huruf H di sekeliling logo.\n\n- Jangan mengubah warna logo\n- Jangan meregangkan logo'}
                    className={`${inputClass} font-mono`}
                />
            </section>

            <div className="sticky bottom-4 flex flex-wrap justify-end gap-2">
                <button type="button" disabled={isSaving} onClick={() => save()} className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 font-bold text-slate-700 shadow-lg shadow-slate-900/5 hover:bg-slate-50 disabled:opacity-50">
                    {isSaving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Simpan
                </button>
                <button type="button" disabled={isSaving} onClick={() => save(!kit.published)} className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 font-bold text-white shadow-lg disabled:opacity-50 ${kit.published ? 'bg-slate-700 hover:bg-slate-600' : 'bg-blue-600 shadow-blue-600/20 hover:bg-blue-500'}`}>
                    {kit.published ? 'Simpan & Tarik dari Publik' : 'Simpan & Terbitkan'}
                </button>
            </div>
        </div>
    )
}

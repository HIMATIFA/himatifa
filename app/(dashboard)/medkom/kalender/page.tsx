'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, ExternalLink, Loader2, Plus, Save, Trash2, X } from 'lucide-react'
import { getBrowserClient } from '@/lib/supabase/browser'
import { showCrudToast } from '@/app/utils/swal'

type PlanStatus = 'Ide' | 'Produksi' | 'Siap Tayang' | 'Tayang' | 'Batal'

interface ContentPlan {
    id: string
    title: string
    platform: string
    planned_at: string
    pic: string | null
    status: PlanStatus
    caption: string | null
    link: string | null
    request_id: string | null
}

const PLATFORMS = ['Instagram Feed', 'Instagram Story', 'Instagram Reels', 'TikTok', 'YouTube', 'LinkedIn', 'Website', 'Lainnya'] as const
const STATUSES: PlanStatus[] = ['Ide', 'Produksi', 'Siap Tayang', 'Tayang', 'Batal']
const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']

const STATUS_STYLE: Record<PlanStatus, string> = {
    Ide: 'bg-slate-100 text-slate-600 border-slate-200',
    Produksi: 'bg-amber-50 text-amber-700 border-amber-200',
    'Siap Tayang': 'bg-blue-50 text-blue-700 border-blue-200',
    Tayang: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Batal: 'bg-rose-50 text-rose-500 border-rose-200 line-through',
}

const HTTPS_URL = /^https:\/\/[^\s"<>]+$/

/** Tautan pratinjau yang aman dibuka: hanya https, dinormalisasi lewat URL parser. */
function httpsHref(raw: string): string | null {
    const value = raw.trim()
    if (!HTTPS_URL.test(value)) return null
    try {
        const url = new URL(value)
        return url.protocol === 'https:' ? url.href : null
    } catch {
        return null
    }
}
const TZ = 'Asia/Jakarta'

/** Tanggal (YYYY-MM-DD) dan jam (HH:mm) suatu waktu menurut WIB. */
function jakartaParts(iso: string): { date: string; time: string } {
    const d = new Date(iso)
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d)
    const time = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d)
    return { date, time }
}

function monthKey(year: number, month: number) {
    return `${year}-${String(month + 1).padStart(2, '0')}`
}

const EMPTY_FORM = { id: '', title: '', platform: 'Instagram Feed', date: '', time: '19:00', pic: '', status: 'Ide' as PlanStatus, caption: '', link: '' }

export default function KalenderKontenPage() {
    const supabase = useMemo(() => getBrowserClient(), [])
    const today = jakartaParts(new Date().toISOString()).date
    const [cursor, setCursor] = useState(() => ({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 }))
    const [plans, setPlans] = useState<ContentPlan[]>([])
    const [isLoading, setIsLoading] = useState(true)
    const [form, setForm] = useState<typeof EMPTY_FORM | null>(null)
    const [isSaving, setIsSaving] = useState(false)

    const fetchPlans = useCallback(async () => {
        // Ambil rentang sedikit lebih lebar dari bulan berjalan (zona waktu & tampilan grid).
        const start = new Date(Date.UTC(cursor.year, cursor.month, 1) - 8 * 86_400_000).toISOString()
        const end = new Date(Date.UTC(cursor.year, cursor.month + 1, 1) + 8 * 86_400_000).toISOString()
        const { data, error } = await supabase
            .from('content_plans')
            .select('id, title, platform, planned_at, pic, status, caption, link, request_id')
            .gte('planned_at', start)
            .lt('planned_at', end)
            .order('planned_at', { ascending: true })
            .limit(1000)
        if (error) showCrudToast(`Gagal memuat kalender: ${error.message}`, 'error')
        else setPlans((data ?? []) as ContentPlan[])
        setIsLoading(false)
    }, [supabase, cursor])

    useEffect(() => {
        fetchPlans()
    }, [fetchPlans])

    const days = useMemo(() => {
        const first = new Date(Date.UTC(cursor.year, cursor.month, 1))
        const offset = (first.getUTCDay() + 6) % 7 // Senin = 0
        const cells: string[] = []
        for (let i = 0; i < 42; i++) {
            const d = new Date(Date.UTC(cursor.year, cursor.month, 1 - offset + i))
            cells.push(d.toISOString().slice(0, 10))
        }
        return cells
    }, [cursor])

    const byDate = useMemo(() => {
        const map = new Map<string, ContentPlan[]>()
        for (const p of plans) {
            const { date } = jakartaParts(p.planned_at)
            map.set(date, [...(map.get(date) ?? []), p])
        }
        return map
    }, [plans])

    const currentMonth = monthKey(cursor.year, cursor.month)
    const monthPlans = plans.filter((p) => jakartaParts(p.planned_at).date.startsWith(currentMonth))
    const summary = STATUSES.map((s) => ({ status: s, count: monthPlans.filter((p) => p.status === s).length }))

    const shiftMonth = (delta: number) => {
        setIsLoading(true)
        setCursor(({ year, month }) => {
            const d = new Date(Date.UTC(year, month + delta, 1))
            return { year: d.getUTCFullYear(), month: d.getUTCMonth() }
        })
    }

    const openNew = (date: string) => setForm({ ...EMPTY_FORM, date })
    const openEdit = (p: ContentPlan) => {
        const { date, time } = jakartaParts(p.planned_at)
        setForm({ id: p.id, title: p.title, platform: p.platform, date, time, pic: p.pic ?? '', status: p.status, caption: p.caption ?? '', link: p.link ?? '' })
    }

    const save = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!form) return
        const title = form.title.trim()
        const link = form.link.trim()
        if (title.length < 3) return showCrudToast('Judul minimal 3 karakter.', 'error')
        if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date) || !/^\d{2}:\d{2}$/.test(form.time)) return showCrudToast('Tanggal/jam tidak valid.', 'error')
        if (link && !HTTPS_URL.test(link)) return showCrudToast('Tautan harus diawali https://', 'error')
        const payload = {
            title,
            platform: form.platform,
            planned_at: new Date(`${form.date}T${form.time}:00+07:00`).toISOString(),
            pic: form.pic.trim() || null,
            status: form.status,
            caption: form.caption.trim() || null,
            link: link || null,
        }
        setIsSaving(true)
        const { error } = form.id
            ? await supabase.from('content_plans').update(payload).eq('id', form.id)
            : await supabase.from('content_plans').insert(payload)
        setIsSaving(false)
        if (error) return showCrudToast(`Gagal menyimpan: ${error.message}`, 'error')
        showCrudToast(form.id ? 'Rencana konten diperbarui.' : 'Rencana konten ditambahkan.', 'success')
        setForm(null)
        fetchPlans()
    }

    const remove = async () => {
        if (!form?.id || !confirm(`Hapus rencana "${form.title}"?`)) return
        const { error } = await supabase.from('content_plans').delete().eq('id', form.id)
        if (error) return showCrudToast(`Gagal menghapus: ${error.message}`, 'error')
        showCrudToast('Rencana konten dihapus.', 'info')
        setForm(null)
        fetchPlans()
    }

    const linkPreview = form ? httpsHref(form.link) : null
    const monthLabel = new Date(Date.UTC(cursor.year, cursor.month, 1)).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-blue-600">
                        <span>SIM HIMATIFA</span>
                        <span className="text-slate-300">/</span>
                        <span className="text-slate-500">Medkominfo</span>
                    </div>
                    <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Kalender Konten</h1>
                    <p className="mt-1 text-xs text-slate-500">Rencana tayang konten media sosial & website. Klik tanggal untuk menambah rencana.</p>
                </div>
                <button
                    type="button"
                    onClick={() => openNew(today)}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500"
                >
                    <Plus className="size-4" /> Rencana Baru
                </button>
            </div>

            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                    <button type="button" aria-label="Bulan sebelumnya" onClick={() => shiftMonth(-1)} className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50">
                        <ChevronLeft className="size-4" />
                    </button>
                    <p className="min-w-36 text-center text-sm font-extrabold capitalize text-slate-900" data-testid="calendar-month">{monthLabel}</p>
                    <button type="button" aria-label="Bulan berikutnya" onClick={() => shiftMonth(1)} className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50">
                        <ChevronRight className="size-4" />
                    </button>
                    {isLoading && <Loader2 className="size-4 animate-spin text-slate-400" />}
                </div>
                <div className="flex flex-wrap gap-1.5">
                    {summary.map(({ status, count }) => (
                        <span key={status} className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${STATUS_STYLE[status].replace(' line-through', '')}`}>
                            {status}: {count}
                        </span>
                    ))}
                </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
                <div className="grid min-w-[720px] grid-cols-7 border-b border-slate-100 bg-slate-50/70">
                    {WEEKDAYS.map((d) => (
                        <div key={d} className="px-2 py-2 text-center text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            {d}
                        </div>
                    ))}
                </div>
                <div className="grid min-w-[720px] grid-cols-7">
                    {days.map((date) => {
                        const inMonth = date.startsWith(currentMonth)
                        const items = byDate.get(date) ?? []
                        return (
                            <div
                                key={date}
                                className={`group min-h-28 border-b border-r border-slate-100 p-1.5 ${inMonth ? 'bg-white' : 'bg-slate-50/60'}`}
                            >
                                <div className="mb-1 flex items-center justify-between">
                                    <span
                                        className={`grid size-6 place-items-center rounded-full text-[11px] font-bold ${
                                            date === today ? 'bg-blue-600 text-white' : inMonth ? 'text-slate-700' : 'text-slate-300'
                                        }`}
                                    >
                                        {Number(date.slice(8))}
                                    </span>
                                    <button
                                        type="button"
                                        aria-label={`Tambah rencana ${date}`}
                                        onClick={() => openNew(date)}
                                        className="rounded-md p-0.5 text-slate-300 opacity-0 transition hover:bg-blue-50 hover:text-blue-600 group-hover:opacity-100 focus:opacity-100"
                                    >
                                        <Plus className="size-3.5" />
                                    </button>
                                </div>
                                <div className="space-y-1">
                                    {items.map((p) => (
                                        <button
                                            key={p.id}
                                            type="button"
                                            onClick={() => openEdit(p)}
                                            title={`${p.title} · ${p.platform}`}
                                            className={`block w-full truncate rounded-md border px-1.5 py-1 text-left text-[10px] font-semibold transition hover:brightness-95 ${STATUS_STYLE[p.status]}`}
                                        >
                                            <span className="font-mono">{jakartaParts(p.planned_at).time}</span> {p.title}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )
                    })}
                </div>
            </div>

            {form && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs" role="dialog" aria-modal="true" aria-label="Rencana konten">
                    <form onSubmit={save} className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 text-xs shadow-xl">
                        <div className="flex items-center justify-between">
                            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                                <CalendarDays className="size-4 text-blue-600" /> {form.id ? 'Ubah Rencana Konten' : 'Rencana Konten Baru'}
                            </h2>
                            <button type="button" aria-label="Tutup" onClick={() => setForm(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                                <X className="size-4" />
                            </button>
                        </div>
                        <div>
                            <label htmlFor="plan-title" className="mb-1 block font-semibold text-slate-600">Judul konten</label>
                            <input id="plan-title" required minLength={3} maxLength={160} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600" />
                        </div>
                        <div className="grid gap-3 sm:grid-cols-3">
                            <div>
                                <label htmlFor="plan-date" className="mb-1 block font-semibold text-slate-600">Tanggal</label>
                                <input id="plan-date" type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600" />
                            </div>
                            <div>
                                <label htmlFor="plan-time" className="mb-1 block font-semibold text-slate-600">Jam (WIB)</label>
                                <input id="plan-time" type="time" required value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600" />
                            </div>
                            <div>
                                <label htmlFor="plan-platform" className="mb-1 block font-semibold text-slate-600">Platform</label>
                                <select id="plan-platform" value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 outline-none focus:border-blue-600">
                                    {PLATFORMS.map((p) => (
                                        <option key={p}>{p}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                                <label htmlFor="plan-status" className="mb-1 block font-semibold text-slate-600">Status</label>
                                <select id="plan-status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as PlanStatus })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 outline-none focus:border-blue-600">
                                    {STATUSES.map((s) => (
                                        <option key={s}>{s}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="plan-pic" className="mb-1 block font-semibold text-slate-600">PIC</label>
                                <input id="plan-pic" maxLength={120} value={form.pic} onChange={(e) => setForm({ ...form, pic: e.target.value })} placeholder="Nama staf" className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600" />
                            </div>
                        </div>
                        <div>
                            <div className="mb-1 flex justify-between">
                                <label htmlFor="plan-caption" className="font-semibold text-slate-600">Caption / catatan</label>
                                <span className="font-mono text-[10px] text-slate-400">{form.caption.length} / 2200</span>
                            </div>
                            <textarea id="plan-caption" rows={4} maxLength={2200} value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600" />
                        </div>
                        <div>
                            <label htmlFor="plan-link" className="mb-1 block font-semibold text-slate-600">Tautan (draft / hasil tayang)</label>
                            <div className="flex gap-2">
                                <input id="plan-link" type="url" maxLength={500} value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })} placeholder="https://..." className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600" />
                                {linkPreview && (
                                    <a href={linkPreview} target="_blank" rel="noopener noreferrer" aria-label="Buka tautan" className="grid place-items-center rounded-xl border border-slate-200 px-3 text-slate-500 hover:bg-slate-50">
                                        <ExternalLink className="size-3.5" />
                                    </a>
                                )}
                            </div>
                        </div>
                        <div className="flex justify-between gap-2 pt-1">
                            {form.id ? (
                                <button type="button" onClick={remove} className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 py-2 font-semibold text-rose-600 hover:bg-rose-50">
                                    <Trash2 className="size-3.5" /> Hapus
                                </button>
                            ) : (
                                <span />
                            )}
                            <button type="submit" disabled={isSaving} className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50">
                                {isSaving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />} Simpan
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    )
}

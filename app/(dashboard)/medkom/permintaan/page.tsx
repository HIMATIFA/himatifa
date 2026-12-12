'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
    CalendarPlus,
    Check,
    ClipboardList,
    ExternalLink,
    Inbox,
    Link2,
    Loader2,
    Mail,
    MessageCircle,
    RefreshCw,
    Save,
    Search,
    Trash2,
} from 'lucide-react'
import { getBrowserClient } from '@/lib/supabase/browser'
import { showCrudToast } from '@/app/utils/swal'
import { useStaffRole } from '@/components/providers/StaffRoleProvider'

type RequestStatus = 'Baru' | 'Diterima' | 'Dikerjakan' | 'Selesai' | 'Ditolak'

interface PublicationRequest {
    id: string
    ticket: string
    requester_name: string
    requester_division: string
    requester_contact: string
    request_type: string
    title: string
    brief: string
    event_date: string | null
    deadline: string
    reference_url: string | null
    status: RequestStatus
    assignee: string | null
    response_note: string | null
    result_url: string | null
    created_at: string
    updated_at: string
}

const STATUSES: RequestStatus[] = ['Baru', 'Diterima', 'Dikerjakan', 'Selesai', 'Ditolak']
const TABS: ('Aktif' | 'Semua' | RequestStatus)[] = ['Aktif', 'Semua', ...STATUSES]

const STATUS_STYLE: Record<RequestStatus, string> = {
    Baru: 'bg-blue-50 text-blue-700 border-blue-200',
    Diterima: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    Dikerjakan: 'bg-amber-50 text-amber-700 border-amber-200',
    Selesai: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Ditolak: 'bg-rose-50 text-rose-700 border-rose-200',
}

const HTTPS_URL = /^https:\/\/[^\s"<>]+$/
const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/

const TYPE_TO_PLATFORM: Record<string, string> = {
    'Poster / Feed': 'Instagram Feed',
    'Video / Reels': 'Instagram Reels',
    'Liputan Kegiatan': 'Instagram Story',
    'Rilis Berita': 'Website',
    'Publikasi Ulang': 'Instagram Story',
}

/** Kolom DATE bisa datang sebagai 'YYYY-MM-DD' atau timestamp penuh; ambil bagian tanggalnya saja. */
function toDateOnly(value: string | null): string | null {
    if (!value) return null
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(value)
    return match ? match[1] : null
}

function todayJakarta(): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
}

function formatDay(value: string | null) {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '-'
    return new Date(`${value}T00:00:00+07:00`).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}

function daysLeft(deadline: string): number {
    const ms = new Date(`${deadline}T00:00:00Z`).getTime() - new Date(`${todayJakarta()}T00:00:00Z`).getTime()
    return Math.round(ms / 86_400_000)
}

/** Kontak pemohon → tautan WhatsApp / email yang aman, atau null. */
function contactHref(contact: string): { href: string; kind: 'wa' | 'mail' } | null {
    const value = contact.trim()
    if (EMAIL.test(value)) return { href: `mailto:${value}`, kind: 'mail' }
    const digits = value.replace(/[\s\-().]/g, '')
    if (/^\+?[0-9]{8,15}$/.test(digits)) {
        const intl = digits.replace(/^\+/, '').replace(/^0/, '62')
        return { href: `https://wa.me/${intl}`, kind: 'wa' }
    }
    return null
}

export default function PermintaanPublikasiAdminPage() {
    const supabase = useMemo(() => getBrowserClient(), [])
    const role = useStaffRole()
    const canDelete = role === 'admin' || role === 'medkom'
    const [requests, setRequests] = useState<PublicationRequest[]>([])
    const [isLoading, setIsLoading] = useState(true)
    const [activeTab, setActiveTab] = useState<(typeof TABS)[number]>('Aktif')
    const [search, setSearch] = useState('')
    const [selectedId, setSelectedId] = useState<string | null>(null)
    const [draft, setDraft] = useState({ status: 'Baru' as RequestStatus, assignee: '', response_note: '', result_url: '' })
    const [isSaving, setIsSaving] = useState(false)
    const [linkCopied, setLinkCopied] = useState(false)

    const fetchRequests = useCallback(async () => {
        const { data, error } = await supabase
            .from('publication_requests')
            .select('id, ticket, requester_name, requester_division, requester_contact, request_type, title, brief, event_date, deadline, reference_url, status, assignee, response_note, result_url, created_at, updated_at')
            .order('deadline', { ascending: true })
            .limit(500)
        if (error) showCrudToast(`Gagal memuat permintaan: ${error.message}`, 'error')
        else
            setRequests(
                ((data ?? []) as PublicationRequest[]).map((r) => ({
                    ...r,
                    deadline: toDateOnly(r.deadline) ?? r.deadline,
                    event_date: toDateOnly(r.event_date),
                }))
            )
        setIsLoading(false)
    }, [supabase])

    useEffect(() => {
        fetchRequests()
    }, [fetchRequests])

    const counts = useMemo(() => {
        const result: Record<string, number> = { Semua: requests.length, Aktif: 0 }
        for (const r of requests) {
            result[r.status] = (result[r.status] ?? 0) + 1
            if (r.status !== 'Selesai' && r.status !== 'Ditolak') result.Aktif += 1
        }
        return result
    }, [requests])

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase()
        return requests.filter((r) => {
            if (activeTab === 'Aktif' && (r.status === 'Selesai' || r.status === 'Ditolak')) return false
            if (activeTab !== 'Aktif' && activeTab !== 'Semua' && r.status !== activeTab) return false
            if (!q) return true
            return [r.ticket, r.title, r.requester_name, r.requester_division, r.request_type, r.brief].some((v) => v.toLowerCase().includes(q))
        })
    }, [requests, activeTab, search])

    const selected = requests.find((r) => r.id === selectedId) ?? null

    const openRequest = (r: PublicationRequest) => {
        setSelectedId(r.id)
        setDraft({ status: r.status, assignee: r.assignee ?? '', response_note: r.response_note ?? '', result_url: r.result_url ?? '' })
    }

    const saveFollowUp = async () => {
        if (!selected) return
        const resultUrl = draft.result_url.trim()
        if (resultUrl && !HTTPS_URL.test(resultUrl)) {
            showCrudToast('Tautan hasil harus diawali https://', 'error')
            return
        }
        setIsSaving(true)
        const patch = {
            status: draft.status,
            assignee: draft.assignee.trim() || null,
            response_note: draft.response_note.trim() || null,
            result_url: resultUrl || null,
        }
        const { error } = await supabase.from('publication_requests').update(patch).eq('id', selected.id)
        setIsSaving(false)
        if (error) {
            showCrudToast(`Gagal menyimpan: ${error.message}`, 'error')
            return
        }
        setRequests((prev) => prev.map((r) => (r.id === selected.id ? { ...r, ...patch } : r)))
        showCrudToast(`Permintaan ${selected.ticket} diperbarui (${draft.status}).`, 'success')
    }

    const scheduleInCalendar = async () => {
        if (!selected) return
        const plannedAt = new Date(`${selected.deadline}T09:00:00+07:00`)
        if (Number.isNaN(plannedAt.getTime())) {
            showCrudToast('Tanggal tenggat tidak valid, jadwalkan manual di Kalender Konten.', 'error')
            return
        }
        const { error } = await supabase.from('content_plans').insert({
            title: selected.title.slice(0, 160),
            platform: TYPE_TO_PLATFORM[selected.request_type] ?? 'Lainnya',
            planned_at: plannedAt.toISOString(),
            pic: draft.assignee.trim() || null,
            status: 'Produksi',
            request_id: selected.id,
        })
        if (error) {
            showCrudToast(`Gagal menambahkan ke kalender: ${error.message}`, 'error')
            return
        }
        showCrudToast('Ditambahkan ke Kalender Konten pada tanggal tenggat.', 'success')
    }

    const deleteRequest = async () => {
        if (!selected || !confirm(`Hapus permanen permintaan ${selected.ticket}?`)) return
        const { error } = await supabase.from('publication_requests').delete().eq('id', selected.id)
        if (error) {
            showCrudToast(`Gagal menghapus: ${error.message}`, 'error')
            return
        }
        setRequests((prev) => prev.filter((r) => r.id !== selected.id))
        setSelectedId(null)
        showCrudToast('Permintaan dihapus.', 'info')
    }

    const copyFormLink = async () => {
        try {
            await navigator.clipboard.writeText(`${window.location.origin}/permintaan-publikasi`)
            setLinkCopied(true)
            setTimeout(() => setLinkCopied(false), 2000)
        } catch {
            showCrudToast('Tidak bisa menyalin. Tautan: /permintaan-publikasi', 'info')
        }
    }

    const contact = selected ? contactHref(selected.requester_contact) : null

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-blue-600">
                        <span>SIM HIMATIFA</span>
                        <span className="text-slate-300">/</span>
                        <span className="text-slate-500">Medkominfo</span>
                    </div>
                    <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Permintaan Publikasi</h1>
                    <p className="mt-1 text-xs text-slate-500">
                        Antrean pengajuan poster, video, liputan, dan rilis dari departemen/kepanitiaan, urut tenggat terdekat.
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={copyFormLink}
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                        {linkCopied ? <Check className="size-4 text-emerald-600" /> : <Link2 className="size-4 text-slate-500" />}
                        {linkCopied ? 'Tautan disalin' : 'Salin tautan formulir'}
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setIsLoading(true)
                            fetchRequests()
                        }}
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                        <RefreshCw className={`size-4 text-slate-500 ${isLoading ? 'animate-spin' : ''}`} /> Muat ulang
                    </button>
                </div>
            </div>

            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-center gap-1 overflow-x-auto">
                    {TABS.map((tab) => (
                        <button
                            key={tab}
                            type="button"
                            onClick={() => setActiveTab(tab)}
                            className={`flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                                activeTab === tab ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                            }`}
                        >
                            {tab}
                            <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${activeTab === tab ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-500'}`}>
                                {counts[tab] ?? 0}
                            </span>
                        </button>
                    ))}
                </div>
                <div className="relative lg:w-72">
                    <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                    <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Cari tiket, judul, pemohon..."
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-blue-500 focus:bg-white"
                    />
                </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                    {isLoading ? (
                        <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-500">
                            <Loader2 className="size-4 animate-spin" /> Memuat permintaan...
                        </div>
                    ) : filtered.length === 0 ? (
                        <div className="py-16 text-center text-xs text-slate-400">
                            <Inbox className="mx-auto mb-2 size-8 text-slate-300" /> Tidak ada permintaan.
                        </div>
                    ) : (
                        <ul className="max-h-[70vh] divide-y divide-slate-100 overflow-y-auto">
                            {filtered.map((r) => {
                                const left = daysLeft(r.deadline)
                                const active = r.status !== 'Selesai' && r.status !== 'Ditolak'
                                return (
                                    <li key={r.id}>
                                        <button
                                            type="button"
                                            onClick={() => openRequest(r)}
                                            className={`w-full px-4 py-3 text-left transition hover:bg-slate-50 ${selectedId === r.id ? 'bg-blue-50/60' : ''}`}
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <p className={`truncate text-xs ${r.status === 'Baru' ? 'font-extrabold text-slate-900' : 'font-semibold text-slate-700'}`}>
                                                    {r.title}
                                                </p>
                                                <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${STATUS_STYLE[r.status]}`}>{r.status}</span>
                                            </div>
                                            <p className="mt-1 text-[11px] text-slate-500">
                                                <span className="font-mono font-bold text-slate-600">{r.ticket}</span> · {r.request_type} · {r.requester_division}
                                            </p>
                                            <p className={`mt-1 text-[10px] font-semibold ${active && left <= 2 ? 'text-rose-600' : 'text-slate-400'}`}>
                                                Tenggat {formatDay(r.deadline)}
                                                {active && (left < 0 ? ` · lewat ${-left} hari` : left === 0 ? ' · hari ini' : ` · ${left} hari lagi`)}
                                            </p>
                                        </button>
                                    </li>
                                )
                            })}
                        </ul>
                    )}
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                    {!selected ? (
                        <div className="flex h-full min-h-60 flex-col items-center justify-center text-center text-xs text-slate-400">
                            <ClipboardList className="mb-2 size-8 text-slate-300" /> Pilih permintaan untuk melihat brief.
                        </div>
                    ) : (
                        <div className="space-y-4 text-xs">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <p className="font-mono text-[11px] font-bold text-blue-600">{selected.ticket}</p>
                                    <h2 className="text-base font-bold text-slate-900">{selected.title}</h2>
                                    <p className="text-slate-500">
                                        {selected.request_type} · {selected.requester_name} ({selected.requester_division})
                                    </p>
                                </div>
                                <span className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${STATUS_STYLE[selected.status]}`}>{selected.status}</span>
                            </div>

                            <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3 sm:grid-cols-3">
                                <div>
                                    <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Tenggat tayang</dt>
                                    <dd className="font-semibold text-slate-800">{formatDay(selected.deadline)}</dd>
                                </div>
                                <div>
                                    <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Tanggal kegiatan</dt>
                                    <dd className="font-semibold text-slate-800">{formatDay(selected.event_date)}</dd>
                                </div>
                                <div>
                                    <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Kontak</dt>
                                    <dd className="break-all font-semibold text-slate-800">{selected.requester_contact}</dd>
                                </div>
                            </dl>

                            <p className="whitespace-pre-wrap break-words rounded-xl border border-slate-100 bg-white p-4 leading-relaxed text-slate-700">
                                {selected.brief}
                            </p>

                            <div className="flex flex-wrap gap-2">
                                {contact && (
                                    <a
                                        href={contact.href}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 font-semibold text-white hover:bg-blue-500"
                                    >
                                        {contact.kind === 'wa' ? <MessageCircle className="size-3.5" /> : <Mail className="size-3.5" />}
                                        Hubungi pemohon
                                    </a>
                                )}
                                {selected.reference_url && HTTPS_URL.test(selected.reference_url) && (
                                    <a
                                        href={selected.reference_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                                    >
                                        <ExternalLink className="size-3.5" /> Folder materi
                                    </a>
                                )}
                                <button
                                    type="button"
                                    onClick={scheduleInCalendar}
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 px-3.5 py-2 font-semibold text-indigo-700 hover:bg-indigo-50"
                                >
                                    <CalendarPlus className="size-3.5" /> Jadwalkan di kalender
                                </button>
                            </div>

                            <div className="space-y-3 border-t border-slate-100 pt-4">
                                <p className="font-bold text-slate-800">Tindak lanjut</p>
                                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Status permintaan">
                                    {STATUSES.map((s) => (
                                        <button
                                            key={s}
                                            type="button"
                                            role="radio"
                                            aria-checked={draft.status === s}
                                            onClick={() => setDraft((d) => ({ ...d, status: s }))}
                                            className={`rounded-lg border px-3 py-1.5 text-[11px] font-bold transition ${
                                                draft.status === s ? STATUS_STYLE[s] + ' ring-2 ring-offset-1 ring-slate-200' : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                                            }`}
                                        >
                                            {s}
                                        </button>
                                    ))}
                                </div>
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div>
                                        <label htmlFor="req-assignee" className="mb-1 block font-semibold text-slate-600">Penanggung jawab</label>
                                        <input
                                            id="req-assignee"
                                            maxLength={120}
                                            value={draft.assignee}
                                            onChange={(e) => setDraft((d) => ({ ...d, assignee: e.target.value }))}
                                            placeholder="Nama staf"
                                            className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="req-result" className="mb-1 block font-semibold text-slate-600">Tautan hasil</label>
                                        <input
                                            id="req-result"
                                            type="url"
                                            maxLength={500}
                                            value={draft.result_url}
                                            onChange={(e) => setDraft((d) => ({ ...d, result_url: e.target.value }))}
                                            placeholder="https://instagram.com/p/..."
                                            className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label htmlFor="req-note" className="mb-1 block font-semibold text-slate-600">
                                        Catatan untuk pemohon <span className="font-normal text-slate-400">(tampil saat tiket dilacak)</span>
                                    </label>
                                    <textarea
                                        id="req-note"
                                        rows={3}
                                        maxLength={1000}
                                        value={draft.response_note}
                                        onChange={(e) => setDraft((d) => ({ ...d, response_note: e.target.value }))}
                                        placeholder="Contoh: Draft poster dikirim H-2 via WhatsApp untuk dicek."
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600"
                                    />
                                </div>
                                <div className="flex flex-wrap justify-between gap-2">
                                    <button
                                        type="button"
                                        disabled={isSaving}
                                        onClick={saveFollowUp}
                                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                                    >
                                        {isSaving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />} Simpan tindak lanjut
                                    </button>
                                    {canDelete && (
                                        <button
                                            type="button"
                                            onClick={deleteRequest}
                                            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 py-2 font-semibold text-rose-600 hover:bg-rose-50"
                                        >
                                            <Trash2 className="size-3.5" /> Hapus
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}

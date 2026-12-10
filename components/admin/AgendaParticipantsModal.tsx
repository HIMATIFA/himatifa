'use client'

import { useEffect, useMemo, useState } from 'react'
import { Download, Loader2, MessageCircle, Search, Trash2, Users, X } from 'lucide-react'
import { getBrowserClient } from '@/lib/supabase/browser'
import { downloadCsv, todayStamp } from '@/lib/client/csv'
import { showCrudToast } from '@/app/utils/swal'
import { friendlyDbError } from '@/lib/security/db-errors'

interface Registration {
    id: string
    full_name: string
    nim: string
    whatsapp: string
    created_at: string
}

interface Props {
    agenda: { id: string; title: string; registration_quota?: number | null }
    onClose: () => void
    onChanged?: () => void
}

/** Nomor WhatsApp → tautan wa.me (08xx → 628xx). */
function waLink(phone: string) {
    const digits = phone.replace(/\D/g, '')
    const intl = digits.startsWith('0') ? `62${digits.slice(1)}` : digits
    return `https://wa.me/${intl}`
}

export function AgendaParticipantsModal({ agenda, onClose, onChanged }: Props) {
    const supabase = useMemo(() => getBrowserClient(), [])
    const [rows, setRows] = useState<Registration[]>([])
    const [isLoading, setIsLoading] = useState(true)
    const [loadError, setLoadError] = useState<string | null>(null)
    const [query, setQuery] = useState('')
    const [deletingId, setDeletingId] = useState<string | null>(null)

    useEffect(() => {
        const run = async () => {
            const { data, error } = await supabase
                .from('event_registrations')
                .select('id, full_name, nim, whatsapp, created_at')
                .eq('agenda_id', agenda.id)
                .order('created_at', { ascending: true })
            if (error) {
                setLoadError(friendlyDbError(error, 'Gagal memuat daftar peserta.'))
            } else {
                setLoadError(null)
                setRows((data as Registration[]) ?? [])
            }
            setIsLoading(false)
        }
        run()
    }, [supabase, agenda.id])

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [onClose])

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase()
        if (!q) return rows
        return rows.filter((r) => r.full_name.toLowerCase().includes(q) || r.nim.toLowerCase().includes(q) || r.whatsapp.includes(q))
    }, [rows, query])

    const handleExport = () => {
        const header = ['No', 'Nama Lengkap', 'NIM', 'WhatsApp', 'Waktu Daftar']
        const body = rows.map((r, i) => [
            i + 1,
            r.full_name,
            r.nim,
            r.whatsapp,
            new Date(r.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }),
        ])
        downloadCsv(`peserta-${agenda.title}-${todayStamp()}.csv`, [header, ...body])
    }

    const handleDelete = async (row: Registration) => {
        if (!confirm(`Hapus pendaftaran ${row.full_name} (${row.nim})?`)) return
        setDeletingId(row.id)
        const { error } = await supabase.from('event_registrations').delete().eq('id', row.id)
        setDeletingId(null)
        if (error) {
            showCrudToast(friendlyDbError(error, 'Gagal menghapus peserta.'), 'error')
            return
        }
        setRows((prev) => prev.filter((r) => r.id !== row.id))
        showCrudToast('Pendaftaran peserta dihapus.', 'success')
        onChanged?.()
    }

    const quota = agenda.registration_quota ?? null

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="peserta-title">
            <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs" onClick={onClose} />
            <div className="relative z-10 flex max-h-[88vh] w-full max-w-3xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
                <div className="flex items-start justify-between gap-4 border-b border-slate-100 p-5 sm:p-6">
                    <div>
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-blue-600">Peserta Terdaftar</p>
                        <h2 id="peserta-title" className="mt-1 text-lg font-bold text-slate-900">{agenda.title}</h2>
                        <p className="mt-1 text-xs text-slate-500">
                            {rows.length} pendaftar{quota ? ` dari kuota ${quota}` : ' (tanpa batas kuota)'} · data pribadi, hanya untuk panitia.
                        </p>
                    </div>
                    <button onClick={onClose} aria-label="Tutup" className="grid size-8 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer">
                        <X className="size-4" />
                    </button>
                </div>

                <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                    <div className="relative w-full sm:max-w-xs">
                        <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Cari nama / NIM / WA..."
                            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-8 pr-3 text-xs font-medium outline-none focus:border-blue-600 focus:bg-white"
                        />
                    </div>
                    <button
                        type="button"
                        onClick={handleExport}
                        disabled={!rows.length}
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                    >
                        <Download className="size-3.5" /> Ekspor CSV
                    </button>
                </div>

                <div className="overflow-y-auto p-4 sm:px-6">
                    {isLoading ? (
                        <div className="flex items-center justify-center gap-2 py-12 text-xs font-semibold text-slate-500">
                            <Loader2 className="size-4 animate-spin" /> Memuat peserta...
                        </div>
                    ) : loadError ? (
                        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">{loadError}</p>
                    ) : filtered.length === 0 ? (
                        <div className="flex flex-col items-center py-12 text-center text-slate-500">
                            <Users className="mb-2 size-7 text-slate-300" />
                            <p className="text-xs font-semibold">{rows.length ? 'Tidak ada peserta yang cocok.' : 'Belum ada peserta yang mendaftar.'}</p>
                        </div>
                    ) : (
                        <table className="w-full text-left text-xs">
                            <thead className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                <tr>
                                    <th className="py-2 pr-2">#</th>
                                    <th className="py-2 pr-2">Nama</th>
                                    <th className="py-2 pr-2">NIM</th>
                                    <th className="py-2 pr-2">WhatsApp</th>
                                    <th className="py-2 pr-2">Daftar</th>
                                    <th className="py-2" />
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {filtered.map((r) => (
                                    <tr key={r.id}>
                                        <td className="py-2.5 pr-2 text-slate-400">{rows.indexOf(r) + 1}</td>
                                        <td className="py-2.5 pr-2 font-semibold text-slate-900">{r.full_name}</td>
                                        <td className="py-2.5 pr-2 font-mono text-slate-700">{r.nim}</td>
                                        <td className="py-2.5 pr-2">
                                            <a href={waLink(r.whatsapp)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-mono text-emerald-700 hover:underline">
                                                <MessageCircle className="size-3" /> {r.whatsapp}
                                            </a>
                                        </td>
                                        <td className="py-2.5 pr-2 text-slate-500">
                                            {new Date(r.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                                        </td>
                                        <td className="py-2.5 text-right">
                                            <button
                                                type="button"
                                                onClick={() => handleDelete(r)}
                                                disabled={deletingId === r.id}
                                                title="Hapus pendaftaran"
                                                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 cursor-pointer"
                                            >
                                                {deletingId === r.id ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
        </div>
    )
}

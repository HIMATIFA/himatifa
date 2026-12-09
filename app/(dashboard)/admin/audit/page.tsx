'use client'

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, History, Loader2, RefreshCw } from 'lucide-react'
import { getBrowserClient } from '@/lib/supabase/browser'
import { showCrudToast } from '@/app/utils/swal'

type AuditAction = 'INSERT' | 'UPDATE' | 'DELETE'

interface AuditEntry {
    id: number
    occurred_at: string
    actor_id: string | null
    actor_role: string | null
    api_role: string | null
    action: AuditAction
    table_name: string
    record_id: string | null
    changed_fields: string[] | null
    old_data: Record<string, unknown> | null
    new_data: Record<string, unknown> | null
}

const PAGE_SIZE = 50

const TABLES = [
    'profiles', 'berita', 'agenda', 'events', 'bph_members', 'aspirasi', 'contact_messages', 'site_settings',
    'kas_transactions', 'lpj_submissions', 'notulensi_rapat', 'surat_archives', 'presensi_sessions',
    'presensi_entries', 'ekraf_products', 'ekraf_orders',
]

const ACTION_STYLE: Record<AuditAction, string> = {
    INSERT: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    UPDATE: 'bg-blue-50 text-blue-700 border-blue-200',
    DELETE: 'bg-rose-50 text-rose-700 border-rose-200',
}

function describeActor(entry: AuditEntry, names: Record<string, string>) {
    if (entry.actor_id) return names[entry.actor_id] ?? `${entry.actor_id.slice(0, 8)}…`
    if (entry.api_role === 'service_role') return 'Server (layanan publik)'
    if (entry.api_role === 'anon') return 'Pengunjung (anon)'
    return 'Sistem / migrasi'
}

function formatValue(value: unknown) {
    if (value === null || value === undefined) return '∅'
    if (typeof value === 'string') return value.length > 300 ? `${value.slice(0, 300)}…` : value
    return JSON.stringify(value)
}

export default function AuditLogPage() {
    const supabase = useMemo(() => getBrowserClient(), [])
    const [entries, setEntries] = useState<AuditEntry[]>([])
    const [total, setTotal] = useState(0)
    const [page, setPage] = useState(0)
    const [tableFilter, setTableFilter] = useState('')
    const [actionFilter, setActionFilter] = useState('')
    const [recordFilter, setRecordFilter] = useState('')
    const [isLoading, setIsLoading] = useState(true)
    const [expanded, setExpanded] = useState<number | null>(null)
    const [actorNames, setActorNames] = useState<Record<string, string>>({})

    const fetchEntries = useCallback(async () => {
        setIsLoading(true)
        let query = supabase
            .from('audit_log')
            .select('id, occurred_at, actor_id, actor_role, api_role, action, table_name, record_id, changed_fields, old_data, new_data', {
                count: 'exact',
            })
            .order('occurred_at', { ascending: false })
            .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)
        if (tableFilter) query = query.eq('table_name', tableFilter)
        if (actionFilter) query = query.eq('action', actionFilter)
        if (recordFilter.trim()) query = query.eq('record_id', recordFilter.trim())

        const { data, error, count } = await query
        if (error) {
            showCrudToast(`Gagal memuat audit log: ${error.message}`, 'error')
            setIsLoading(false)
            return
        }
        const rows = (data ?? []) as AuditEntry[]
        setEntries(rows)
        setTotal(count ?? 0)
        setIsLoading(false)

        const unknownIds = [...new Set(rows.map((r) => r.actor_id).filter((id): id is string => Boolean(id)))]
        if (unknownIds.length) {
            const { data: profiles } = await supabase.from('profiles').select('id, full_name, role').in('id', unknownIds)
            setActorNames((prev) => {
                const next = { ...prev }
                for (const p of profiles ?? []) next[p.id] = `${p.full_name || 'Tanpa nama'} (${p.role})`
                return next
            })
        }
    }, [supabase, page, tableFilter, actionFilter, recordFilter])

    useEffect(() => {
        fetchEntries()
    }, [fetchEntries])

    const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-blue-600">
                        <span>SIM HIMATIFA</span>
                        <span className="text-slate-300">/</span>
                        <span className="text-slate-500">Audit Log</span>
                    </div>
                    <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
                        <History className="size-6 text-slate-400" /> Audit Log
                    </h1>
                    <p className="mt-1 text-xs text-slate-500">
                        Jejak perubahan data (append-only, dicatat otomatis oleh database &amp; tidak dapat diubah dari aplikasi).
                    </p>
                </div>
                <button
                    type="button"
                    onClick={fetchEntries}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                    <RefreshCw className={`size-4 text-slate-500 ${isLoading ? 'animate-spin' : ''}`} /> Muat ulang
                </button>
            </div>

            <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs sm:grid-cols-3">
                <select
                    value={tableFilter}
                    onChange={(e) => {
                        setPage(0)
                        setTableFilter(e.target.value)
                    }}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-blue-500"
                    aria-label="Filter tabel"
                >
                    <option value="">Semua tabel</option>
                    {TABLES.map((t) => (
                        <option key={t} value={t}>
                            {t}
                        </option>
                    ))}
                </select>
                <select
                    value={actionFilter}
                    onChange={(e) => {
                        setPage(0)
                        setActionFilter(e.target.value)
                    }}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-blue-500"
                    aria-label="Filter aksi"
                >
                    <option value="">Semua aksi</option>
                    <option value="INSERT">INSERT</option>
                    <option value="UPDATE">UPDATE</option>
                    <option value="DELETE">DELETE</option>
                </select>
                <input
                    value={recordFilter}
                    onChange={(e) => {
                        setPage(0)
                        setRecordFilter(e.target.value)
                    }}
                    placeholder="ID record (persis)"
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs outline-none focus:border-blue-500"
                />
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
                <table className="w-full min-w-[760px] text-left text-xs">
                    <thead className="border-b border-slate-100 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                        <tr>
                            <th className="px-4 py-3">Waktu</th>
                            <th className="px-4 py-3">Pelaku</th>
                            <th className="px-4 py-3">Aksi</th>
                            <th className="px-4 py-3">Tabel</th>
                            <th className="px-4 py-3">Record</th>
                            <th className="px-4 py-3">Field berubah</th>
                            <th className="px-4 py-3" />
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {isLoading ? (
                            <tr>
                                <td colSpan={7} className="py-14 text-center text-slate-500">
                                    <Loader2 className="mx-auto mb-2 size-5 animate-spin" /> Memuat audit log...
                                </td>
                            </tr>
                        ) : entries.length === 0 ? (
                            <tr>
                                <td colSpan={7} className="py-14 text-center text-slate-400">
                                    Belum ada catatan.
                                </td>
                            </tr>
                        ) : (
                            entries.map((entry) => {
                                const isOpen = expanded === entry.id
                                const fields =
                                    entry.action === 'UPDATE'
                                        ? entry.changed_fields ?? []
                                        : Object.keys((entry.action === 'INSERT' ? entry.new_data : entry.old_data) ?? {})
                                return (
                                    <Fragment key={entry.id}>
                                        <tr className="align-top hover:bg-slate-50/60">
                                            <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                                                {new Date(entry.occurred_at).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'medium' })}
                                            </td>
                                            <td className="px-4 py-3 text-slate-700">{describeActor(entry, actorNames)}</td>
                                            <td className="px-4 py-3">
                                                <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${ACTION_STYLE[entry.action]}`}>{entry.action}</span>
                                            </td>
                                            <td className="px-4 py-3 font-mono text-slate-700">{entry.table_name}</td>
                                            <td className="max-w-40 truncate px-4 py-3 font-mono text-[11px] text-slate-500" title={entry.record_id ?? ''}>
                                                {entry.record_id ?? '-'}
                                            </td>
                                            <td className="px-4 py-3 text-slate-500">
                                                {entry.action === 'UPDATE' ? (entry.changed_fields ?? []).join(', ') || '-' : `${fields.length} kolom`}
                                            </td>
                                            <td className="px-4 py-3 text-right">
                                                <button
                                                    type="button"
                                                    onClick={() => setExpanded(isOpen ? null : entry.id)}
                                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                                                >
                                                    Detail <ChevronDown className={`size-3 transition ${isOpen ? 'rotate-180' : ''}`} />
                                                </button>
                                            </td>
                                        </tr>
                                        {isOpen && (
                                            <tr className="bg-slate-50/70">
                                                <td colSpan={7} className="px-4 py-3">
                                                    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                                                        <table className="w-full text-[11px]">
                                                            <thead className="bg-slate-50 text-slate-500">
                                                                <tr>
                                                                    <th className="px-3 py-2 text-left">Kolom</th>
                                                                    <th className="px-3 py-2 text-left">Sebelum</th>
                                                                    <th className="px-3 py-2 text-left">Sesudah</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody className="divide-y divide-slate-100 font-mono">
                                                                {fields.map((field) => (
                                                                    <tr key={field}>
                                                                        <td className="px-3 py-1.5 font-semibold text-slate-700">{field}</td>
                                                                        <td className="break-all px-3 py-1.5 text-rose-700">{formatValue(entry.old_data?.[field])}</td>
                                                                        <td className="break-all px-3 py-1.5 text-emerald-700">{formatValue(entry.new_data?.[field])}</td>
                                                                    </tr>
                                                                ))}
                                                            </tbody>
                                                        </table>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </Fragment>
                                )
                            })
                        )}
                    </tbody>
                </table>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500">
                <span>
                    {total.toLocaleString('id-ID')} catatan · halaman {page + 1} dari {pageCount}
                </span>
                <div className="flex gap-2">
                    <button
                        type="button"
                        disabled={page === 0 || isLoading}
                        onClick={() => setPage((p) => Math.max(0, p - 1))}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
                    >
                        <ChevronLeft className="size-3.5" /> Sebelumnya
                    </button>
                    <button
                        type="button"
                        disabled={page + 1 >= pageCount || isLoading}
                        onClick={() => setPage((p) => p + 1)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
                    >
                        Berikutnya <ChevronRight className="size-3.5" />
                    </button>
                </div>
            </div>
        </div>
    )
}

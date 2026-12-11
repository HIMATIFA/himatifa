'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Archive, Ban, CheckCircle2, Inbox, Loader2, Mail, RefreshCw, Search, Trash2 } from 'lucide-react'
import { getBrowserClient } from '@/lib/supabase/browser'
import { showCrudToast } from '@/app/utils/swal'

type MessageStatus = 'Baru' | 'Dibaca' | 'Selesai' | 'Spam'

interface ContactMessage {
    id: string
    name: string
    institution: string | null
    email: string
    category: string | null
    message: string
    status: MessageStatus
    handled_at: string | null
    created_at: string
}

const TABS: ('Semua' | MessageStatus)[] = ['Semua', 'Baru', 'Dibaca', 'Selesai', 'Spam']

const STATUS_STYLE: Record<MessageStatus, string> = {
    Baru: 'bg-blue-50 text-blue-700 border-blue-200',
    Dibaca: 'bg-slate-100 text-slate-600 border-slate-200',
    Selesai: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Spam: 'bg-rose-50 text-rose-700 border-rose-200',
}

const EMAIL_PATTERN = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/

function formatDate(value: string) {
    return new Date(value).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
}

export default function PesanKontakPage() {
    const supabase = useMemo(() => getBrowserClient(), [])
    const [messages, setMessages] = useState<ContactMessage[]>([])
    const [isLoading, setIsLoading] = useState(true)
    const [activeTab, setActiveTab] = useState<(typeof TABS)[number]>('Semua')
    const [search, setSearch] = useState('')
    const [selectedId, setSelectedId] = useState<string | null>(null)
    const [busyId, setBusyId] = useState<string | null>(null)

    const fetchMessages = useCallback(async () => {
        setIsLoading(true)
        const { data, error } = await supabase
            .from('contact_messages')
            .select('id, name, institution, email, category, message, status, handled_at, created_at')
            .order('created_at', { ascending: false })
            .limit(500)
        if (error) {
            showCrudToast(`Gagal memuat pesan: ${error.message}`, 'error')
        } else {
            setMessages((data ?? []) as ContactMessage[])
        }
        setIsLoading(false)
    }, [supabase])

    useEffect(() => {
        fetchMessages()
    }, [fetchMessages])

    const counts = useMemo(() => {
        const result: Record<string, number> = { Semua: messages.length }
        for (const m of messages) result[m.status] = (result[m.status] ?? 0) + 1
        return result
    }, [messages])

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase()
        return messages.filter((m) => {
            if (activeTab !== 'Semua' && m.status !== activeTab) return false
            if (!q) return true
            return [m.name, m.email, m.institution ?? '', m.category ?? '', m.message].some((v) => v.toLowerCase().includes(q))
        })
    }, [messages, activeTab, search])

    const selected = messages.find((m) => m.id === selectedId) ?? null

    const updateStatus = async (message: ContactMessage, status: MessageStatus, silent = false) => {
        setBusyId(message.id)
        const { data: auth } = await supabase.auth.getUser()
        const { error } = await supabase
            .from('contact_messages')
            .update({
                status,
                handled_at: status === 'Baru' ? null : new Date().toISOString(),
                handled_by: status === 'Baru' ? null : auth.user?.id ?? null,
            })
            .eq('id', message.id)
        setBusyId(null)
        if (error) {
            showCrudToast(`Gagal memperbarui status: ${error.message}`, 'error')
            return
        }
        setMessages((prev) => prev.map((m) => (m.id === message.id ? { ...m, status } : m)))
        if (!silent) showCrudToast(`Pesan dari ${message.name} ditandai "${status}".`, 'success')
    }

    const openMessage = (message: ContactMessage) => {
        setSelectedId(message.id)
        if (message.status === 'Baru') updateStatus(message, 'Dibaca', true)
    }

    const deleteMessage = async (message: ContactMessage) => {
        if (!confirm(`Hapus permanen pesan dari "${message.name}"?`)) return
        setBusyId(message.id)
        const { error } = await supabase.from('contact_messages').delete().eq('id', message.id)
        setBusyId(null)
        if (error) {
            showCrudToast(`Gagal menghapus pesan: ${error.message}`, 'error')
            return
        }
        setMessages((prev) => prev.filter((m) => m.id !== message.id))
        setSelectedId(null)
        showCrudToast('Pesan dihapus.', 'info')
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-blue-600">
                        <span>SIM HIMATIFA</span>
                        <span className="text-slate-300">/</span>
                        <span className="text-slate-500">Pesan Kontak</span>
                    </div>
                    <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Inbox Pesan Kontak</h1>
                    <p className="mt-1 text-xs text-slate-500">Pesan dari formulir halaman Kontak. Hanya dapat diakses Admin.</p>
                </div>
                <button
                    type="button"
                    onClick={fetchMessages}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                    <RefreshCw className={`size-4 text-slate-500 ${isLoading ? 'animate-spin' : ''}`} /> Muat ulang
                </button>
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
                        placeholder="Cari nama, email, isi pesan..."
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-blue-500 focus:bg-white"
                    />
                </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                    {isLoading ? (
                        <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-500">
                            <Loader2 className="size-4 animate-spin" /> Memuat pesan...
                        </div>
                    ) : filtered.length === 0 ? (
                        <div className="py-16 text-center text-xs text-slate-400">
                            <Inbox className="mx-auto mb-2 size-8 text-slate-300" /> Tidak ada pesan.
                        </div>
                    ) : (
                        <ul className="max-h-[70vh] divide-y divide-slate-100 overflow-y-auto">
                            {filtered.map((m) => (
                                <li key={m.id}>
                                    <button
                                        type="button"
                                        onClick={() => openMessage(m)}
                                        className={`w-full px-4 py-3 text-left transition hover:bg-slate-50 ${selectedId === m.id ? 'bg-blue-50/60' : ''}`}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <p className={`truncate text-xs ${m.status === 'Baru' ? 'font-extrabold text-slate-900' : 'font-semibold text-slate-700'}`}>
                                                {m.name}
                                                {m.institution && <span className="font-medium text-slate-400"> · {m.institution}</span>}
                                            </p>
                                            <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${STATUS_STYLE[m.status]}`}>{m.status}</span>
                                        </div>
                                        <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">{m.message}</p>
                                        <p className="mt-1 text-[10px] text-slate-400">
                                            {m.category ?? 'Umum'} · {formatDate(m.created_at)}
                                        </p>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                    {!selected ? (
                        <div className="flex h-full min-h-60 flex-col items-center justify-center text-center text-xs text-slate-400">
                            <Mail className="mb-2 size-8 text-slate-300" /> Pilih pesan untuk melihat detail.
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <h2 className="text-base font-bold text-slate-900">{selected.name}</h2>
                                    <p className="text-xs text-slate-500">
                                        {selected.institution ?? 'Perorangan'} · {selected.category ?? 'Umum'}
                                    </p>
                                    <p className="mt-0.5 text-[11px] text-slate-400">{formatDate(selected.created_at)}</p>
                                </div>
                                <span className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${STATUS_STYLE[selected.status]}`}>{selected.status}</span>
                            </div>

                            <p className="whitespace-pre-wrap break-words rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700">
                                {selected.message}
                            </p>

                            <div className="flex flex-wrap gap-2">
                                {EMAIL_PATTERN.test(selected.email) && (
                                    <a
                                        href={`mailto:${selected.email}?subject=${encodeURIComponent('Balasan dari HIMATIFA UMSURA')}`}
                                        className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                                    >
                                        <Mail className="size-3.5" /> Balas ke {selected.email}
                                    </a>
                                )}
                                <button
                                    type="button"
                                    disabled={busyId === selected.id}
                                    onClick={() => updateStatus(selected, 'Selesai')}
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                                >
                                    <CheckCircle2 className="size-3.5" /> Tandai selesai
                                </button>
                                <button
                                    type="button"
                                    disabled={busyId === selected.id}
                                    onClick={() => updateStatus(selected, 'Baru')}
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                                >
                                    <Archive className="size-3.5" /> Tandai belum dibaca
                                </button>
                                <button
                                    type="button"
                                    disabled={busyId === selected.id}
                                    onClick={() => updateStatus(selected, 'Spam')}
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 px-3.5 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-50"
                                >
                                    <Ban className="size-3.5" /> Spam
                                </button>
                                <button
                                    type="button"
                                    disabled={busyId === selected.id}
                                    onClick={() => deleteMessage(selected)}
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                                >
                                    <Trash2 className="size-3.5" /> Hapus
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}

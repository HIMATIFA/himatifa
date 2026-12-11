'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
    UploadCloud,
    Trash2,
    Search,
    Image as ImageIcon,
    FileText,
    Copy,
    HardDrive,
    ChevronRight,
    Check,
    ExternalLink,
    Loader2,
    AlertTriangle,
} from 'lucide-react'
import { getBrowserClient } from '@/lib/supabase/browser'
import { showCrudToast } from '@/app/utils/swal'
import { friendlyDbError } from '@/lib/security/db-errors'

const BUCKET = 'media'
const MAX_BYTES = 5 * 1024 * 1024
/** Sama dengan allowed_mime_types bucket (migration 0500). SVG sengaja ditolak. */
const ALLOWED: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'application/pdf': 'pdf',
}

type Kind = 'Gambar' | 'Dokumen'
type TabKey = 'semua' | 'gambar' | 'dokumen'

interface MediaFile {
    name: string
    size: number
    mimetype: string
    createdAt: string | null
    kind: Kind
    url: string
}

function formatBytes(bytes: number) {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** Nama file aman & unik: 1765350000000-poster-makrab.jpg */
function safeObjectName(file: File, ext: string) {
    const base = file.name
        .replace(/\.[^.]+$/, '')
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'file'
    return `${Date.now()}-${base}.${ext}`
}

export default function AdminMediaPage() {
    const supabase = useMemo(() => getBrowserClient(), [])
    const inputRef = useRef<HTMLInputElement>(null)
    const [files, setFiles] = useState<MediaFile[]>([])
    const [isLoading, setIsLoading] = useState(true)
    const [loadError, setLoadError] = useState<string | null>(null)
    const [isUploading, setIsUploading] = useState(false)
    const [isDeleting, setIsDeleting] = useState(false)
    const [searchQuery, setSearchQuery] = useState('')
    const [activeTab, setActiveTab] = useState<TabKey>('semua')
    const [selected, setSelected] = useState<string[]>([])
    const [copied, setCopied] = useState<string | null>(null)

    // Muat ulang = naikkan reloadKey; pengambilan data berjalan di effect (async, tanpa setState sinkron).
    const [reloadKey, setReloadKey] = useState(0)
    const load = useCallback(() => setReloadKey((key) => key + 1), [])

    useEffect(() => {
        const run = async () => {
            const { data, error } = await supabase.storage.from(BUCKET).list('', {
                limit: 1000,
                sortBy: { column: 'created_at', order: 'desc' },
            })
            if (error) {
                setLoadError(friendlyDbError(error, 'Pustaka media gagal dimuat. Pastikan bucket "media" (migration 0500) sudah dibuat.'))
                setFiles([])
            } else {
                setLoadError(null)
                setFiles(
                    (data ?? [])
                        .filter((obj) => obj.id && !obj.name.startsWith('.'))
                        .map((obj) => {
                            const meta = (obj.metadata ?? {}) as { size?: number; mimetype?: string }
                            const mimetype = meta.mimetype ?? ''
                            return {
                                name: obj.name,
                                size: Number(meta.size ?? 0),
                                mimetype,
                                createdAt: obj.created_at ?? null,
                                kind: mimetype.startsWith('image/') ? 'Gambar' : 'Dokumen',
                                url: supabase.storage.from(BUCKET).getPublicUrl(obj.name).data.publicUrl,
                            } satisfies MediaFile
                        })
                )
            }
            setIsLoading(false)
        }
        run()
    }, [supabase, reloadKey])

    const filtered = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        return files.filter((f) => {
            const matchesTab = activeTab === 'semua' || f.kind.toLowerCase() === activeTab
            return matchesTab && (!q || f.name.toLowerCase().includes(q))
        })
    }, [files, activeTab, searchQuery])

    const totalBytes = files.reduce((sum, f) => sum + f.size, 0)
    const tabCount = (tab: TabKey) => (tab === 'semua' ? files.length : files.filter((f) => f.kind.toLowerCase() === tab).length)

    const handleUpload = async (list: FileList | null) => {
        if (!list?.length) return
        const accepted: { file: File; ext: string }[] = []
        const rejected: string[] = []
        for (const file of Array.from(list).slice(0, 20)) {
            const ext = ALLOWED[file.type]
            if (!ext) rejected.push(`${file.name} (format tidak didukung)`)
            else if (file.size > MAX_BYTES) rejected.push(`${file.name} (lebih dari 5 MB)`)
            else accepted.push({ file, ext })
        }
        if (rejected.length) showCrudToast(`Dilewati: ${rejected.join(', ')}`, 'warning')
        if (!accepted.length) return

        setIsUploading(true)
        let success = 0
        let lastError: string | null = null
        for (const { file, ext } of accepted) {
            const { error } = await supabase.storage.from(BUCKET).upload(safeObjectName(file, ext), file, {
                contentType: file.type,
                cacheControl: '31536000',
                upsert: false,
            })
            if (error) lastError = friendlyDbError(error, `Gagal mengunggah ${file.name}.`)
            else success++
        }
        setIsUploading(false)
        if (inputRef.current) inputRef.current.value = ''
        if (success) showCrudToast(`${success} file berhasil diunggah.`, 'success')
        if (lastError) showCrudToast(lastError, 'error')
        load()
    }

    const handleDelete = async (names: string[]) => {
        if (!names.length) return
        if (!confirm(`Hapus ${names.length} file secara permanen? Tautan yang sudah dipakai di konten akan rusak.`)) return
        setIsDeleting(true)
        const { error } = await supabase.storage.from(BUCKET).remove(names)
        setIsDeleting(false)
        if (error) {
            showCrudToast(friendlyDbError(error, 'File gagal dihapus.'), 'error')
            return
        }
        setSelected((prev) => prev.filter((n) => !names.includes(n)))
        showCrudToast(`${names.length} file dihapus.`, 'success')
        load()
    }

    const handleCopy = async (file: MediaFile) => {
        try {
            await navigator.clipboard.writeText(file.url)
            setCopied(file.name)
            setTimeout(() => setCopied(null), 1800)
        } catch {
            showCrudToast('Tidak dapat menyalin tautan dari browser ini.', 'error')
        }
    }

    const toggle = (name: string) => setSelected((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]))

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-5">
                <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 mb-1">
                        <span>SIM HIMATIFA</span>
                        <ChevronRight className="size-3 text-slate-400" />
                        <span className="text-slate-500">Pustaka Media</span>
                    </div>
                    <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Media Library</h1>
                    <p className="mt-1 text-xs sm:text-sm text-slate-500">
                        Unggah gambar & dokumen publik (poster, dokumentasi) lalu salin tautannya untuk berita/agenda. Maks. 5 MB per file.
                    </p>
                </div>

                <div className="flex items-center gap-2.5">
                    {selected.length > 0 && (
                        <button
                            type="button"
                            onClick={() => handleDelete(selected)}
                            disabled={isDeleting}
                            className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 cursor-pointer"
                        >
                            {isDeleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                            Hapus {selected.length} terpilih
                        </button>
                    )}
                    <input
                        ref={inputRef}
                        type="file"
                        multiple
                        accept={Object.keys(ALLOWED).join(',')}
                        className="hidden"
                        onChange={(e) => handleUpload(e.target.files)}
                    />
                    <button
                        type="button"
                        onClick={() => inputRef.current?.click()}
                        disabled={isUploading}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-blue-600/10 transition hover:bg-blue-500 active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                    >
                        {isUploading ? <Loader2 className="size-4 animate-spin" /> : <UploadCloud className="size-4" />}
                        <span>{isUploading ? 'Mengunggah...' : 'Unggah File'}</span>
                    </button>
                </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
                {[
                    { label: 'Total File', value: files.length.toLocaleString('id-ID'), icon: HardDrive },
                    { label: 'Gambar', value: tabCount('gambar').toLocaleString('id-ID'), icon: ImageIcon },
                    { label: 'Penyimpanan Terpakai', value: formatBytes(totalBytes), icon: FileText },
                ].map(({ label, value, icon: Icon }) => (
                    <div key={label} className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
                            <p className="mt-2 text-2xl font-extrabold text-slate-900">{isLoading ? '—' : value}</p>
                        </div>
                        <div className="grid size-10 place-items-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600">
                            <Icon className="size-5" />
                        </div>
                    </div>
                ))}
            </div>

            <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                    e.preventDefault()
                    handleUpload(e.dataTransfer.files)
                }}
                className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-5 text-center text-xs text-slate-500"
            >
                <UploadCloud className="mx-auto mb-1.5 size-6 text-slate-400" />
                Seret & lepas file ke sini (JPG, PNG, WEBP, GIF, PDF · maks. 5 MB). File bersifat <strong>publik</strong> — jangan unggah dokumen rahasia
                (gunakan Arsip Sekum untuk dokumen internal).
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs">
                    {(['semua', 'gambar', 'dokumen'] as TabKey[]).map((tab) => (
                        <button
                            key={tab}
                            type="button"
                            onClick={() => setActiveTab(tab)}
                            className={`rounded-xl px-3.5 py-2 text-xs font-bold capitalize cursor-pointer ${
                                activeTab === tab ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                            }`}
                        >
                            {tab} <span className="opacity-70">({tabCount(tab)})</span>
                        </button>
                    ))}
                </div>
                <div className="relative w-full sm:max-w-xs">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari nama file..."
                        className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs font-medium outline-none focus:border-blue-600"
                    />
                </div>
            </div>

            {loadError && (
                <p role="alert" className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    {loadError}
                </p>
            )}

            {isLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-xs font-semibold text-slate-500">
                    <Loader2 className="size-5 animate-spin text-blue-600" /> Memuat pustaka media...
                </div>
            ) : filtered.length === 0 ? (
                <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white py-16 text-center">
                    <div className="mb-3 grid size-12 place-items-center rounded-2xl bg-slate-100 text-slate-400">
                        <ImageIcon className="size-6" />
                    </div>
                    <p className="text-sm font-bold text-slate-900">{files.length ? 'Tidak ada file yang cocok' : 'Belum ada media'}</p>
                    <p className="mt-1 text-xs text-slate-500">Klik &quot;Unggah File&quot; atau seret file ke area di atas.</p>
                </div>
            ) : (
                <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                    {filtered.map((file) => {
                        const isSelected = selected.includes(file.name)
                        return (
                            <div
                                key={file.name}
                                className={`group overflow-hidden rounded-2xl border bg-white shadow-xs transition ${
                                    isSelected ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-200 hover:border-slate-300'
                                }`}
                            >
                                <div className="relative aspect-video bg-slate-50">
                                    {file.kind === 'Gambar' ? (
                                        // eslint-disable-next-line @next/next/no-img-element -- URL publik Supabase Storage, ukuran bervariasi
                                        <img src={file.url} alt={file.name} loading="lazy" className="size-full object-cover" />
                                    ) : (
                                        <div className="grid size-full place-items-center text-slate-400">
                                            <FileText className="size-9" />
                                        </div>
                                    )}
                                    <label className="absolute left-2 top-2 grid size-6 place-items-center rounded-md bg-white/90 shadow-xs cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() => toggle(file.name)}
                                            aria-label={`Pilih ${file.name}`}
                                            className="size-3.5 rounded border-slate-300 text-blue-600"
                                        />
                                    </label>
                                </div>
                                <div className="p-3">
                                    <p className="truncate text-xs font-bold text-slate-900" title={file.name}>{file.name}</p>
                                    <p className="mt-0.5 text-[10px] text-slate-400">
                                        {formatBytes(file.size)}
                                        {file.createdAt ? ` · ${new Date(file.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                                    </p>
                                    <div className="mt-2.5 flex items-center gap-1">
                                        <button
                                            type="button"
                                            onClick={() => handleCopy(file)}
                                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                                        >
                                            {copied === file.name ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                                            {copied === file.name ? 'Tersalin' : 'Salin URL'}
                                        </button>
                                        <a
                                            href={file.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            title="Buka file"
                                            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"
                                        >
                                            <ExternalLink className="size-3" />
                                        </a>
                                        <button
                                            type="button"
                                            onClick={() => handleDelete([file.name])}
                                            disabled={isDeleting}
                                            title="Hapus file"
                                            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 cursor-pointer"
                                        >
                                            <Trash2 className="size-3" />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}
        </div>
    )
}

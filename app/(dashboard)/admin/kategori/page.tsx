'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { getBrowserClient } from '@/lib/supabase/browser'
import { downloadCsv, todayStamp } from '@/lib/client/csv'
import { showCrudToast } from '@/app/utils/swal'
import { friendlyDbError } from '@/lib/security/db-errors'
import {
    CATEGORY_BADGE,
    CATEGORY_COLORS,
    slugifyCategory,
    type CategoryColor,
    type CategoryType,
    type ContentCategory,
} from '@/lib/content/categories'
import {
    Plus,
    Edit3,
    Trash2,
    Download,
    Search,
    Tag,
    Folders,
    FileText,
    Calendar,
    ChevronRight,
    X,
    Loader2,
    AlertTriangle,
} from 'lucide-react'

type TabKey = 'semua' | 'berita' | 'agenda'

interface CategoryForm {
    id?: string
    originalName?: string
    name: string
    type: CategoryType
    description: string
    color: CategoryColor
    sortOrder: string
}

const EMPTY_FORM: CategoryForm = { name: '', type: 'Berita', description: '', color: 'blue', sortOrder: '100' }

const COLOR_LABEL: Record<CategoryColor, string> = {
    blue: 'Biru',
    emerald: 'Hijau',
    amber: 'Kuning',
    rose: 'Merah',
    violet: 'Ungu',
    sky: 'Langit',
    indigo: 'Indigo',
    slate: 'Abu-abu',
}

export default function AdminKategoriPage() {
    const supabase = useMemo(() => getBrowserClient(), [])
    const [categories, setCategories] = useState<ContentCategory[]>([])
    const [usage, setUsage] = useState<Record<string, number>>({})
    const [isLoading, setIsLoading] = useState(true)
    const [loadError, setLoadError] = useState<string | null>(null)
    const [isSaving, setIsSaving] = useState(false)
    const [searchQuery, setSearchQuery] = useState('')
    const [activeTab, setActiveTab] = useState<TabKey>('semua')
    const [isModalOpen, setIsModalOpen] = useState(false)
    const [formError, setFormError] = useState<string | null>(null)
    const [form, setForm] = useState<CategoryForm>(EMPTY_FORM)

    const usageKey = (type: CategoryType, name: string) => `${type}::${name}`

    // Muat ulang = naikkan reloadKey; pengambilan data berjalan di effect (async, tanpa setState sinkron).
    const [reloadKey, setReloadKey] = useState(0)
    const load = useCallback(() => setReloadKey((key) => key + 1), [])

    useEffect(() => {
        const run = async () => {
            const [catRes, beritaRes, agendaRes] = await Promise.all([
                supabase
                    .from('content_categories')
                    .select('id, name, slug, type, description, color, sort_order, created_at')
                    .order('type', { ascending: true })
                    .order('sort_order', { ascending: true })
                    .order('name', { ascending: true }),
                supabase.from('berita').select('category'),
                supabase.from('agenda').select('type'),
            ])
            if (catRes.error) {
                setLoadError(friendlyDbError(catRes.error, 'Kategori gagal dimuat. Pastikan migration database terbaru sudah diterapkan.'))
                setCategories([])
            } else {
                setLoadError(null)
                setCategories((catRes.data as ContentCategory[]) ?? [])
            }
            const counts: Record<string, number> = {}
            for (const row of (beritaRes.data as { category: string | null }[] | null) ?? []) {
                if (row.category) counts[usageKey('Berita', row.category)] = (counts[usageKey('Berita', row.category)] ?? 0) + 1
            }
            for (const row of (agendaRes.data as { type: string | null }[] | null) ?? []) {
                if (row.type) counts[usageKey('Agenda', row.type)] = (counts[usageKey('Agenda', row.type)] ?? 0) + 1
            }
            setUsage(counts)
            setIsLoading(false)
        }
        run()
    }, [supabase, reloadKey])

    const filtered = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        return categories.filter((c) => {
            const matchesTab = activeTab === 'semua' || c.type.toLowerCase() === activeTab
            const matchesSearch =
                !q ||
                c.name.toLowerCase().includes(q) ||
                c.slug.includes(q) ||
                (c.description || '').toLowerCase().includes(q)
            return matchesTab && matchesSearch
        })
    }, [categories, activeTab, searchQuery])

    const countOf = (c: ContentCategory) => usage[usageKey(c.type, c.name)] ?? 0
    const totalItems = categories.reduce((sum, c) => sum + countOf(c), 0)
    const tabCount = (tab: TabKey) => (tab === 'semua' ? categories.length : categories.filter((c) => c.type.toLowerCase() === tab).length)

    const openCreate = () => {
        setFormError(null)
        setForm({ ...EMPTY_FORM, type: activeTab === 'agenda' ? 'Agenda' : 'Berita' })
        setIsModalOpen(true)
    }

    const openEdit = (c: ContentCategory) => {
        setFormError(null)
        setForm({
            id: c.id,
            originalName: c.name,
            name: c.name,
            type: c.type,
            description: c.description ?? '',
            color: c.color,
            sortOrder: String(c.sort_order),
        })
        setIsModalOpen(true)
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setFormError(null)
        const name = form.name.replace(/\s+/g, ' ').trim()
        const slug = slugifyCategory(name)
        const sortOrder = Number(form.sortOrder)
        if (name.length < 2 || name.length > 60) return setFormError('Nama kategori harus 2–60 karakter.')
        if (!slug) return setFormError('Nama kategori harus memuat huruf atau angka.')
        if (form.description.trim().length > 300) return setFormError('Deskripsi maksimal 300 karakter.')
        if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 10000) return setFormError('Urutan harus bilangan bulat 0–10000.')
        const duplicate = categories.find((c) => c.type === form.type && c.id !== form.id && (c.slug === slug || c.name.toLowerCase() === name.toLowerCase()))
        if (duplicate) return setFormError(`Kategori "${duplicate.name}" sudah ada di tipe ${form.type}.`)

        const payload = {
            name,
            slug,
            type: form.type,
            description: form.description.trim() || null,
            color: form.color,
            sort_order: sortOrder,
        }

        setIsSaving(true)
        const { error } = form.id
            ? await supabase.from('content_categories').update(payload).eq('id', form.id)
            : await supabase.from('content_categories').insert(payload)
        setIsSaving(false)

        if (error) {
            const message =
                error.code === '23505'
                    ? 'Nama/slug kategori sudah dipakai pada tipe yang sama.'
                    : friendlyDbError(error, 'Kategori gagal disimpan. Periksa koneksi dan hak akses Anda.')
            setFormError(message)
            return
        }
        const renamed = form.id && form.originalName && form.originalName !== name
        showCrudToast(
            renamed
                ? `Kategori diganti menjadi "${name}". Konten yang memakai nama lama ikut diperbarui.`
                : `Kategori "${name}" berhasil ${form.id ? 'diperbarui' : 'ditambahkan'}.`,
            'success'
        )
        setIsModalOpen(false)
        load()
    }

    const handleDelete = async (c: ContentCategory) => {
        const used = countOf(c)
        const warning = used
            ? `\n\n${used} ${c.type.toLowerCase()} masih memakai kategori ini. Kontennya tidak terhapus, tetapi kategori tidak lagi muncul sebagai pilihan.`
            : ''
        if (!confirm(`Hapus kategori "${c.name}"?${warning}`)) return
        setIsSaving(true)
        const { error } = await supabase.from('content_categories').delete().eq('id', c.id)
        setIsSaving(false)
        if (error) {
            showCrudToast(friendlyDbError(error, 'Kategori gagal dihapus.'), 'error')
            return
        }
        showCrudToast(`Kategori "${c.name}" dihapus.`, 'success')
        load()
    }

    const handleExport = () => {
        const header = ['Nama', 'Slug', 'Tipe', 'Deskripsi', 'Urutan', 'Jumlah Konten']
        const rows = filtered.map((c) => [c.name, c.slug, c.type, c.description || '-', c.sort_order, countOf(c)])
        downloadCsv(`kategori-himatifa-${todayStamp()}.csv`, [header, ...rows])
    }

    const stats = [
        { label: 'Total Kategori', value: categories.length, sub: 'Aktif di taksonomi', icon: Folders, tone: 'bg-blue-50 text-blue-600 border-blue-100' },
        { label: 'Kategori Berita', value: tabCount('berita'), sub: 'Pilihan di form berita', icon: FileText, tone: 'bg-indigo-50 text-indigo-600 border-indigo-100' },
        { label: 'Kategori Agenda', value: tabCount('agenda'), sub: 'Pilihan di form agenda & filter publik', icon: Calendar, tone: 'bg-emerald-50 text-emerald-600 border-emerald-100' },
        { label: 'Konten Terkategori', value: totalItems, sub: 'Berita & agenda yang memakai kategori', icon: Tag, tone: 'bg-amber-50 text-amber-600 border-amber-100' },
    ]

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-5">
                <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 mb-1">
                        <span>SIM HIMATIFA</span>
                        <ChevronRight className="size-3 text-slate-400" />
                        <span className="text-slate-500">Taksonomi Konten</span>
                    </div>
                    <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Kategori & Taksonomi</h1>
                    <p className="mt-1 text-xs sm:text-sm text-slate-500">
                        Kategori di sini menjadi pilihan pada form berita & agenda, serta filter di halaman publik.
                    </p>
                </div>

                <div className="flex items-center gap-2.5">
                    <button
                        type="button"
                        onClick={handleExport}
                        disabled={!filtered.length}
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-slate-300 hover:bg-slate-50 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                    >
                        <Download className="size-4 text-slate-500" />
                        <span>Ekspor CSV</span>
                    </button>
                    <button
                        type="button"
                        onClick={openCreate}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-blue-600/10 transition hover:bg-blue-500 active:scale-[0.98] cursor-pointer"
                    >
                        <Plus className="size-4" />
                        <span>Tambah Kategori</span>
                    </button>
                </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {stats.map(({ label, value, sub, icon: Icon, tone }) => (
                    <div key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                        <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</span>
                            <div className={`grid size-9 place-items-center rounded-xl border ${tone}`}>
                                <Icon className="size-4.5" />
                            </div>
                        </div>
                        <h2 className="mt-3 text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                            {isLoading ? '—' : value.toLocaleString('id-ID')}
                        </h2>
                        <p className="mt-1 text-[11px] font-medium text-slate-400">{sub}</p>
                    </div>
                ))}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
                <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-1 overflow-x-auto">
                        {(['semua', 'berita', 'agenda'] as TabKey[]).map((tab) => (
                            <button
                                key={tab}
                                type="button"
                                onClick={() => setActiveTab(tab)}
                                className={`flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold capitalize transition cursor-pointer ${
                                    activeTab === tab ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                                }`}
                            >
                                <span>{tab}</span>
                                <span className={`rounded-md px-1.5 text-[10px] ${activeTab === tab ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>
                                    {tabCount(tab)}
                                </span>
                            </button>
                        ))}
                    </div>
                    <div className="relative w-full sm:max-w-xs">
                        <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Cari kategori..."
                            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-8 pr-3 text-xs font-medium outline-none focus:border-blue-600 focus:bg-white"
                        />
                    </div>
                </div>

                {loadError && (
                    <p role="alert" className="m-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                        <span>{loadError}</span>
                    </p>
                )}

                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-100 bg-slate-50/60 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            <tr>
                                <th className="px-5 py-3">Kategori</th>
                                <th className="px-4 py-3">Tipe</th>
                                <th className="px-4 py-3">Slug</th>
                                <th className="px-4 py-3 text-center">Konten</th>
                                <th className="px-4 py-3 text-center">Urutan</th>
                                <th className="px-5 py-3 text-right">Aksi</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {isLoading ? (
                                <tr>
                                    <td colSpan={6} className="px-6 py-12 text-center text-slate-500">
                                        <Loader2 className="mx-auto mb-2 size-5 animate-spin text-blue-600" />
                                        Memuat kategori...
                                    </td>
                                </tr>
                            ) : filtered.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="px-6 py-12 text-center text-slate-500">
                                        {categories.length ? 'Tidak ada kategori yang cocok.' : 'Belum ada kategori. Klik "Tambah Kategori".'}
                                    </td>
                                </tr>
                            ) : (
                                filtered.map((c) => (
                                    <tr key={c.id} className="group hover:bg-slate-50/80">
                                        <td className="px-5 py-3.5">
                                            <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${CATEGORY_BADGE[c.color] ?? CATEGORY_BADGE.slate}`}>
                                                <Tag className="size-3" />
                                                {c.name}
                                            </span>
                                            {c.description && <p className="mt-1 max-w-md text-[11px] text-slate-400 line-clamp-1">{c.description}</p>}
                                        </td>
                                        <td className="px-4 py-3.5 font-semibold text-slate-700">{c.type}</td>
                                        <td className="px-4 py-3.5 font-mono text-[11px] text-slate-500">{c.slug}</td>
                                        <td className="px-4 py-3.5 text-center font-bold text-slate-900">{countOf(c)}</td>
                                        <td className="px-4 py-3.5 text-center text-slate-500">{c.sort_order}</td>
                                        <td className="px-5 py-3.5 text-right">
                                            <div className="flex items-center justify-end gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => openEdit(c)}
                                                    title="Edit kategori"
                                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600 cursor-pointer"
                                                >
                                                    <Edit3 className="size-4" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDelete(c)}
                                                    disabled={isSaving}
                                                    title="Hapus kategori"
                                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 cursor-pointer"
                                                >
                                                    <Trash2 className="size-4" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {isModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="kategori-form-title">
                    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs" onClick={() => !isSaving && setIsModalOpen(false)} />
                    <div className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
                        <div className="flex items-start justify-between">
                            <div>
                                <h2 id="kategori-form-title" className="text-lg font-bold text-slate-900">
                                    {form.id ? 'Edit Kategori' : 'Tambah Kategori'}
                                </h2>
                                <p className="text-xs text-slate-500">
                                    {form.id ? 'Mengganti nama akan ikut memperbarui konten yang memakai kategori ini.' : 'Kategori langsung muncul di form & filter terkait.'}
                                </p>
                            </div>
                            <button type="button" onClick={() => setIsModalOpen(false)} aria-label="Tutup" className="grid size-8 place-items-center rounded-full text-slate-400 hover:bg-slate-100 cursor-pointer">
                                <X className="size-4" />
                            </button>
                        </div>

                        {formError && (
                            <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">{formError}</p>
                        )}

                        <form onSubmit={handleSubmit} className="mt-5 space-y-4 text-xs">
                            <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
                                <div>
                                    <label className="mb-1.5 block font-bold text-slate-700">
                                        Nama Kategori <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        minLength={2}
                                        maxLength={60}
                                        value={form.name}
                                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                                        placeholder="Contoh: Prestasi Mahasiswa"
                                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-medium text-slate-900 outline-none focus:border-blue-600"
                                    />
                                    <p className="mt-1 font-mono text-[10px] text-slate-400">slug: {slugifyCategory(form.name) || '—'}</p>
                                </div>
                                <div>
                                    <label className="mb-1.5 block font-bold text-slate-700">Tipe</label>
                                    <select
                                        value={form.type}
                                        disabled={Boolean(form.id)}
                                        onChange={(e) => setForm({ ...form, type: e.target.value as CategoryType })}
                                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-medium text-slate-900 outline-none focus:border-blue-600 disabled:bg-slate-50"
                                    >
                                        <option value="Berita">Berita</option>
                                        <option value="Agenda">Agenda</option>
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label className="mb-1.5 block font-bold text-slate-700">Deskripsi (opsional)</label>
                                <textarea
                                    rows={2}
                                    maxLength={300}
                                    value={form.description}
                                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-medium text-slate-900 outline-none focus:border-blue-600"
                                />
                            </div>

                            <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
                                <div>
                                    <span className="mb-1.5 block font-bold text-slate-700">Warna Label</span>
                                    <div className="flex flex-wrap gap-1.5">
                                        {CATEGORY_COLORS.map((color) => (
                                            <button
                                                key={color}
                                                type="button"
                                                onClick={() => setForm({ ...form, color })}
                                                aria-pressed={form.color === color}
                                                className={`rounded-lg border px-2 py-1 text-[10px] font-bold cursor-pointer ${CATEGORY_BADGE[color]} ${
                                                    form.color === color ? 'ring-2 ring-slate-900/70 ring-offset-1' : ''
                                                }`}
                                            >
                                                {COLOR_LABEL[color]}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <div>
                                    <label className="mb-1.5 block font-bold text-slate-700">Urutan</label>
                                    <input
                                        type="number"
                                        min={0}
                                        max={10000}
                                        value={form.sortOrder}
                                        onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
                                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-medium text-slate-900 outline-none focus:border-blue-600"
                                    />
                                </div>
                            </div>

                            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                                <button type="button" onClick={() => setIsModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 font-bold text-slate-600 hover:bg-slate-50 cursor-pointer">
                                    Batal
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSaving}
                                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 font-bold text-white shadow-md shadow-blue-600/10 hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                                >
                                    {isSaving && <Loader2 className="size-4 animate-spin" />}
                                    <span>{form.id ? 'Simpan Perubahan' : 'Simpan Kategori'}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    )
}

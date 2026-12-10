import type { SupabaseClient } from '@supabase/supabase-js'

export type CategoryType = 'Berita' | 'Agenda'

export const CATEGORY_COLORS = ['blue', 'emerald', 'amber', 'rose', 'violet', 'sky', 'indigo', 'slate'] as const
export type CategoryColor = (typeof CATEGORY_COLORS)[number]

export interface ContentCategory {
    id: string
    name: string
    slug: string
    type: CategoryType
    description: string | null
    color: CategoryColor
    sort_order: number
    created_at: string
}

/** Cadangan bila tabel kategori belum tersedia/terbaca (sama dengan seed migration 0500). */
export const DEFAULT_CATEGORY_NAMES: Record<CategoryType, string[]> = {
    Berita: ['Liputan Kegiatan', 'Rilis Pers', 'Opini & Artikel', 'Prestasi Mahasiswa', 'Pengumuman'],
    Agenda: ['Program Kerja', 'Rapat Internal', 'Seminar / Workshop', 'Lomba / Kompetisi', 'Pengabdian Masyarakat'],
}

/** Kelas Tailwind statis per warna (ditulis lengkap agar tidak terbuang saat build). */
export const CATEGORY_BADGE: Record<CategoryColor, string> = {
    blue: 'bg-blue-50 text-blue-700 border-blue-200',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    rose: 'bg-rose-50 text-rose-700 border-rose-200',
    violet: 'bg-violet-50 text-violet-700 border-violet-200',
    sky: 'bg-sky-50 text-sky-700 border-sky-200',
    indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
}

/** "Seminar / Workshop" → "seminar-workshop". */
export function slugifyCategory(name: string): string {
    return name
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/&/g, ' ')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 70)
        .replace(/-+$/g, '')
}

/** Nama kategori untuk dropdown; jatuh ke daftar bawaan bila gagal/ kosong. */
export async function fetchCategoryNames(client: SupabaseClient, type: CategoryType): Promise<string[]> {
    const { data, error } = await client
        .from('content_categories')
        .select('name')
        .eq('type', type)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true })
    if (error || !data?.length) return DEFAULT_CATEGORY_NAMES[type]
    return (data as { name: string }[]).map((row) => row.name)
}

/** Pastikan nilai yang sedang dipakai tetap ada di opsi (mis. kategori lama yang sudah dihapus). */
export function withCurrentOption(options: string[], current: string | null | undefined): string[] {
    return current && !options.includes(current) ? [...options, current] : options
}

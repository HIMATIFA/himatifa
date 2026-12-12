import type { SupabaseClient } from '@supabase/supabase-js'
import { compressImage } from './compress-image'

/** Selaras dengan bucket `media` (migration 0500): maks 5 MB, tanpa SVG. */
export const MEDIA_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
const MAX_BYTES = 5 * 1024 * 1024

export type UploadImageResult = { url: string; name: string } | { error: string }

/**
 * Unggah gambar konten (sampul / gambar di isi berita) ke pustaka media publik.
 * Gambar diperkecil di browser (default maks 1600px, WebP) lalu disimpan di root
 * bucket dengan awalan `prefix-` agar tetap tampil & dapat dipakai ulang di
 * Media Library. Nama unik sehingga aman di-cache lama.
 */
export async function uploadContentImage(
    supabase: SupabaseClient,
    file: File,
    { prefix = 'berita', maxSize = 1600 }: { prefix?: string; maxSize?: number } = {}
): Promise<UploadImageResult> {
    if (!(MEDIA_IMAGE_TYPES as readonly string[]).includes(file.type)) {
        return { error: 'Format gambar harus JPG, PNG, atau WebP.' }
    }
    if (file.size > 15 * 1024 * 1024) {
        return { error: 'Ukuran gambar maksimal 15 MB sebelum dikompres.' }
    }
    const { blob, ext, type } = await compressImage(file, { maxSize, quality: 0.82 })
    if (blob.size > MAX_BYTES) {
        return { error: 'Gambar masih lebih dari 5 MB setelah dikompres. Gunakan resolusi yang lebih kecil.' }
    }
    const safePrefix = prefix.replace(/[^a-z0-9-]/g, '') || 'media'
    const name = `${safePrefix}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`
    const { error } = await supabase.storage.from('media').upload(name, blob, {
        contentType: type,
        cacheControl: '31536000',
        upsert: false,
    })
    if (error) return { error: `Gagal mengunggah gambar: ${error.message}` }
    return { url: supabase.storage.from('media').getPublicUrl(name).data.publicUrl, name }
}

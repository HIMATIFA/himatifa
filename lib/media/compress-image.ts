/**
 * Perkecil foto di browser sebelum diunggah (mis. foto pengurus 4000px dari
 * kamera ponsel → maks 800px WebP). Hemat kuota storage & mempercepat halaman
 * publik. Bila browser tidak mendukung, berkas asli dikembalikan apa adanya.
 */
export async function compressImage(
    file: File,
    { maxSize = 800, quality = 0.85 }: { maxSize?: number; quality?: number } = {}
): Promise<{ blob: Blob; ext: string; type: string }> {
    const original = { blob: file as Blob, ext: extensionFor(file.type), type: file.type }
    if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return original
    try {
        const bitmap = await createImageBitmap(file)
        const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
        const width = Math.max(1, Math.round(bitmap.width * scale))
        const height = Math.max(1, Math.round(bitmap.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) return original
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(bitmap, 0, 0, width, height)
        bitmap.close()
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality))
        // Pakai hasil kompresi hanya bila benar-benar WebP dan lebih kecil.
        if (!blob || blob.type !== 'image/webp' || blob.size >= file.size) return original
        return { blob, ext: 'webp', type: 'image/webp' }
    } catch {
        return original
    }
}

function extensionFor(type: string): string {
    if (type === 'image/png') return 'png'
    if (type === 'image/webp') return 'webp'
    return 'jpg'
}

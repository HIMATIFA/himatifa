/**
 * URL foto galeri dokumentasi: https, atau Storage lokal (http loopback) saat
 * pengembangan & uji E2E. Selaras dengan constraint agenda_gallery_https.
 */
export const GALLERY_URL = /^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/)[^\s"<>]+$/

export function isGalleryUrl(url: unknown): url is string {
    return typeof url === 'string' && url.length <= 500 && GALLERY_URL.test(url)
}

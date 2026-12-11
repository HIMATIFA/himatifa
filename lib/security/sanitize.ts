/**
 * Pembersih teks tanpa dependensi (aman diimpor dari Client Component tanpa
 * menarik zod ke bundle browser): normalisasi Unicode NFC, buang karakter
 * kontrol & bidi override, lalu trim.
 */
export function sanitizeText(value: unknown): string {
    if (typeof value !== 'string') return ''
    return value
        .normalize('NFC')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩]/g, '')
        .trim()
}

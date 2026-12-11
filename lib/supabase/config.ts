/**
 * Konfigurasi Supabase yang aman dibaca di browser (hanya nilai publik).
 * Referensi `process.env.NEXT_PUBLIC_*` ditulis literal agar di-inline saat build.
 */

export function getSupabaseUrl(): string {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    if (!url) throw new Error('NEXT_PUBLIC_SUPABASE_URL belum diatur.')
    return url
}

export function getSupabasePublicKey(): string {
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!key) throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY (atau NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) belum diatur.')
    return key
}

export function isSupabaseConfigured(): boolean {
    return Boolean(
        process.env.NEXT_PUBLIC_SUPABASE_URL &&
            (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
    )
}

export interface CookieWriteOptions {
    path?: string
    domain?: string
    maxAge?: number
    expires?: Date
    httpOnly?: boolean
    secure?: boolean
    sameSite?: boolean | 'lax' | 'strict' | 'none'
    priority?: 'low' | 'medium' | 'high'
    partitioned?: boolean
}

/**
 * Kebijakan cookie sesi: cookie auth berakhir saat browser ditutup (tanpa
 * maxAge/expires), SameSite=Lax, Secure di production. Penghapusan cookie
 * (maxAge 0) dipertahankan agar logout benar-benar menghapus cookie.
 */
export function sessionCookieOptions(options: CookieWriteOptions = {}): CookieWriteOptions {
    const { maxAge, expires, ...rest } = options
    const base: CookieWriteOptions = {
        ...rest,
        path: rest.path ?? '/',
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production' ? true : rest.secure,
    }
    if (maxAge === 0) return { ...base, maxAge: 0 }
    void expires
    return base
}

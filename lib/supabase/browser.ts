import { createBrowserClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabasePublicKey, getSupabaseUrl, sessionCookieOptions } from './config'

let browserClient: SupabaseClient | null = null

function readCookies(): { name: string; value: string }[] {
    if (typeof document === 'undefined' || !document.cookie) return []
    return document.cookie.split('; ').map((pair) => {
        const index = pair.indexOf('=')
        return index === -1
            ? { name: pair, value: '' }
            : { name: pair.slice(0, index), value: pair.slice(index + 1) }
    })
}

function writeCookie(name: string, value: string, rawOptions: Parameters<typeof sessionCookieOptions>[0]) {
    const options = sessionCookieOptions(rawOptions)
    const parts = [`${name}=${value}`, `Path=${options.path ?? '/'}`, 'SameSite=Lax']
    if (options.domain) parts.push(`Domain=${options.domain}`)
    if (options.maxAge === 0) parts.push('Max-Age=0')
    if (options.secure || window.location.protocol === 'https:') parts.push('Secure')
    document.cookie = parts.join('; ')
}

/**
 * Client Supabase untuk halaman dashboard staf (sesi dari cookie).
 * Cookie ditulis sebagai session cookie (tanpa umur 400 hari bawaan library),
 * konsisten dengan kebijakan sisi server.
 */
export function getBrowserClient(): SupabaseClient {
    if (browserClient) return browserClient
    browserClient = createBrowserClient(getSupabaseUrl(), getSupabasePublicKey(), {
        cookies: {
            getAll: () => readCookies(),
            setAll: (cookiesToSet) => {
                cookiesToSet.forEach(({ name, value, options }) => writeCookie(name, value, options))
            },
        },
    })
    return browserClient
}

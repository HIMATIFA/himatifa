import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { getSupabasePublicKey, getSupabaseUrl, sessionCookieOptions } from './config'

/**
 * Client Supabase untuk Server Component / Server Action / Route Handler,
 * memakai sesi pengguna dari cookie (tunduk pada RLS sebagai `authenticated`).
 */
export async function createClient() {
    const cookieStore = await cookies()

    return createServerClient(getSupabaseUrl(), getSupabasePublicKey(), {
        cookies: {
            getAll() {
                return cookieStore.getAll()
            },
            setAll(cookiesToSet) {
                try {
                    cookiesToSet.forEach(({ name, value, options }) => {
                        cookieStore.set(name, value, sessionCookieOptions(options))
                    })
                } catch {
                    // Dipanggil dari Server Component (read-only): penyegaran sesi
                    // sudah ditangani proxy.ts sebelum render.
                }
            },
        },
    })
}

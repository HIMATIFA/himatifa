import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { getSupabasePublicKey, getSupabaseUrl } from './config'

let publicClient: SupabaseClient | null = null

/**
 * Client ANON murni untuk halaman publik: tidak pernah membawa sesi staf
 * walaupun pengunjungnya sedang login. Prinsip least privilege — halaman publik
 * hanya melihat data yang memang diizinkan untuk peran `anon`.
 */
export function getPublicClient(): SupabaseClient {
    if (publicClient) return publicClient
    publicClient = createClient(getSupabaseUrl(), getSupabasePublicKey(), {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
            storageKey: 'himatifa-public-anon',
        },
    })
    return publicClient
}

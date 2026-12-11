import 'server-only'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseUrl } from './config'

let adminClient: SupabaseClient | null = null

export class ServerConfigError extends Error {
    constructor(message: string) {
        super(message)
        this.name = 'ServerConfigError'
    }
}

function getSecretKey(): string | undefined {
    return process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
}

export function isAdminClientConfigured(): boolean {
    return Boolean(getSecretKey() && process.env.NEXT_PUBLIC_SUPABASE_URL)
}

/**
 * Client service role — HANYA untuk server (dijaga `server-only`).
 * Dipakai untuk alur publik yang sudah divalidasi & di-rate-limit di server,
 * dan hanya memanggil fungsi database yang sempit cakupannya.
 */
export function getAdminClient(): SupabaseClient {
    if (adminClient) return adminClient
    const key = getSecretKey()
    if (!key) {
        throw new ServerConfigError('SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY belum diatur di environment server.')
    }
    adminClient = createClient(getSupabaseUrl(), key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        global: { headers: { 'X-Client-Info': 'himatifa-server' } },
    })
    return adminClient
}

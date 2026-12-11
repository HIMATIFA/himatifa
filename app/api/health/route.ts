import { NextResponse } from 'next/server'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { getPublicClient } from '@/lib/supabase/public'

export const dynamic = 'force-dynamic'

const DB_CHECK_TTL_MS = 30_000
const DB_TIMEOUT_MS = 3_000
let lastCheck: { at: number; ok: boolean; latencyMs: number } | null = null

/** Cek ringan ke database (akses anon, hanya HEAD count) — hasil dicache 30 detik per instance. */
async function checkDatabase() {
    if (lastCheck && Date.now() - lastCheck.at < DB_CHECK_TTL_MS) return lastCheck
    const started = Date.now()
    let ok = false
    try {
        const { error } = await getPublicClient()
            .from('berita')
            .select('id', { count: 'exact', head: true })
            .abortSignal(AbortSignal.timeout(DB_TIMEOUT_MS))
        ok = !error
    } catch {
        ok = false
    }
    lastCheck = { at: Date.now(), ok, latencyMs: Date.now() - started }
    return lastCheck
}

/**
 * Endpoint pemantauan uptime (mis. UptimeRobot / Better Stack): 200 bila aplikasi
 * & database sehat, 503 bila database tidak terjangkau. Tidak memuat data sensitif.
 */
export async function GET() {
    const db = isSupabaseConfigured() ? await checkDatabase() : { ok: false, latencyMs: 0 }
    const body = {
        status: db.ok ? 'ok' : 'degraded',
        checks: { database: db.ok ? 'ok' : 'unreachable' },
        latencyMs: db.latencyMs,
        commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'local',
        time: new Date().toISOString(),
    }
    return NextResponse.json(body, {
        status: db.ok ? 200 : 503,
        headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
    })
}

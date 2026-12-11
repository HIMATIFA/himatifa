import { NextResponse, type NextRequest } from 'next/server'
import { categorizePath, normalizeTrackedPath } from '@/lib/analytics/page-view'
import { pageViewPayloadSchema } from '@/lib/analytics/page-view-schema'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'
import { getClientIp, hashIdentifier, isSameOriginRequest } from '@/lib/security/request'
import { sanitizeText } from '@/lib/security/validation'
import { getAdminClient, isAdminClientConfigured } from '@/lib/supabase/admin'

const MAX_BODY_BYTES = 2 * 1024
const NO_STORE = { 'Cache-Control': 'no-store' }

function noContent(status = 204) {
    return new NextResponse(null, { status, headers: NO_STORE })
}

/**
 * Pencatat kunjungan halaman publik (first-party, tanpa cookie, tanpa IP tersimpan).
 * Pengunjung diidentifikasi UUID acak di localStorage; Do Not Track/GPC dihormati
 * di sisi klien. Kegagalan pencatatan tidak pernah mengganggu pengunjung (selalu 2xx).
 */
export async function POST(request: NextRequest) {
    if (!isSameOriginRequest(request.headers)) return noContent(403)
    if (Number(request.headers.get('content-length') || 0) > MAX_BODY_BYTES) return noContent(413)

    let body: unknown
    try {
        const raw = await request.text()
        if (raw.length > MAX_BODY_BYTES) return noContent(413)
        body = JSON.parse(raw)
    } catch {
        return noContent(400)
    }
    const parsed = pageViewPayloadSchema.safeParse(body)
    if (!parsed.success) return noContent(400)

    const limit = await consumeRateLimit(RATE_LIMITS.pageView, hashIdentifier('ip', getClientIp(request.headers)))
    if (!limit.allowed || !isAdminClientConfigured()) return noContent()

    const payload = parsed.data
    try {
        const admin = getAdminClient()
        if (payload.type === 'duration') {
            await admin.rpc('record_page_view_duration', {
                p_view_id: payload.viewId,
                p_visitor_id: payload.visitorId,
                p_seconds: payload.seconds,
            })
            return noContent()
        }

        const path = normalizeTrackedPath(payload.path)
        if (!path) return noContent()
        const { data, error } = await admin.rpc('track_page_view', {
            p_path: path,
            p_title: sanitizeText(payload.title ?? '').slice(0, 200),
            p_category: categorizePath(path),
            p_visitor_id: payload.visitorId,
            p_session_id: payload.sessionId,
            p_referrer: payload.referrer ? sanitizeText(payload.referrer).slice(0, 120) : null,
            p_device: payload.device,
        })
        if (error) {
            console.warn('[track] ditolak database:', error.message)
            return noContent()
        }
        return NextResponse.json({ id: data as string }, { status: 201, headers: NO_STORE })
    } catch (err) {
        console.error('[track] gagal mencatat kunjungan:', err)
        return noContent()
    }
}

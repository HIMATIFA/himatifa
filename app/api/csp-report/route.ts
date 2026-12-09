import { NextResponse, type NextRequest } from 'next/server'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'
import { getClientIp, hashIdentifier } from '@/lib/security/request'

const MAX_BODY_BYTES = 16 * 1024

function summarize(report: Record<string, unknown>) {
    const body = (report.body ?? report['csp-report'] ?? report) as Record<string, unknown>
    const pick = (...keys: string[]) => {
        for (const key of keys) {
            const value = body[key]
            if (typeof value === 'string') return value.slice(0, 300)
        }
        return undefined
    }
    return {
        directive: pick('effectiveDirective', 'effective-directive', 'violatedDirective', 'violated-directive'),
        blocked: pick('blockedURL', 'blocked-uri'),
        document: pick('documentURL', 'document-uri'),
        source: pick('sourceFile', 'source-file'),
    }
}

/**
 * Menerima laporan pelanggaran CSP (report-uri & Reporting API) untuk monitoring.
 * Ukuran dibatasi & di-rate-limit per IP agar tidak bisa dipakai membanjiri log.
 */
export async function POST(request: NextRequest) {
    const ipKey = hashIdentifier('ip', getClientIp(request.headers))
    const limit = await consumeRateLimit(RATE_LIMITS.cspReport, ipKey)
    if (!limit.allowed) return new NextResponse(null, { status: 204 })

    const length = Number(request.headers.get('content-length') || 0)
    if (length > MAX_BODY_BYTES) return new NextResponse(null, { status: 413 })

    try {
        const raw = await request.text()
        if (raw.length > MAX_BODY_BYTES) return new NextResponse(null, { status: 413 })
        const parsed = JSON.parse(raw) as unknown
        const reports = Array.isArray(parsed) ? parsed.slice(0, 10) : [parsed]
        for (const report of reports) {
            if (report && typeof report === 'object') {
                console.warn('[csp-violation]', JSON.stringify(summarize(report as Record<string, unknown>)))
            }
        }
    } catch {
        // Laporan rusak diabaikan.
    }
    return new NextResponse(null, { status: 204 })
}

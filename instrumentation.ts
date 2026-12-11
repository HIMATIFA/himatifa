import type { Instrumentation } from 'next'

/**
 * Log galat server terstruktur (satu baris JSON) untuk Vercel Logs/Observability.
 * Query string dibuang (bisa memuat token pelacakan pesanan) dan header tidak
 * dicatat; `digest` sama dengan "Kode Referensi" yang tampil di halaman error.
 */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
    const err = error instanceof Error ? error : new Error(String(error))
    const digest = (error as { digest?: unknown } | null)?.digest
    console.error(
        JSON.stringify({
            level: 'error',
            event: 'request_error',
            digest: typeof digest === 'string' ? digest : undefined,
            name: err.name,
            message: err.message.slice(0, 500),
            method: request.method,
            path: request.path.split('?')[0],
            routePath: context.routePath,
            routeType: context.routeType,
            renderSource: 'renderSource' in context ? context.renderSource : undefined,
            commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7),
        })
    )
}

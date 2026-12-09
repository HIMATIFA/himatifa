import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { buildContentSecurityPolicy, generateNonce } from '@/lib/security/csp'
import { isProtectedPath, matchesPrefix } from '@/lib/security/roles'
import { sessionCookieOptions, type CookieWriteOptions } from '@/lib/supabase/config'

/**
 * Proxy (Next.js 16, pengganti middleware):
 *  1. CSP ketat dengan nonce per request untuk setiap halaman.
 *  2. Penyegaran sesi Supabase (rotasi token) untuk area internal.
 *  3. Pengecekan optimistik: area internal tanpa sesi -> /login.
 * Otorisasi role yang sebenarnya ada di layout server + RLS database
 * (proxy BUKAN satu-satunya lapisan keamanan).
 */

interface PendingCookie {
    name: string
    value: string
    options: CookieWriteOptions
}

function needsSession(pathname: string): boolean {
    return isProtectedPath(pathname) || matchesPrefix(pathname, '/login')
}

async function refreshSession(request: NextRequest) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    const pending: PendingCookie[] = []
    const cacheHeaders: Record<string, string> = {}
    if (!url || !key) return { authenticated: false, pending, cacheHeaders }

    const supabase = createServerClient(url, key, {
        cookies: {
            getAll() {
                return request.cookies.getAll()
            },
            setAll(cookiesToSet, headers) {
                cookiesToSet.forEach(({ name, value, options }) => {
                    request.cookies.set(name, value)
                    pending.push({ name, value, options: sessionCookieOptions(options) })
                })
                Object.assign(cacheHeaders, headers ?? {})
            },
        },
    })

    // getClaims memverifikasi tanda tangan JWT (JWKS) dan me-refresh sesi bila perlu.
    const { data, error } = await supabase.auth.getClaims()
    return { authenticated: Boolean(data?.claims?.sub) && !error, pending, cacheHeaders }
}

export async function proxy(request: NextRequest) {
    const { pathname, search } = request.nextUrl
    const isDev = process.env.NODE_ENV === 'development'
    const nonce = generateNonce()
    const csp = buildContentSecurityPolicy({
        nonce,
        isDev,
        supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    })

    const session = needsSession(pathname) ? await refreshSession(request) : null

    if (session && !session.authenticated && isProtectedPath(pathname)) {
        const loginUrl = request.nextUrl.clone()
        loginUrl.pathname = '/login'
        loginUrl.search = `?next=${encodeURIComponent(pathname + search)}`
        const redirect = NextResponse.redirect(loginUrl)
        redirect.headers.set('Content-Security-Policy', csp)
        redirect.headers.set('Cache-Control', 'no-store')
        return redirect
    }

    // Header request baru dibuat SETELAH penyegaran sesi agar cookie terbaru ikut terbaca.
    const requestHeaders = new Headers(request.headers)
    requestHeaders.set('x-nonce', nonce)
    requestHeaders.set('Content-Security-Policy', csp)

    const response = NextResponse.next({ request: { headers: requestHeaders } })
    response.headers.set('Content-Security-Policy', csp)
    response.headers.set('Reporting-Endpoints', 'csp-endpoint="/api/csp-report"')

    if (session) {
        session.pending.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
        Object.entries(session.cacheHeaders).forEach(([key, value]) => response.headers.set(key, value))
        // Halaman internal & login tidak boleh di-cache browser/CDN/bfcache.
        response.headers.set('Cache-Control', 'private, no-store, max-age=0')
        response.headers.set('X-Robots-Tag', 'noindex, nofollow')
    }

    return response
}

export const config = {
    matcher: [
        {
            source: '/((?!api/|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|google[0-9a-f]+\\.html|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|mp4|webm|woff2?|ttf|css|js|map|txt|xml)$).*)',
            missing: [
                { type: 'header', key: 'next-router-prefetch' },
                { type: 'header', key: 'purpose', value: 'prefetch' },
            ],
        },
    ],
}

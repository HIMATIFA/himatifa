'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { createServerClient } from '@supabase/ssr'
import { LOGIN_MAX_ATTEMPTS } from '@/lib/auth/constants'
import { consumeRateLimit, formatRetryAfter, peekRateLimit, RATE_LIMITS, resetRateLimit } from '@/lib/security/rate-limit'
import { getClientIp, hashIdentifier } from '@/lib/security/request'
import { normalizeRole, safeNextPath } from '@/lib/security/roles'
import { loginSchema } from '@/lib/security/validation'
import { getSupabasePublicKey, getSupabaseUrl } from '@/lib/supabase/config'
import { createClient } from '@/lib/supabase/server'

export interface LoginActionState {
    error: string
    lockedUntil?: number
    remainingAttempts?: number
    attempts?: number
    maxAttempts?: number
}

const GENERIC_FAILURE = 'Email atau kata sandi salah.'

/** Jeda bertahap untuk memperlambat brute-force (maks 2 detik). */
function failureDelay(attempt: number) {
    return new Promise((resolve) => setTimeout(resolve, Math.min(2000, 300 + attempt * 300)))
}

export async function loginAction(
    _prevState: LoginActionState | null,
    formData: FormData
): Promise<LoginActionState> {
    const parsed = loginSchema.safeParse({
        email: formData.get('email'),
        password: formData.get('password'),
        website: formData.get('website') ?? '',
        next: (formData.get('next') as string | null) || undefined,
    })

    if (!parsed.success) {
        const honeypotHit = parsed.error.issues.some((i) => i.path[0] === 'website')
        return {
            error: honeypotHit ? 'Permintaan login ditolak oleh sistem keamanan.' : 'Email dan kata sandi wajib diisi dengan benar.',
            maxAttempts: LOGIN_MAX_ATTEMPTS,
        }
    }

    const { email, password, next } = parsed.data
    const ipKey = hashIdentifier('ip', getClientIp(await headers()))
    const accountKey = hashIdentifier('login-email', email)

    // 1. Tolak lebih awal bila IP atau akun sedang dikunci (rate limit terdistribusi).
    const [ipState, accountState] = await Promise.all([
        peekRateLimit(RATE_LIMITS.loginIp, ipKey),
        peekRateLimit(RATE_LIMITS.loginAccount, accountKey),
    ])
    if (!ipState.allowed || !accountState.allowed) {
        const retryAfter = Math.max(ipState.retryAfterSeconds, accountState.retryAfterSeconds)
        return {
            error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${formatRetryAfter(retryAfter)}.`,
            lockedUntil: Date.now() + retryAfter * 1000,
            remainingAttempts: 0,
            attempts: LOGIN_MAX_ATTEMPTS,
            maxAttempts: LOGIN_MAX_ATTEMPTS,
        }
    }

    // 2. Autentikasi.
    const supabase = await createClient()
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({ email, password })

    if (authError || !authData.user || !authData.session) {
        const [, account] = await Promise.all([
            consumeRateLimit(RATE_LIMITS.loginIp, ipKey),
            consumeRateLimit(RATE_LIMITS.loginAccount, accountKey),
        ])
        await failureDelay(account.hits)
        console.warn('[auth] login gagal', { reason: authError?.code ?? authError?.status ?? 'unknown' })

        if (!account.allowed || account.remaining === 0) {
            return {
                error: `Percobaan login gagal terlalu sering. Akses diblokir ${formatRetryAfter(account.retryAfterSeconds || RATE_LIMITS.loginAccount.windowSeconds)}.`,
                lockedUntil: Date.now() + (account.retryAfterSeconds || RATE_LIMITS.loginAccount.windowSeconds) * 1000,
                remainingAttempts: 0,
                attempts: LOGIN_MAX_ATTEMPTS,
                maxAttempts: LOGIN_MAX_ATTEMPTS,
            }
        }
        return {
            error: GENERIC_FAILURE,
            remainingAttempts: account.remaining,
            attempts: account.hits,
            maxAttempts: LOGIN_MAX_ATTEMPTS,
        }
    }

    // 3. Otorisasi: hanya akun yang terdaftar di `profiles` dengan role valid.
    //    Cookie sesi baru belum terbaca di request yang sama, jadi pakai access token.
    const authed = createServerClient(getSupabaseUrl(), getSupabasePublicKey(), {
        global: { headers: { Authorization: `Bearer ${authData.session.access_token}` } },
        cookies: { getAll: () => [], setAll: () => {} },
    })
    const [{ data: profile }, { data: policy }] = await Promise.all([
        authed.from('profiles').select('role').eq('id', authData.user.id).maybeSingle(),
        authed.rpc('staff_security_policy'),
    ])
    const role = normalizeRole(profile?.role)

    if (!role) {
        await supabase.auth.signOut()
        return { error: 'Akun ini tidak memiliki hak akses pengurus. Hubungi Admin.', maxAttempts: LOGIN_MAX_ATTEMPTS }
    }

    await resetRateLimit(RATE_LIMITS.loginAccount, accountKey)
    revalidatePath('/', 'layout')

    // 4. MFA: akun dengan faktor terverifikasi wajib verifikasi kode (AAL2).
    const hasVerifiedFactor = (authData.user.factors ?? []).some((f) => f.status === 'verified')
    const destination = safeNextPath(next, role)
    if (hasVerifiedFactor) {
        redirect(`/login/mfa?next=${encodeURIComponent(destination)}`)
    }
    if ((policy as { requireMfaForStaff?: boolean } | null)?.requireMfaForStaff) {
        redirect('/login/mfa/setup?wajib=1')
    }
    redirect(destination)
}

export async function logoutAction() {
    const supabase = await createClient()
    // scope 'global': cabut semua refresh token akun ini di semua perangkat.
    await supabase.auth.signOut({ scope: 'global' })
    revalidatePath('/', 'layout')
    redirect('/login')
}

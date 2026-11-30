'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { cookies, headers } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '../utils/supabase/server'

const roleRedirects: Record<string, string> = {
    admin: '/admin',
    sekum: '/sekum/surat',
    bendum: '/bendum/kas',
    adminekraf: '/adminekraf',
}

const MAX_ATTEMPTS = 3
const LOCKOUT_DURATION_MS = 5 * 60 * 1000
const RL_COOKIE_NAME = 'himatifa_login_rl'

interface RateLimitEntry {
    attempts: number
    lockedUntil: number
    lastAttempt: number
}

// In-memory store untuk proteksi brute-force per IP dan per email
const globalForRateLimit = globalThis as unknown as {
    __himatifaLoginRL?: Map<string, RateLimitEntry>
}
const rateLimitStore =
    globalForRateLimit.__himatifaLoginRL ??
    (globalForRateLimit.__himatifaLoginRL = new Map<string, RateLimitEntry>())

export interface LoginActionState {
    error: string
    lockedUntil?: number
    remainingAttempts?: number
    attempts?: number
}

function getActiveEntry(key: string, now: number): RateLimitEntry {
    const existing = rateLimitStore.get(key)
    if (!existing) return { attempts: 0, lockedUntil: 0, lastAttempt: 0 }

    if (
        (existing.lockedUntil > 0 && now >= existing.lockedUntil) ||
        (existing.lastAttempt > 0 && now - existing.lastAttempt > 15 * 60 * 1000)
    ) {
        rateLimitStore.delete(key)
        return { attempts: 0, lockedUntil: 0, lastAttempt: 0 }
    }

    return existing
}

async function getClientIp(): Promise<string> {
    const h = await headers()
    const forwarded = h.get('x-forwarded-for')
    if (forwarded) return forwarded.split(',')[0].trim()
    return h.get('x-real-ip') || 'unknown-ip'
}

export async function loginAction(
    prevState: LoginActionState | null,
    formData: FormData
): Promise<LoginActionState> {
    const now = Date.now()

    // 1. Proteksi Honeypot anti-bot otomatis
    const honeypot = (formData.get('website') as string || '').trim()
    if (honeypot) {
        return {
            error: 'Permintaan login ditolak oleh sistem keamanan.',
        }
    }

    const email = (formData.get('email') as string || '').trim().toLowerCase()
    const password = (formData.get('password') as string || '')

    const clientIp = await getClientIp()
    const ipKey = `ip:${clientIp}`
    const emailKey = email ? `email:${email}` : ''

    // 2. Cek cookie rate-limit sebagai cadangan lintas instance
    const cookieStore = await cookies()
    let cookieEntry: RateLimitEntry = { attempts: 0, lockedUntil: 0, lastAttempt: 0 }
    try {
        const rawCookie = cookieStore.get(RL_COOKIE_NAME)?.value
        if (rawCookie) {
            const parsed = JSON.parse(rawCookie)
            if (parsed.lockedUntil > now) {
                cookieEntry = parsed
            } else if (parsed.lastAttempt && now - parsed.lastAttempt <= 15 * 60 * 1000) {
                cookieEntry = parsed
            }
        }
    } catch {
        // Abaikan cookie rusak
    }

    const ipEntry = getActiveEntry(ipKey, now)
    const emailEntry = emailKey ? getActiveEntry(emailKey, now) : { attempts: 0, lockedUntil: 0, lastAttempt: 0 }

    const activeLockedUntil = Math.max(
        ipEntry.lockedUntil,
        emailEntry.lockedUntil,
        cookieEntry.lockedUntil
    )

    if (activeLockedUntil > now) {
        const remainingSec = Math.ceil((activeLockedUntil - now) / 1000)
        const mins = Math.floor(remainingSec / 60)
        const secs = remainingSec % 60
        return {
            error: `Terlalu banyak percobaan login gagal. Akses diblokir sementara (${mins}m ${String(secs).padStart(2, '0')}d).`,
            lockedUntil: activeLockedUntil,
            remainingAttempts: 0,
            attempts: MAX_ATTEMPTS,
        }
    }

    if (!email || !password) {
        return { error: 'Email dan kata sandi wajib diisi.' }
    }

    const supabase = await createClient()
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
    })

    if (authError || !authData.user || !authData.session) {
        console.error('LOGIN AUTH ERROR:', authError?.message)

        const nextAttempts =
            Math.max(ipEntry.attempts, emailEntry.attempts, cookieEntry.attempts) + 1
        const isNowLocked = nextAttempts >= MAX_ATTEMPTS
        const lockedUntil = isNowLocked ? now + LOCKOUT_DURATION_MS : 0

        const updatedEntry: RateLimitEntry = {
            attempts: nextAttempts,
            lockedUntil,
            lastAttempt: now,
        }

        rateLimitStore.set(ipKey, updatedEntry)
        if (emailKey) rateLimitStore.set(emailKey, updatedEntry)

        cookieStore.set(RL_COOKIE_NAME, JSON.stringify(updatedEntry), {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            maxAge: 15 * 60,
            path: '/',
        })

        await new Promise((r) => setTimeout(r, Math.min(2000, nextAttempts * 450)))

        if (isNowLocked) {
            return {
                error: 'Percobaan login gagal. Akses login diblokir.',
                lockedUntil,
                remainingAttempts: 0,
                attempts: nextAttempts,
            }
        }

        const remaining = MAX_ATTEMPTS - nextAttempts
        return {
            error: `Email atau kata sandi salah.`,
            remainingAttempts: remaining,
            attempts: nextAttempts,
        }
    }

    const authedSupabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            global: {
                headers: {
                    Authorization: `Bearer ${authData.session.access_token}`,
                },
            },
            cookies: {
                getAll() { return [] },
                setAll() {},
            },
        }
    )

    const { data: profile, error: profileError } = await authedSupabase
        .from('profiles')
        .select('role')
        .eq('id', authData.user.id)
        .single()

    if (profileError || !profile) {
        console.error('PROFILE QUERY ERROR:', profileError)
        await supabase.auth.signOut()
        return { error: 'Data hak akses pengurus tidak ditemukan. Hubungi Admin.' }
    }

    rateLimitStore.delete(ipKey)
    if (emailKey) rateLimitStore.delete(emailKey)
    cookieStore.delete(RL_COOKIE_NAME)

    const targetPath = roleRedirects[profile.role] || '/admin'

    revalidatePath('/', 'layout')
    redirect(targetPath)
}

export async function logoutAction() {
    const supabase = await createClient()
    await supabase.auth.signOut()

    revalidatePath('/', 'layout')
    redirect('/login')
}

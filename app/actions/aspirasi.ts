'use server'

import { headers } from 'next/headers'
import { friendlyDbError } from '@/lib/security/db-errors'
import { consumeRateLimit, formatRetryAfter, RATE_LIMITS } from '@/lib/security/rate-limit'
import { getClientIp, hashIdentifier } from '@/lib/security/request'
import { aspirasiSchema, firstIssueMessage, ticketSchema } from '@/lib/security/validation'
import { getAdminClient, ServerConfigError } from '@/lib/supabase/admin'

type Failure = { ok: false; error: string }

export interface SubmitAspirasiInput {
    sentiment: string
    category: string
    isAnonymous: boolean
    name?: string
    nim?: string
    message: string
    website?: string
}

export interface TrackedAspirasi {
    ticket_number: string
    category: string
    sentiment: string
    status: 'Menunggu' | 'Diproses' | 'Selesai' | 'Ditolak'
    message: string
    admin_title: string | null
    admin_response: string | null
    resolved_at: string | null
    created_at: string
}

async function clientKey() {
    return hashIdentifier('ip', getClientIp(await headers()))
}

function serverFailure(err: unknown, context: string): Failure {
    if (err instanceof ServerConfigError) {
        console.error(`[aspirasi:${context}] konfigurasi server belum lengkap: ${err.message}`)
        return { ok: false, error: 'Layanan aspirasi sedang tidak tersedia. Silakan coba beberapa saat lagi.' }
    }
    console.error(`[aspirasi:${context}]`, err)
    return { ok: false, error: 'Terjadi kesalahan pada server. Silakan coba lagi.' }
}

/** Kirim aspirasi. Nomor tiket, status & field admin ditetapkan database (trigger), bukan klien. */
export async function submitAspirasiAction(input: SubmitAspirasiInput): Promise<{ ok: true; ticketNumber: string } | Failure> {
    const parsed = aspirasiSchema.safeParse(input)
    if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) }

    const limit = await consumeRateLimit(RATE_LIMITS.aspirasiSubmit, await clientKey())
    if (!limit.allowed) {
        return { ok: false, error: `Terlalu banyak aspirasi dari perangkat ini. Coba lagi dalam ${formatRetryAfter(limit.retryAfterSeconds)}.` }
    }

    const { sentiment, category, isAnonymous, name, nim, message } = parsed.data
    try {
        const { data, error } = await getAdminClient()
            .from('aspirasi')
            .insert({
                sentiment,
                category,
                is_anonymous: isAnonymous,
                sender_name: isAnonymous ? null : name || 'Mahasiswa',
                sender_nim: isAnonymous ? null : nim || null,
                message,
            })
            .select('ticket_number')
            .single()
        if (error || !data) {
            console.warn('[aspirasi:submit] ditolak database:', error?.message)
            return { ok: false, error: friendlyDbError(error, 'Gagal mengirim aspirasi. Silakan coba lagi.') }
        }
        return { ok: true, ticketNumber: data.ticket_number as string }
    } catch (err) {
        return serverFailure(err, 'submit')
    }
}

/** Lacak status aspirasi berdasarkan nomor tiket (tanpa data identitas pengirim). */
export async function trackAspirasiAction(ticket: string): Promise<{ ok: true; result: TrackedAspirasi | null } | Failure> {
    const parsed = ticketSchema.safeParse(ticket)
    if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) }

    const limit = await consumeRateLimit(RATE_LIMITS.aspirasiTrack, await clientKey())
    if (!limit.allowed) {
        return { ok: false, error: `Terlalu banyak pencarian tiket. Coba lagi dalam ${formatRetryAfter(limit.retryAfterSeconds)}.` }
    }

    try {
        const { data, error } = await getAdminClient().rpc('track_aspirasi', { p_ticket: parsed.data })
        if (error) throw error
        const rows = (data ?? []) as TrackedAspirasi[]
        return { ok: true, result: rows[0] ?? null }
    } catch (err) {
        return serverFailure(err, 'track')
    }
}

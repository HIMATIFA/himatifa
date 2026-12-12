'use server'

import { headers } from 'next/headers'
import { friendlyDbError } from '@/lib/security/db-errors'
import { consumeRateLimit, formatRetryAfter, RATE_LIMITS } from '@/lib/security/rate-limit'
import { getClientIp, hashIdentifier } from '@/lib/security/request'
import { firstIssueMessage, publicationRequestSchema, publicationTicketSchema } from '@/lib/security/validation'
import { getAdminClient, ServerConfigError } from '@/lib/supabase/admin'

type Failure = { ok: false; error: string }

export interface PublicationRequestInput {
    requesterName: string
    requesterDivision: string
    requesterContact: string
    requestType: string
    title: string
    brief: string
    eventDate?: string
    deadline: string
    referenceUrl?: string
    website?: string
}

export interface TrackedPublicationRequest {
    ticket: string
    request_type: string
    title: string
    deadline: string
    status: 'Baru' | 'Diterima' | 'Dikerjakan' | 'Selesai' | 'Ditolak'
    response_note: string | null
    result_url: string | null
    created_at: string
    updated_at: string
}

async function clientKey() {
    return hashIdentifier('ip', getClientIp(await headers()))
}

function serverFailure(err: unknown, context: string): Failure {
    if (err instanceof ServerConfigError) {
        console.error(`[publikasi:${context}] konfigurasi server belum lengkap: ${err.message}`)
        return { ok: false, error: 'Layanan permintaan publikasi sedang tidak tersedia. Silakan coba beberapa saat lagi.' }
    }
    console.error(`[publikasi:${context}]`, err)
    return { ok: false, error: 'Terjadi kesalahan pada server. Silakan coba lagi.' }
}

/**
 * Ajukan permintaan publikasi ke Medkominfo. Tiket, status & kolom tindak lanjut
 * ditetapkan database (trigger); tabel tidak bisa diisi langsung oleh anon.
 */
export async function submitPublicationRequestAction(
    input: PublicationRequestInput
): Promise<{ ok: true; ticket: string } | Failure> {
    const parsed = publicationRequestSchema.safeParse(input)
    if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) }

    const limit = await consumeRateLimit(RATE_LIMITS.publicationRequest, await clientKey())
    if (!limit.allowed) {
        return { ok: false, error: `Terlalu banyak permintaan dari perangkat ini. Coba lagi dalam ${formatRetryAfter(limit.retryAfterSeconds)}.` }
    }

    const v = parsed.data
    try {
        const { data, error } = await getAdminClient()
            .from('publication_requests')
            .insert({
                requester_name: v.requesterName,
                requester_division: v.requesterDivision,
                requester_contact: v.requesterContact,
                request_type: v.requestType,
                title: v.title,
                brief: v.brief,
                event_date: v.eventDate ?? null,
                deadline: v.deadline,
                reference_url: v.referenceUrl ?? null,
            })
            .select('ticket')
            .single()
        if (error || !data) {
            console.warn('[publikasi:submit] ditolak database:', error?.message)
            return { ok: false, error: friendlyDbError(error, 'Gagal mengirim permintaan. Silakan coba lagi.') }
        }
        return { ok: true, ticket: data.ticket as string }
    } catch (err) {
        return serverFailure(err, 'submit')
    }
}

/** Lacak status permintaan berdasarkan nomor tiket (tanpa nama & kontak pemohon). */
export async function trackPublicationRequestAction(
    ticket: string
): Promise<{ ok: true; result: TrackedPublicationRequest | null } | Failure> {
    const parsed = publicationTicketSchema.safeParse(ticket)
    if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) }

    const limit = await consumeRateLimit(RATE_LIMITS.publicationTrack, await clientKey())
    if (!limit.allowed) {
        return { ok: false, error: `Terlalu banyak pencarian tiket. Coba lagi dalam ${formatRetryAfter(limit.retryAfterSeconds)}.` }
    }

    try {
        const { data, error } = await getAdminClient().rpc('track_publication_request', { p_ticket: parsed.data })
        if (error) throw error
        const rows = (data ?? []) as TrackedPublicationRequest[]
        return { ok: true, result: rows[0] ?? null }
    } catch (err) {
        return serverFailure(err, 'track')
    }
}

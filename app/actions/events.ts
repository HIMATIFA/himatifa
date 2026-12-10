'use server'

import { headers } from 'next/headers'
import { dbErrorCode, friendlyDbError } from '@/lib/security/db-errors'
import { consumeRateLimit, formatRetryAfter, RATE_LIMITS } from '@/lib/security/rate-limit'
import { getClientIp, hashIdentifier } from '@/lib/security/request'
import { eventRegistrationSchema, firstIssueMessage } from '@/lib/security/validation'
import { getAdminClient, ServerConfigError } from '@/lib/supabase/admin'

export type EventRegistrationResult =
    | { ok: true; registered: number; quota: number | null }
    | { ok: false; error: string; code?: string }

/**
 * Daftarkan peserta ke agenda. Validasi & rate limit di server; kuota, status agenda,
 * sakelar fitur & duplikasi NIM ditegakkan atomik oleh fungsi database.
 */
export async function registerEventAction(formData: FormData): Promise<EventRegistrationResult> {
    const parsed = eventRegistrationSchema.safeParse({
        agendaId: formData.get('agendaId'),
        fullName: formData.get('fullName'),
        nim: formData.get('nim'),
        whatsapp: formData.get('whatsapp'),
        consent: formData.get('consent'),
        website: formData.get('website') ?? '',
    })
    if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) }

    const limit = await consumeRateLimit(RATE_LIMITS.eventRegister, hashIdentifier('ip', getClientIp(await headers())))
    if (!limit.allowed) {
        return { ok: false, error: `Terlalu banyak pendaftaran dari jaringan ini. Coba lagi dalam ${formatRetryAfter(limit.retryAfterSeconds)}.` }
    }

    try {
        const { agendaId, fullName, nim, whatsapp } = parsed.data
        const { data, error } = await getAdminClient().rpc('register_agenda_participant', {
            p_agenda_id: agendaId,
            p_full_name: fullName,
            p_nim: nim,
            p_whatsapp: whatsapp,
        })
        if (error) {
            const code = dbErrorCode(error) ?? undefined
            if (!code) console.error('[events:register] ditolak database:', error.message)
            return { ok: false, error: friendlyDbError(error, 'Pendaftaran gagal disimpan. Silakan coba lagi.'), code }
        }
        const result = data as { registered: number; quota: number | null }
        return { ok: true, registered: Number(result.registered), quota: result.quota === null ? null : Number(result.quota) }
    } catch (err) {
        if (err instanceof ServerConfigError) {
            console.error('[events:register] konfigurasi server belum lengkap:', err.message)
        } else {
            console.error('[events:register] gagal:', err)
        }
        return { ok: false, error: 'Layanan pendaftaran sedang tidak tersedia. Silakan hubungi panitia via WhatsApp.' }
    }
}

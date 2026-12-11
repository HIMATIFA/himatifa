'use server'

import { headers } from 'next/headers'
import { friendlyDbError } from '@/lib/security/db-errors'
import { consumeRateLimit, formatRetryAfter, RATE_LIMITS } from '@/lib/security/rate-limit'
import { getClientIp, hashIdentifier } from '@/lib/security/request'
import { firstIssueMessage, presensiSchema } from '@/lib/security/validation'
import { getAdminClient, ServerConfigError } from '@/lib/supabase/admin'

export interface PresensiCheckinInput {
    sessionCode: string
    fullName: string
    nim: string
    division?: string
    attendanceStatus: string
    notes?: string
    website?: string
}

export type PresensiCheckinResult = { ok: true; eventName: string; checkedInAt: string } | { ok: false; error: string }

/** Check-in presensi publik. Validasi sesi, status & duplikasi NIM dilakukan di database. */
export async function presensiCheckinAction(input: PresensiCheckinInput): Promise<PresensiCheckinResult> {
    const parsed = presensiSchema.safeParse(input)
    if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) }

    const limit = await consumeRateLimit(RATE_LIMITS.presensi, hashIdentifier('ip', getClientIp(await headers())))
    if (!limit.allowed) {
        return { ok: false, error: `Terlalu banyak percobaan presensi. Coba lagi dalam ${formatRetryAfter(limit.retryAfterSeconds)}.` }
    }

    const { sessionCode, fullName, nim, division, attendanceStatus, notes } = parsed.data
    try {
        const { data, error } = await getAdminClient().rpc('presensi_checkin', {
            p_session_code: sessionCode,
            p_full_name: fullName,
            p_nim: nim,
            p_division: division ?? null,
            p_attendance_status: attendanceStatus,
            p_notes: notes ?? null,
        })
        if (error) {
            return { ok: false, error: friendlyDbError(error, 'Presensi gagal disimpan. Silakan coba lagi.') }
        }
        const result = data as { event_name: string; checked_in_at: string }
        return { ok: true, eventName: result.event_name, checkedInAt: result.checked_in_at }
    } catch (err) {
        if (err instanceof ServerConfigError) {
            console.error('[presensi] konfigurasi server belum lengkap:', err.message)
            return { ok: false, error: 'Layanan presensi sedang tidak tersedia. Hubungi panitia.' }
        }
        console.error('[presensi] gagal check-in:', err)
        return { ok: false, error: 'Terjadi kesalahan pada server. Silakan coba lagi.' }
    }
}

'use server'

import { headers } from 'next/headers'
import { consumeRateLimit, formatRetryAfter, RATE_LIMITS } from '@/lib/security/rate-limit'
import { getClientIp, hashIdentifier } from '@/lib/security/request'
import { contactSchema, firstIssueMessage } from '@/lib/security/validation'
import { getAdminClient, ServerConfigError } from '@/lib/supabase/admin'

export type ContactResult = { ok: true } | { ok: false; error: string }

/** Simpan pesan form kontak ke inbox admin (tabel contact_messages, hanya bisa dibaca admin). */
export async function submitContactAction(formData: FormData): Promise<ContactResult> {
    const parsed = contactSchema.safeParse({
        name: formData.get('name'),
        institution: formData.get('institution'),
        email: formData.get('email'),
        category: formData.get('category'),
        message: formData.get('message'),
        website: formData.get('website') ?? '',
    })
    if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) }

    const limit = await consumeRateLimit(RATE_LIMITS.contact, hashIdentifier('ip', getClientIp(await headers())))
    if (!limit.allowed) {
        return { ok: false, error: `Anda sudah mengirim beberapa pesan. Coba lagi dalam ${formatRetryAfter(limit.retryAfterSeconds)}.` }
    }

    try {
        const { name, institution, email, category, message } = parsed.data
        const { error } = await getAdminClient()
            .from('contact_messages')
            .insert({ name, institution: institution ?? null, email, category: category ?? null, message })
        if (error) throw error
        return { ok: true }
    } catch (err) {
        if (err instanceof ServerConfigError) {
            console.error('[contact] konfigurasi server belum lengkap:', err.message)
        } else {
            console.error('[contact] gagal menyimpan pesan:', err)
        }
        return { ok: false, error: 'Pesan gagal dikirim. Silakan coba lagi atau hubungi kami via email/Instagram.' }
    }
}

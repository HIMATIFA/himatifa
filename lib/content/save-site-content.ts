import type { SupabaseClient } from '@supabase/supabase-js'
import type { z } from '@/lib/zod'
import { friendlyDbError } from '@/lib/security/db-errors'
import { refreshPublicSiteSettingsAction } from '@/app/actions/site-settings'
import type { SiteContentKey } from '@/lib/content/site-content'

export type SaveResult<T> = { ok: true; value: T } | { ok: false; error: string }

/**
 * Validasi (skema yang sama dengan halaman publik) → simpan ke site_settings
 * (RLS: Kadep Medkominfo/admin; isi divalidasi lagi oleh trigger database) →
 * kedaluwarsakan cache pengaturan publik agar perubahan langsung tampil.
 */
export async function saveSiteContent<T>(
    supabase: SupabaseClient,
    key: SiteContentKey,
    schema: z.ZodType<T>,
    input: unknown
): Promise<SaveResult<T>> {
    const parsed = schema.safeParse(input)
    if (!parsed.success) {
        const issue = parsed.error.issues[0]
        const where = issue?.path?.length ? ` (${issue.path.map((p) => (typeof p === 'number' ? `#${p + 1}` : String(p))).join(' › ')})` : ''
        return { ok: false, error: `${issue?.message ?? 'Data tidak valid.'}${where}` }
    }
    const { error } = await supabase.from('site_settings').upsert({ key, value: parsed.data }, { onConflict: 'key' })
    if (error) return { ok: false, error: friendlyDbError(error, 'Gagal menyimpan. Silakan coba lagi.') }
    await refreshPublicSiteSettingsAction()
    return { ok: true, value: parsed.data }
}

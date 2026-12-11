import { getBrowserClient } from '@/lib/supabase/browser'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { DEFAULT_MAINTENANCE_SETTINGS, mergeMaintenanceSettings, type MaintenanceSettings } from '@/lib/content/maintenance'

export * from '@/lib/content/maintenance'

/** Dipakai halaman Pengaturan (admin) untuk membaca nilai terkini dari database. */
export async function fetchMaintenanceSettings(): Promise<MaintenanceSettings> {
    if (!isSupabaseConfigured()) return DEFAULT_MAINTENANCE_SETTINGS
    try {
        const { data, error } = await getBrowserClient()
            .from('site_settings')
            .select('value')
            .eq('key', 'maintenance_config')
            .maybeSingle()
        return error ? DEFAULT_MAINTENANCE_SETTINGS : mergeMaintenanceSettings(data?.value)
    } catch {
        return DEFAULT_MAINTENANCE_SETTINGS
    }
}

/** Disimpan dengan sesi admin yang sedang login (RLS: hanya admin). */
export async function saveMaintenanceSettings(settings: MaintenanceSettings): Promise<{ syncedToSupabase: boolean }> {
    if (!isSupabaseConfigured()) return { syncedToSupabase: false }
    try {
        const { error } = await getBrowserClient()
            .from('site_settings')
            .upsert({ key: 'maintenance_config', value: settings }, { onConflict: 'key' })
        return { syncedToSupabase: !error }
    } catch {
        return { syncedToSupabase: false }
    }
}

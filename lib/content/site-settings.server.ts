import 'server-only'
import { unstable_cache } from 'next/cache'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { getPublicClient } from '@/lib/supabase/public'
import { DEFAULT_SITE_FEATURES, DEFAULT_SITE_PROFILE, type SiteFeatures, type SiteProfile } from '@/lib/content/site-profile'
import { mergeSiteProfile } from '@/lib/content/site-profile-schema'
import { DEFAULT_MAINTENANCE_SETTINGS, mergeMaintenanceSettings, type MaintenanceSettings } from '@/lib/content/maintenance'
import { DEFAULT_SITE_CONTENT, mergeSiteContent, SITE_CONTENT_KEYS, type SiteContent } from '@/lib/content/site-content'

export const SITE_SETTINGS_TAG = 'site-settings'

export interface PublicSiteSettings {
    profile: SiteProfile
    features: SiteFeatures
    maintenance: MaintenanceSettings
    content: SiteContent
}

export const DEFAULT_PUBLIC_SITE_SETTINGS: PublicSiteSettings = {
    profile: DEFAULT_SITE_PROFILE,
    features: DEFAULT_SITE_FEATURES,
    maintenance: DEFAULT_MAINTENANCE_SETTINGS,
    content: DEFAULT_SITE_CONTENT,
}

function mergeFeatures(stored: unknown): SiteFeatures {
    const value = stored && typeof stored === 'object' ? (stored as Record<string, unknown>) : {}
    return {
        allowEventRegistration:
            typeof value.allowEventRegistration === 'boolean'
                ? value.allowEventRegistration
                : DEFAULT_SITE_FEATURES.allowEventRegistration,
    }
}

const loadSettings = unstable_cache(
    async (): Promise<PublicSiteSettings> => {
        const { data, error } = await getPublicClient()
            .from('site_settings')
            .select('key, value')
            .in('key', ['site_profile', 'site_features', 'maintenance_config', ...SITE_CONTENT_KEYS])
        // Lempar galat agar kegagalan sementara TIDAK ikut dicache.
        if (error) throw new Error(`site_settings: ${error.message}`)
        const byKey = new Map((data ?? []).map((row) => [row.key as string, row.value as unknown]))
        return {
            profile: mergeSiteProfile(byKey.get('site_profile')),
            features: mergeFeatures(byKey.get('site_features')),
            maintenance: mergeMaintenanceSettings(byKey.get('maintenance_config')),
            content: mergeSiteContent(byKey),
        }
    },
    ['public-site-settings-v2'],
    { revalidate: 300, tags: [SITE_SETTINGS_TAG] }
)

/**
 * Pengaturan publik situs (profil, fitur, maintenance) dibaca di server, dicache
 * 5 menit dan langsung diperbarui saat admin menyimpan (updateTag). Saat database
 * tidak dapat dihubungi, nilai bawaan dipakai agar halaman tetap tampil.
 */
export async function getPublicSiteSettings(): Promise<PublicSiteSettings> {
    if (!isSupabaseConfigured()) return DEFAULT_PUBLIC_SITE_SETTINGS
    try {
        return await loadSettings()
    } catch (err) {
        console.error('[site-settings] gagal memuat, memakai bawaan:', err instanceof Error ? err.message : err)
        return DEFAULT_PUBLIC_SITE_SETTINGS
    }
}

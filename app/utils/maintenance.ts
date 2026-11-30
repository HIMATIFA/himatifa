import { createBrowserClient } from '@supabase/ssr'

export interface PublicPageConfig {
    path: string
    label: string
    description: string
}

export const PUBLIC_PAGES_CONFIG: PublicPageConfig[] = [
    { path: '/', label: 'Beranda Utama', description: 'Halaman utama portal & ringkasan profil HIMATIFA' },
    { path: '/about', label: 'Profil & Sejarah', description: 'Visi, misi, filosofi logo, dan sejarah organisasi' },
    { path: '/departement', label: 'Struktur & Departemen', description: 'Daftar departemen dan jajaran pengurus' },
    { path: '/events', label: 'Agenda Kegiatan', description: 'Kalender kegiatan dan program kerja resmi' },
    { path: '/news', label: 'Berita & Artikel', description: 'Berita terbaru, artikel, dan rilis pers' },
    { path: '/contact', label: 'Kontak & Sekretariat', description: 'Informasi kontak dan formulir pesan' },
    { path: '/akademik', label: 'Layanan Akademik', description: 'Panduan KRS, KP, Skripsi, dan administrasi surat' },
    { path: '/aspirasi', label: 'Suara Mahasiswa', description: 'Kanal penyampaian aspirasi dan masukan mahasiswa' },
    { path: '/showcase', label: 'Showcase Karya', description: 'Galeri proyek dan inovasi mahasiswa' },
    { path: '/ekrafstore', label: 'Ekraf Store', description: 'Toko lisensi digital dan merchandise resmi' },
]

export interface MaintenanceSettings {
    globalMaintenance: boolean
    maintenanceMessage: string
    estimatedFinish: string
    maintenancePages: Record<string, boolean>
}

export const DEFAULT_MAINTENANCE_SETTINGS: MaintenanceSettings = {
    globalMaintenance: false,
    maintenanceMessage:
        'Kami sedang melakukan pembaruan dan pemeliharaan sistem untuk meningkatkan kenyamanan layanan. Silakan kembali beberapa saat lagi.',
    estimatedFinish: '',
    maintenancePages: {},
}

export const MAINTENANCE_STORAGE_KEY = 'himatifa_maintenance_settings'
export const MAINTENANCE_EVENT_NAME = 'himatifa-maintenance-updated'

export function readLocalMaintenanceSettings(): MaintenanceSettings {
    if (typeof window === 'undefined') return DEFAULT_MAINTENANCE_SETTINGS
    try {
        const raw = localStorage.getItem(MAINTENANCE_STORAGE_KEY)
        if (!raw) return DEFAULT_MAINTENANCE_SETTINGS
        const parsed = JSON.parse(raw)
        return {
            globalMaintenance: Boolean(parsed.globalMaintenance),
            maintenanceMessage:
                typeof parsed.maintenanceMessage === 'string' && parsed.maintenanceMessage.trim()
                    ? parsed.maintenanceMessage
                    : DEFAULT_MAINTENANCE_SETTINGS.maintenanceMessage,
            estimatedFinish: typeof parsed.estimatedFinish === 'string' ? parsed.estimatedFinish : '',
            maintenancePages:
                parsed.maintenancePages && typeof parsed.maintenancePages === 'object'
                    ? parsed.maintenancePages
                    : {},
        }
    } catch {
        return DEFAULT_MAINTENANCE_SETTINGS
    }
}

export function writeLocalMaintenanceSettings(settings: MaintenanceSettings) {
    if (typeof window === 'undefined') return
    try {
        localStorage.setItem(MAINTENANCE_STORAGE_KEY, JSON.stringify(settings))
        window.dispatchEvent(new CustomEvent(MAINTENANCE_EVENT_NAME, { detail: settings }))
    } catch {
        // Ignore storage quota errors
    }
}

function getSupabaseBrowser() {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
        return null
    }
    return createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    )
}

export async function fetchMaintenanceSettings(): Promise<MaintenanceSettings> {
    const local = readLocalMaintenanceSettings()
    const supabase = getSupabaseBrowser()
    if (!supabase) return local

    try {
        const { data, error } = await supabase
            .from('site_settings')
            .select('value')
            .eq('key', 'maintenance_config')
            .maybeSingle()

        if (!error && data?.value) {
            const merged: MaintenanceSettings = {
                ...DEFAULT_MAINTENANCE_SETTINGS,
                ...data.value,
                maintenancePages: {
                    ...(data.value.maintenancePages || {}),
                },
            }
            writeLocalMaintenanceSettings(merged)
            return merged
        }
    } catch {
        // Fallback to localStorage if table does not exist
    }
    return local
}

export async function saveMaintenanceSettings(
    settings: MaintenanceSettings
): Promise<{ syncedToSupabase: boolean }> {
    writeLocalMaintenanceSettings(settings)
    const supabase = getSupabaseBrowser()
    if (!supabase) return { syncedToSupabase: false }

    try {
        const { error } = await supabase.from('site_settings').upsert(
            {
                key: 'maintenance_config',
                value: settings,
                updated_at: new Date().toISOString(),
            },
            { onConflict: 'key' }
        )
        return { syncedToSupabase: !error }
    } catch {
        return { syncedToSupabase: false }
    }
}

export function isPathInMaintenance(pathname: string, settings: MaintenanceSettings): boolean {
    if (settings.globalMaintenance) return true
    if (!pathname) return false

    if (pathname === '/ekrafstore' || pathname.startsWith('/ekrafstore/')) {
        return Boolean(settings.maintenancePages['/ekrafstore'])
    }

    return Boolean(settings.maintenancePages[pathname])
}

export function getPublicPageMeta(pathname: string): PublicPageConfig | undefined {
    if (pathname === '/ekrafstore' || pathname.startsWith('/ekrafstore/')) {
        return PUBLIC_PAGES_CONFIG.find((p) => p.path === '/ekrafstore')
    }
    return PUBLIC_PAGES_CONFIG.find((p) => p.path === pathname)
}

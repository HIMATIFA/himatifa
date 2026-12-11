/**
 * Konfigurasi maintenance (murni, tanpa klien Supabase): dipakai server untuk
 * membaca pengaturan dan oleh komponen klien untuk menentukan halaman terdampak.
 */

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

/** Gabungkan nilai tersimpan di site_settings dengan bawaan secara aman. */
export function mergeMaintenanceSettings(stored: unknown): MaintenanceSettings {
    if (!stored || typeof stored !== 'object') return DEFAULT_MAINTENANCE_SETTINGS
    const value = stored as Record<string, unknown>
    const pages = value.maintenancePages && typeof value.maintenancePages === 'object' ? value.maintenancePages : {}
    return {
        globalMaintenance: value.globalMaintenance === true,
        maintenanceMessage:
            typeof value.maintenanceMessage === 'string' && value.maintenanceMessage.trim()
                ? value.maintenanceMessage.slice(0, 500)
                : DEFAULT_MAINTENANCE_SETTINGS.maintenanceMessage,
        estimatedFinish: typeof value.estimatedFinish === 'string' ? value.estimatedFinish.slice(0, 40) : '',
        maintenancePages: Object.fromEntries(
            Object.entries(pages as Record<string, unknown>).filter(([path, on]) => path.startsWith('/') && on === true)
        ) as Record<string, boolean>,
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

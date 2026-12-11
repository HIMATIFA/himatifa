'use server'

import { updateTag } from 'next/cache'
import { getAuthorizedStaff } from '@/lib/auth/staff'
import { SITE_SETTINGS_TAG } from '@/lib/content/site-settings.server'

/**
 * Dipanggil halaman Pengaturan setelah admin menyimpan site_settings: cache
 * pengaturan publik di server langsung kedaluwarsa sehingga perubahan (kontak,
 * fitur, maintenance) tampil seketika ke semua pengunjung.
 */
export async function refreshPublicSiteSettingsAction(): Promise<{ ok: boolean }> {
    const staff = await getAuthorizedStaff(['medkom'])
    if (!staff) return { ok: false }
    updateTag(SITE_SETTINGS_TAG)
    return { ok: true }
}

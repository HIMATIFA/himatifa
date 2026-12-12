'use client'

import { createContext, useContext } from 'react'
import { DEFAULT_SITE_FEATURES, DEFAULT_SITE_PROFILE, type SiteFeatures, type SiteProfile } from '@/lib/content/site-profile'
import { DEFAULT_MAINTENANCE_SETTINGS, type MaintenanceSettings } from '@/lib/content/maintenance'
import { DEFAULT_SITE_CONTENT, type SiteContent } from '@/lib/content/site-content'

export interface SiteSettingsValue {
    profile: SiteProfile
    features: SiteFeatures
    maintenance: MaintenanceSettings
    content: SiteContent
}

const SiteSettingsContext = createContext<SiteSettingsValue>({
    profile: DEFAULT_SITE_PROFILE,
    features: DEFAULT_SITE_FEATURES,
    maintenance: DEFAULT_MAINTENANCE_SETTINGS,
    content: DEFAULT_SITE_CONTENT,
})

/** Menyalurkan pengaturan publik yang dibaca server ke komponen klien (tanpa fetch di browser). */
export function SiteSettingsProvider({ value, children }: { value: SiteSettingsValue; children: React.ReactNode }) {
    return <SiteSettingsContext.Provider value={value}>{children}</SiteSettingsContext.Provider>
}

export function useSiteProfile(): SiteProfile {
    return useContext(SiteSettingsContext).profile
}

export function useSiteFeatures(): SiteFeatures {
    return useContext(SiteSettingsContext).features
}

export function useMaintenanceSettings(): MaintenanceSettings {
    return useContext(SiteSettingsContext).maintenance
}

/** Konten yang dikelola Medkominfo (pengumuman, FAQ, showcase, brand kit). */
export function useSiteContent(): SiteContent {
    return useContext(SiteSettingsContext).content
}

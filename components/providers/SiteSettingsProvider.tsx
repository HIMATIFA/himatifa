'use client'

import { createContext, useContext } from 'react'
import { DEFAULT_SITE_FEATURES, DEFAULT_SITE_PROFILE, type SiteFeatures, type SiteProfile } from '@/lib/content/site-profile'
import { DEFAULT_MAINTENANCE_SETTINGS, type MaintenanceSettings } from '@/lib/content/maintenance'

export interface SiteSettingsValue {
    profile: SiteProfile
    features: SiteFeatures
    maintenance: MaintenanceSettings
}

const SiteSettingsContext = createContext<SiteSettingsValue>({
    profile: DEFAULT_SITE_PROFILE,
    features: DEFAULT_SITE_FEATURES,
    maintenance: DEFAULT_MAINTENANCE_SETTINGS,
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

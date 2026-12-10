'use client'

import { useEffect, useState } from 'react'
import { getPublicClient } from '@/lib/supabase/public'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { DEFAULT_SITE_PROFILE, mergeSiteProfile, type SiteProfile } from '@/lib/content/site-profile'

let cached: SiteProfile | null = null
let inflight: Promise<SiteProfile> | null = null

function loadSiteProfile(): Promise<SiteProfile> {
    if (cached) return Promise.resolve(cached)
    if (!inflight) {
        inflight = (async () => {
            if (!isSupabaseConfigured()) return DEFAULT_SITE_PROFILE
            const { data, error } = await getPublicClient()
                .from('site_settings')
                .select('value')
                .eq('key', 'site_profile')
                .maybeSingle()
            const profile = error ? DEFAULT_SITE_PROFILE : mergeSiteProfile(data?.value)
            cached = profile
            return profile
        })().catch(() => DEFAULT_SITE_PROFILE)
    }
    return inflight
}

/** Profil situs (kontak & media sosial) dari Pengaturan admin; bawaan dipakai selama memuat. */
export function useSiteProfile(): SiteProfile {
    const [profile, setProfile] = useState<SiteProfile>(cached ?? DEFAULT_SITE_PROFILE)
    useEffect(() => {
        let active = true
        loadSiteProfile().then((p) => active && setProfile(p))
        return () => {
            active = false
        }
    }, [])
    return profile
}

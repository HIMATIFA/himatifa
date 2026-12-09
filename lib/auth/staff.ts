import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { hasRole, homePathFor, normalizeRole, type AppRole } from '@/lib/security/roles'

export interface StaffSession {
    userId: string
    email: string | null
    role: AppRole
    fullName: string | null
    aal: 'aal1' | 'aal2'
    mfaEnrolled: boolean
    mfaRequired: boolean
}

export type StaffSessionState =
    | { status: 'anonymous' }
    | { status: 'no_profile' }
    | { status: 'mfa_challenge' }
    | { status: 'mfa_enrollment' }
    | { status: 'ok'; session: StaffSession }

/**
 * Status sesi staf untuk request ini (di-cache per request). Identitas diverifikasi
 * ke Supabase Auth (`getUser`), role diambil dari tabel `profiles`, dan kebijakan
 * MFA diperiksa (AAL2 wajib bila user punya faktor MFA atau MFA diwajibkan admin).
 */
export const getStaffSessionState = cache(async (): Promise<StaffSessionState> => {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()
    if (!user) return { status: 'anonymous' }

    const [{ data: profile }, aalResult, policyResult] = await Promise.all([
        supabase.from('profiles').select('role, full_name').eq('id', user.id).maybeSingle(),
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
        supabase.rpc('staff_security_policy'),
    ])

    const role = normalizeRole(profile?.role)
    if (!profile || !role) return { status: 'no_profile' }

    const currentLevel = aalResult.data?.currentLevel === 'aal2' ? 'aal2' : 'aal1'
    const nextLevel = aalResult.data?.nextLevel
    const mfaEnrolled = nextLevel === 'aal2'
    const mfaRequired = Boolean((policyResult.data as { requireMfaForStaff?: boolean } | null)?.requireMfaForStaff)

    if (mfaEnrolled && currentLevel !== 'aal2') return { status: 'mfa_challenge' }
    if (mfaRequired && !mfaEnrolled) return { status: 'mfa_enrollment' }

    return {
        status: 'ok',
        session: {
            userId: user.id,
            email: user.email ?? null,
            role,
            fullName: (profile.full_name as string | null) ?? null,
            aal: currentLevel,
            mfaEnrolled,
            mfaRequired,
        },
    }
})

/** Wajib login sebagai staf (role apa pun) + memenuhi kebijakan MFA. */
export async function requireStaff(): Promise<StaffSession> {
    const state = await getStaffSessionState()
    switch (state.status) {
        case 'anonymous':
            redirect('/login')
        case 'no_profile':
            redirect('/login?error=akses')
        case 'mfa_challenge':
            redirect('/login/mfa')
        case 'mfa_enrollment':
            redirect('/login/mfa/setup?wajib=1')
        case 'ok':
            return state.session
    }
}

/** Wajib salah satu role (admin selalu lolos). Role lain diarahkan ke beranda role-nya. */
export async function requireRole(allowed: readonly AppRole[]): Promise<StaffSession> {
    const session = await requireStaff()
    if (!hasRole(session.role, allowed)) {
        redirect(homePathFor(session.role))
    }
    return session
}

/** Untuk Server Action: kembalikan null alih-alih redirect. */
export async function getAuthorizedStaff(allowed: readonly AppRole[]): Promise<StaffSession | null> {
    const state = await getStaffSessionState()
    if (state.status !== 'ok') return null
    return hasRole(state.session.role, allowed) ? state.session : null
}

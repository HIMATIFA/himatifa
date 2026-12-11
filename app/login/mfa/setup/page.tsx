import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getStaffSessionState } from '@/lib/auth/staff'
import { homePathFor } from '@/lib/security/roles'
import MfaSetup from './MfaSetup'

export const metadata: Metadata = {
    title: 'Keamanan Akun — MFA',
    robots: { index: false, follow: false },
}

export default async function MfaSetupPage({
    searchParams,
}: {
    searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
    const params = await searchParams
    const state = await getStaffSessionState()

    if (state.status === 'anonymous') redirect('/login')
    if (state.status === 'no_profile') redirect('/login?error=akses')
    // Faktor yang sudah ada harus diverifikasi dulu sebelum dikelola.
    if (state.status === 'mfa_challenge') redirect('/login/mfa')

    const required = state.status === 'mfa_enrollment' || params.wajib === '1'
    const session = state.status === 'ok' ? state.session : null

    return (
        <MfaSetup
            required={required}
            enrolled={Boolean(session?.mfaEnrolled)}
            policyRequired={Boolean(session?.mfaRequired) || state.status === 'mfa_enrollment'}
            homePath={session ? homePathFor(session.role) : '/login'}
        />
    )
}

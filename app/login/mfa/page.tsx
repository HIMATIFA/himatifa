import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getStaffSessionState } from '@/lib/auth/staff'
import { safeNextPath } from '@/lib/security/roles'
import MfaChallenge from './MfaChallenge'

export const metadata: Metadata = {
    title: 'Verifikasi Dua Langkah',
    robots: { index: false, follow: false },
}

export default async function MfaChallengePage({
    searchParams,
}: {
    searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
    const params = await searchParams
    const next = typeof params.next === 'string' ? params.next : undefined
    const state = await getStaffSessionState()

    if (state.status === 'anonymous') redirect('/login')
    if (state.status === 'no_profile') redirect('/login?error=akses')
    if (state.status === 'mfa_enrollment') redirect('/login/mfa/setup?wajib=1')
    if (state.status === 'ok') redirect(safeNextPath(next, state.session.role))

    return <MfaChallenge next={next} />
}

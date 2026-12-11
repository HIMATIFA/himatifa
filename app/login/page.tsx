import { redirect } from 'next/navigation'
import { getStaffSessionState } from '@/lib/auth/staff'
import { safeNextPath } from '@/lib/security/roles'
import LoginForm from './LoginForm'

const NOTICES: Record<string, string> = {
    akses: 'Akun Anda tidak memiliki hak akses pengurus. Hubungi Admin.',
    sesi: 'Sesi Anda telah berakhir. Silakan masuk kembali.',
}

export default async function LoginPage({
    searchParams,
}: {
    searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
    const params = await searchParams
    const next = typeof params.next === 'string' ? params.next : undefined
    const error = typeof params.error === 'string' ? params.error : undefined

    // Pengguna yang sudah login tidak perlu melihat form login lagi.
    const state = await getStaffSessionState()
    if (state.status === 'ok') redirect(safeNextPath(next, state.session.role))
    if (state.status === 'mfa_challenge') redirect('/login/mfa')
    if (state.status === 'mfa_enrollment') redirect('/login/mfa/setup?wajib=1')

    return <LoginForm next={next} notice={error ? (NOTICES[error] ?? null) : null} />
}

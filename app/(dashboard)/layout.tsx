import type { Metadata } from 'next'
import { requireStaff } from '@/lib/auth/staff'
import DashboardShell from './DashboardShell'

export const metadata: Metadata = {
    title: {
        default: 'Dashboard SIM HIMATIFA',
        template: '%s | SIM HIMATIFA',
    },
    robots: {
        index: false,
        follow: false,
    },
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
    // Verifikasi identitas (Supabase Auth), role (profiles) & kebijakan MFA di server.
    const session = await requireStaff()

    return (
        <DashboardShell
            userRole={session.role}
            userName={session.fullName}
            userEmail={session.email}
            mfaEnrolled={session.mfaEnrolled}
        >
            {children}
        </DashboardShell>
    )
}

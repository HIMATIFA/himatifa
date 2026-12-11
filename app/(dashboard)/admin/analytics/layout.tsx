import { requireRole } from '@/lib/auth/staff'

// Otorisasi server-side: admin & Kepala Departemen MEDKOMINFO.
export default async function AdminAnalyticsLayout({ children }: { children: React.ReactNode }) {
    await requireRole(['medkom'])
    return <>{children}</>
}

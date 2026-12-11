import { requireRole } from '@/lib/auth/staff'

// Otorisasi server-side: admin & sekum.
export default async function SekumPresensiLayout({ children }: { children: React.ReactNode }) {
    await requireRole(['sekum'])
    return <>{children}</>
}

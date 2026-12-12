import { requireRole } from '@/lib/auth/staff'

// Otorisasi server-side: hanya admin (Ketua Himpunan).
export default async function AdminOverviewLayout({ children }: { children: React.ReactNode }) {
    await requireRole([])
    return <>{children}</>
}

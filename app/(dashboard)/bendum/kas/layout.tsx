import { requireRole } from '@/lib/auth/staff'

// Otorisasi server-side: admin & bendum.
export default async function BendumKasLayout({ children }: { children: React.ReactNode }) {
    await requireRole(['bendum'])
    return <>{children}</>
}

import { requireRole } from '@/lib/auth/staff'

// Otorisasi server-side: admin, sekum & bendum.
export default async function BendumLpjLayout({ children }: { children: React.ReactNode }) {
    await requireRole(['sekum', 'bendum'])
    return <>{children}</>
}

import { requireRole } from '@/lib/auth/staff'

// Otorisasi server-side: hanya admin.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
    await requireRole([])
    return <>{children}</>
}

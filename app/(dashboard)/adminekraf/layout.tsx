import { requireRole } from '@/lib/auth/staff'

// Otorisasi server-side: admin & adminekraf.
export default async function AdminEkrafLayout({ children }: { children: React.ReactNode }) {
    await requireRole(['adminekraf'])
    return <>{children}</>
}

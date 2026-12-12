import { requireRole } from '@/lib/auth/staff'

// Otorisasi server-side: hanya admin (Ketua Himpunan).
export default async function AdminPengaturanLayout({ children }: { children: React.ReactNode }) {
    await requireRole([])
    return <>{children}</>
}

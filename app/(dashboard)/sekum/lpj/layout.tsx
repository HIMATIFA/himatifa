import { requireRole } from '@/lib/auth/staff'

// Otorisasi server-side: admin, sekum & bendum (verifikasi anggaran).
export default async function SekumLpjLayout({ children }: { children: React.ReactNode }) {
    await requireRole(['sekum', 'bendum'])
    return <>{children}</>
}

import { requireRole } from '@/lib/auth/staff'

// Otorisasi server-side: admin, sekum & bendum (bendum hanya LPJ, dibatasi layout anak).
export default async function SekumLayout({ children }: { children: React.ReactNode }) {
    await requireRole(['sekum', 'bendum'])
    return <>{children}</>
}

import { requireRole } from '@/lib/auth/staff'

// Otorisasi server-side: admin & bendum (LPJ diatur di layout /bendum/lpj).
export default async function BendumLayout({ children }: { children: React.ReactNode }) {
    await requireRole(['bendum', 'sekum'])
    return <>{children}</>
}

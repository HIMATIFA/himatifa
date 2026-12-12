import { requireRole } from '@/lib/auth/staff'

// Otorisasi server-side: admin & Kepala Departemen MEDKOMINFO (staf tidak).
export default async function MedkomKadepLayout({ children }: { children: React.ReactNode }) {
    await requireRole(['medkom'])
    return <>{children}</>
}

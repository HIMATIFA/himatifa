import { requireRole } from '@/lib/auth/staff'

// Otorisasi server-side: admin & MEDKOMINFO (Kepala Departemen + staf). Modul
// khusus Kepala Departemen dibatasi lagi oleh layout di segmennya.
export default async function MedkomLayout({ children }: { children: React.ReactNode }) {
    await requireRole(['medkom', 'medkom_staf'])
    return <>{children}</>
}

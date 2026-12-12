import { requireRole } from '@/lib/auth/staff'

// Otorisasi server-side: admin & MEDKOMINFO. Halaman yang lebih sempit dibatasi
// lagi oleh layout di masing-masing segmen (matriks lengkap: lib/security/roles.ts).
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
    await requireRole(['medkom', 'medkom_staf'])
    return <>{children}</>
}

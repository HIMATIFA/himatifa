'use client'

import { createContext, useContext } from 'react'
import { normalizeRole, type AppRole } from '@/lib/security/roles'

// Role staf yang sudah diverifikasi server (layout dashboard) untuk komponen klien.
// Hanya untuk menyesuaikan tampilan; otorisasi data tetap ditegakkan RLS.
const StaffRoleContext = createContext<AppRole | null>(null)

export function StaffRoleProvider({ role, children }: { role: string; children: React.ReactNode }) {
    return <StaffRoleContext.Provider value={normalizeRole(role)}>{children}</StaffRoleContext.Provider>
}

export function useStaffRole(): AppRole | null {
    return useContext(StaffRoleContext)
}

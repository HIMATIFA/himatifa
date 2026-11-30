import { MaintenanceModal } from '@/components/layout/MaintenanceModal'

export default function Layout({ children }: { children: React.ReactNode }) {
    return (
        <>
            {children}
            <MaintenanceModal />
        </>
    )
}

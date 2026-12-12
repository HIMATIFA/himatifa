'use client'

import { useState, useEffect, useMemo, useTransition } from 'react'
import { getBrowserClient } from '@/lib/supabase/browser'
import {
    LayoutDashboard,
    Newspaper,
    CalendarDays,
    Users,
    Settings,
    Image as ImageIcon,
    BarChart3,
    Folders,
    LogOut,
    Loader2,
    FileText,
    ClipboardList,
    Wallet,
    Receipt,
    Store,
    FileCheck2,
    X,
    ShieldCheck,
    MessageSquareText,
    Inbox,
    History,
    Share2,
    Megaphone,
    CalendarRange,
    BellRing,
    LayoutTemplate,
    Palette
} from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { logoutAction } from '@/app/actions/auth'

export type UserRole = 'admin' | 'sekum' | 'bendum' | 'adminekraf' | 'ekraf' | 'medkom' | 'medkom_staf'

interface NavItem {
    id: string
    label: string
    path: string
    icon: React.ElementType
    roles?: UserRole[]
    count?: number
    isUnreadAlert?: boolean
}

interface NavSection {
    title: string
    roles: UserRole[]
    items: NavItem[]
}

interface SidebarProps {
    isCollapsed: boolean
    isMobileOpen?: boolean
    onCloseMobile?: () => void
    userRole?: UserRole
    userName?: string | null
    userEmail?: string | null
}

export const roleDetails: Record<string, { name: string; title: string; badgeBg: string; textColor: string; avatar: string; homePath: string }> = {
    admin: {
        name: 'Super Administrator',
        title: 'Super Administrator',
        badgeBg: 'bg-blue-100 text-blue-700 border-blue-200',
        textColor: 'text-blue-600',
        avatar: 'https://api.dicebear.com/7.x/notionists/svg?seed=Admin',
        homePath: '/admin'
    },
    sekum: {
        name: 'Sekretaris Umum',
        title: 'Sekretaris Umum',
        badgeBg: 'bg-indigo-100 text-indigo-700 border-indigo-200',
        textColor: 'text-indigo-600',
        avatar: 'https://api.dicebear.com/7.x/notionists/svg?seed=Sekum',
        homePath: '/sekum/surat'
    },
    bendum: {
        name: 'Bendahara Umum',
        title: 'Bendahara Umum',
        badgeBg: 'bg-emerald-100 text-emerald-700 border-emerald-200',
        textColor: 'text-emerald-600',
        avatar: 'https://api.dicebear.com/7.x/notionists/svg?seed=Bendum',
        homePath: '/bendum/kas'
    },
    adminekraf: {
        name: 'Admin Ekraf',
        title: 'Admin Ekraf',
        badgeBg: 'bg-amber-100 text-amber-700 border-amber-200',
        textColor: 'text-amber-600',
        avatar: 'https://api.dicebear.com/7.x/notionists/svg?seed=Ekraf',
        homePath: '/adminekraf'
    },
    medkom: {
        name: 'Kadep Medkominfo',
        title: 'Kepala Departemen Medkominfo',
        badgeBg: 'bg-rose-100 text-rose-700 border-rose-200',
        textColor: 'text-rose-600',
        avatar: 'https://api.dicebear.com/7.x/notionists/svg?seed=Medkom',
        homePath: '/admin/berita'
    },
    medkom_staf: {
        name: 'Staf Medkominfo',
        title: 'Staf Medkominfo',
        badgeBg: 'bg-rose-100 text-rose-700 border-rose-200',
        textColor: 'text-rose-600',
        avatar: 'https://api.dicebear.com/7.x/notionists/svg?seed=MedkomStaf',
        homePath: '/admin/berita'
    },
    ekraf: {
        name: 'Admin Ekraf',
        title: 'Admin Ekraf',
        badgeBg: 'bg-amber-100 text-amber-700 border-amber-200',
        textColor: 'text-amber-600',
        avatar: 'https://api.dicebear.com/7.x/notionists/svg?seed=Ekraf',
        homePath: '/adminekraf'
    }
}

export default function Sidebar({
                                    isCollapsed,
                                    isMobileOpen = false,
                                    onCloseMobile,
                                    userRole = 'admin',
                                    userName,
                                    userEmail
                                }: SidebarProps) {
    const pathname = usePathname()
    const [isPending, startTransition] = useTransition()

    const [realtimeCounts, setRealtimeCounts] = useState({
        berita: 0,
        beritaReview: 0,
        agenda: 0,
        aspirasiUnread: 0,
        pesanBaru: 0,
        permintaanBaru: 0,
    })

    const supabase = useMemo(
        () =>
            getBrowserClient(),
        []
    )

    const normalizedRole: UserRole = userRole === 'ekraf' ? 'adminekraf' : userRole
    const currentProfile = roleDetails[normalizedRole] || roleDetails.admin
    const displayName = userName || userEmail || currentProfile.name

    useEffect(() => {
        if (!['admin', 'medkom', 'medkom_staf'].includes(normalizedRole)) return

        // Tabel yang tidak boleh dibaca role ini dikembalikan RLS sebagai 0 baris.
        const fetchCounts = async () => {
            const [beritaRes, reviewRes, agendaRes, aspirasiRes, pesanRes, permintaanRes] = await Promise.all([
                supabase.from('berita').select('id', { count: 'exact', head: true }),
                supabase.from('berita').select('id', { count: 'exact', head: true }).eq('status', 'Review'),
                supabase.from('agenda').select('id', { count: 'exact', head: true }),
                supabase
                    .from('aspirasi')
                    .select('id', { count: 'exact', head: true })
                    .eq('status', 'Menunggu'),
                supabase
                    .from('contact_messages')
                    .select('id', { count: 'exact', head: true })
                    .eq('status', 'Baru'),
                supabase
                    .from('publication_requests')
                    .select('id', { count: 'exact', head: true })
                    .eq('status', 'Baru'),
            ])

            setRealtimeCounts({
                berita: beritaRes.count ?? 0,
                beritaReview: reviewRes.count ?? 0,
                agenda: agendaRes.count ?? 0,
                aspirasiUnread: aspirasiRes.count ?? 0,
                pesanBaru: pesanRes.count ?? 0,
                permintaanBaru: permintaanRes.count ?? 0,
            })
        }

        fetchCounts()

        const channel = supabase
            .channel('sidebar-realtime-counts')
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'berita' },
                () => fetchCounts()
            )
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'agenda' },
                () => fetchCounts()
            )
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'aspirasi' },
                () => fetchCounts()
            )
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'contact_messages' },
                () => fetchCounts()
            )
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'publication_requests' },
                () => fetchCounts()
            )
            .subscribe()

        return () => {
            supabase.removeChannel(channel)
        }
    }, [supabase, normalizedRole])

    const handleLogout = () => {
        startTransition(async () => {
            await logoutAction()
        })
    }

    const isActive = (path: string) => {
        if (path === '/admin') return pathname === '/admin'
        return pathname.startsWith(path)
    }

    const hasPendingReview = normalizedRole !== 'medkom_staf' && realtimeCounts.beritaReview > 0

    const masterNavSections: NavSection[] = [
        {
            title: 'Overview',
            roles: ['admin', 'medkom'],
            items: [
                { id: 'dashboard', label: 'Dashboard Overview', path: '/admin', icon: LayoutDashboard, roles: ['admin'] },
                { id: 'analytics', label: 'Site Analytics', path: '/admin/analytics', icon: BarChart3 },
            ],
        },
        {
            title: 'Sekretariat (Sekum)',
            roles: ['admin', 'sekum'],
            items: [
                { id: 'lpj', label: 'LPJ & Anggaran', path: '/sekum/lpj', icon: Receipt },
                { id: 'surat', label: 'Persuratan & SK', path: '/sekum/surat', icon: FileText },
                { id: 'presensi', label: 'Presensi Pengurus', path: '/sekum/presensi', icon: FileCheck2 },
                { id: 'notulensi', label: 'Notulensi Rapat', path: '/sekum/notulensi', icon: ClipboardList },
            ],
        },
        {
            title: 'Keuangan (Bendum)',
            roles: ['admin', 'bendum'],
            items: [
                { id: 'kas', label: 'Kas Organisasi', path: '/bendum/kas', icon: Wallet },
                { id: 'lpj-bendum', label: 'Verifikasi LPJ', path: '/sekum/lpj', icon: Receipt, roles: ['bendum'] },
            ],
        },
        {
            title: 'Ekonomi Kreatif',
            roles: ['admin', 'adminekraf', 'ekraf'],
            items: [
                { id: 'adminekraf', label: 'Manajemen Ekraf', path: '/adminekraf', icon: Store },
            ],
        },
        {
            title: 'Content & Media',
            roles: ['admin', 'medkom', 'medkom_staf'],
            items: [
                {
                    id: 'berita',
                    label: 'Artikel & Berita',
                    path: '/admin/berita',
                    icon: Newspaper,
                    // Penyetuju melihat jumlah naskah yang menunggu review.
                    count: hasPendingReview ? realtimeCounts.beritaReview : realtimeCounts.berita,
                    isUnreadAlert: hasPendingReview,
                },
                {
                    id: 'agenda',
                    label: 'Agenda Kegiatan',
                    path: '/admin/agenda',
                    icon: CalendarDays,
                    count: realtimeCounts.agenda,
                    roles: ['admin', 'medkom'],
                },
                { id: 'bph', label: 'Struktur BPH', path: '/admin/bph', icon: Users, roles: ['admin'] },
                { id: 'kategori', label: 'Kategori Modul', path: '/admin/kategori', icon: Folders, roles: ['admin', 'medkom'] },
                {
                    id: 'aspirasi',
                    roles: ['admin', 'medkom'],
                    label: 'Aspirasi Masuk',
                    path: '/admin/aspirasi',
                    icon: MessageSquareText,
                    count: realtimeCounts.aspirasiUnread > 0 ? realtimeCounts.aspirasiUnread : undefined,
                    isUnreadAlert: realtimeCounts.aspirasiUnread > 0,
                },
                {
                    id: 'pesan',
                    roles: ['admin', 'medkom'],
                    label: 'Pesan Kontak',
                    path: '/admin/pesan',
                    icon: Inbox,
                    count: realtimeCounts.pesanBaru > 0 ? realtimeCounts.pesanBaru : undefined,
                    isUnreadAlert: realtimeCounts.pesanBaru > 0,
                },
            ],
        },
        {
            title: 'Medkominfo',
            roles: ['admin', 'medkom', 'medkom_staf'],
            items: [
                {
                    id: 'permintaan',
                    label: 'Permintaan Publikasi',
                    path: '/medkom/permintaan',
                    icon: Megaphone,
                    count: realtimeCounts.permintaanBaru > 0 ? realtimeCounts.permintaanBaru : undefined,
                    isUnreadAlert: realtimeCounts.permintaanBaru > 0,
                },
                { id: 'kalender', label: 'Kalender Konten', path: '/medkom/kalender', icon: CalendarRange },
                { id: 'media', label: 'Media Library', path: '/admin/media', icon: ImageIcon },
                { id: 'sosial', label: 'Media Sosial', path: '/medkom/sosial', icon: Share2, roles: ['admin', 'medkom'] },
                { id: 'pengumuman', label: 'Pengumuman', path: '/medkom/pengumuman', icon: BellRing, roles: ['admin', 'medkom'] },
                { id: 'konten', label: 'FAQ & Showcase', path: '/medkom/konten', icon: LayoutTemplate, roles: ['admin', 'medkom'] },
                { id: 'brand-kit', label: 'Brand Kit', path: '/medkom/brand-kit', icon: Palette, roles: ['admin', 'medkom'] },
            ],
        },
        {
            title: 'System',
            roles: ['admin'],
            items: [
                { id: 'pengaturan', label: 'Pengaturan Web', path: '/admin/pengaturan', icon: Settings },
                { id: 'audit', label: 'Audit Log', path: '/admin/audit', icon: History },
            ],
        },
    ]

    const filteredSections = masterNavSections
        .filter((section) => section.roles.includes(normalizedRole))
        .map((section) => ({
            ...section,
            items: section.items.filter((item) => !item.roles || item.roles.includes(normalizedRole)),
        }))
        .filter((section) => section.items.length > 0)

    const renderNavContent = (collapsed: boolean, onNavClick?: () => void) => (
        <>
            <div
                className={`flex h-16 shrink-0 items-center justify-between border-b border-slate-100 ${
                    collapsed ? 'justify-center px-2' : 'gap-3 px-6'
                }`}
            >
                <div className="flex items-center gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 font-extrabold text-white shadow-xs">
                        <span>H</span>
                    </div>
                    {!collapsed && (
                        <div className="overflow-hidden whitespace-nowrap">
                            <h1 className="text-xs font-black tracking-wider text-slate-900 uppercase">
                                SIM HIMATIFA
                            </h1>
                            <p className="text-[10px] font-semibold text-slate-400">Workspace Management</p>
                        </div>
                    )}
                </div>

                {onNavClick && (
                    <button
                        onClick={onCloseMobile}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900 md:hidden cursor-pointer"
                        aria-label="Tutup menu"
                    >
                        <X className="size-5" />
                    </button>
                )}
            </div>

            {!collapsed && (
                <div className="px-3 pt-3">
                    <div className="flex w-full items-center gap-2.5 rounded-xl border border-slate-200/90 bg-slate-50/80 px-3 py-2.5">
                        <ShieldCheck className={`size-4 shrink-0 ${currentProfile.textColor}`} />
                        <div className="truncate">
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Akses Peran Aktif</p>
                            <p className="text-xs font-bold text-slate-900 truncate">{currentProfile.title}</p>
                        </div>
                    </div>
                </div>
            )}

            <div className="flex-1 overflow-y-auto px-3 py-4 scrollbar-none space-y-5">
                {filteredSections.map((section, idx) => (
                    <div key={idx}>
                        {!collapsed && (
                            <p className="mb-2 px-3 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                                {section.title}
                            </p>
                        )}
                        <div className="space-y-1">
                            {section.items.map((item) => {
                                const active = isActive(item.path)

                                return (
                                    <Link
                                        key={item.id}
                                        href={item.path}
                                        onClick={onNavClick}
                                        title={collapsed ? item.label : undefined}
                                        className={`group/btn relative flex items-center rounded-xl py-2.5 text-xs font-bold transition-all ${
                                            collapsed ? 'justify-center px-0' : 'justify-between px-3'
                                        } ${
                                            active
                                                ? 'bg-blue-50 text-blue-600 shadow-2xs'
                                                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                                        }`}
                                    >
                                        <div className={`flex items-center ${collapsed ? '' : 'gap-3'}`}>
                                            <div className="relative">
                                                <item.icon
                                                    className={`size-4 shrink-0 transition-colors ${
                                                        active
                                                            ? 'text-blue-600'
                                                            : 'text-slate-400 group-hover/btn:text-slate-600'
                                                    }`}
                                                />
                                                {collapsed && item.isUnreadAlert && (
                                                    <span className="absolute -right-1 -top-1 size-2 rounded-full bg-rose-500 ring-2 ring-white" />
                                                )}
                                            </div>
                                            {!collapsed && <span>{item.label}</span>}
                                        </div>

                                        {!collapsed && item.count !== undefined && (
                                            <span
                                                className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                                                    item.isUnreadAlert
                                                        ? 'bg-rose-500 text-white'
                                                        : active
                                                            ? 'bg-blue-100 text-blue-700'
                                                            : 'bg-slate-100 text-slate-500'
                                                }`}
                                            >
                                                {item.count}
                                            </span>
                                        )}
                                    </Link>
                                )
                            })}
                        </div>
                    </div>
                ))}
            </div>

            <div className="border-t border-slate-100 p-3">
                <div
                    className={`flex items-center rounded-xl p-2 transition-colors hover:bg-slate-50 ${
                        collapsed ? 'flex-col justify-center gap-2' : 'gap-3'
                    }`}
                >
                    <div className="size-9 shrink-0 overflow-hidden rounded-full border border-slate-200 bg-slate-100">
                        <img
                            src={`https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(displayName)}`}
                            alt="User Avatar"
                            className="size-full object-cover"
                        />
                    </div>

                    {!collapsed && (
                        <div className="flex-1 overflow-hidden">
                            <p className="truncate text-xs font-bold text-slate-900">{displayName}</p>
                            <p className="truncate text-[10px] font-semibold text-slate-400">
                                {currentProfile.title}
                            </p>
                        </div>
                    )}

                    <button
                        type="button"
                        onClick={handleLogout}
                        disabled={isPending}
                        title="Keluar dari akun"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 transition cursor-pointer"
                    >
                        {isPending ? (
                            <Loader2 className="size-4 animate-spin text-red-600" />
                        ) : (
                            <LogOut className="size-4" />
                        )}
                    </button>
                </div>
            </div>
        </>
    )

    return (
        <>
            <aside
                className={`hidden md:flex shrink-0 flex-col border-r border-slate-200 bg-white transition-all duration-300 ease-in-out ${
                    isCollapsed ? 'w-20' : 'w-[280px]'
                }`}
            >
                {renderNavContent(isCollapsed)}
            </aside>

            {isMobileOpen && (
                <div className="fixed inset-0 z-50 flex md:hidden">
                    <div
                        className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity"
                        onClick={onCloseMobile}
                    />
                    <aside className="relative flex w-[280px] max-w-[85vw] flex-col bg-white shadow-2xl z-10">
                        {renderNavContent(false, onCloseMobile)}
                    </aside>
                </div>
            )}
        </>
    )
}
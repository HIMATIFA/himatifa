'use client'

import { useState, useEffect } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { showCrudToast } from '@/app/utils/swal'
import { friendlyDbError } from '@/lib/security/db-errors'
import { getBrowserClient } from '@/lib/supabase/browser'
import {
    DEFAULT_MAINTENANCE_SETTINGS,
    PUBLIC_PAGES_CONFIG,
    fetchMaintenanceSettings,
    saveMaintenanceSettings,
    type MaintenanceSettings,
} from '@/app/utils/maintenance'
import { MaintenanceModal } from '@/components/layout/MaintenanceModal'
import { DEFAULT_SITE_FEATURES, DEFAULT_SITE_PROFILE, type SiteProfile } from '@/lib/content/site-profile'
import { mergeSiteProfile, siteProfileSchema } from '@/lib/content/site-profile-schema'
import { refreshPublicSiteSettingsAction } from '@/app/actions/site-settings'
import { firstIssueMessage } from '@/lib/security/validation'
import {
    Save,
    Globe,
    Share2,
    Sliders,
    Mail,
    Phone,
    MapPin,
    Image as ImageIcon,
    ChevronRight,
    Check,
    Wrench,
    Eye,
    Power,
    Clock,
    ExternalLink,
    ShieldCheck
} from 'lucide-react'

export default function AdminPengaturanPage() {
    const [activeTab, setActiveTab] = useState<'umum' | 'branding' | 'sosial' | 'maintenance' | 'sistem'>('umum')
    const [isSaved, setIsSaved] = useState(false)
    const [isSavingMaintenance, setIsSavingMaintenance] = useState(false)
    const [showPreviewModal, setShowPreviewModal] = useState(false)

    const [maintenanceSettings, setMaintenanceSettings] = useState<MaintenanceSettings>(
        DEFAULT_MAINTENANCE_SETTINGS
    )

    useEffect(() => {
        fetchMaintenanceSettings().then((loaded) => {
            setMaintenanceSettings(loaded)
        })
    }, [])

    // Profil & kontak publik (site_settings.site_profile) — tampil di footer & halaman kontak.
    const { social: defaultSocial, ...defaultGeneral } = DEFAULT_SITE_PROFILE
    const [generalSettings, setGeneralSettings] = useState<Omit<SiteProfile, 'social'>>(defaultGeneral)
    const [socialSettings, setSocialSettings] = useState<SiteProfile['social']>(defaultSocial)

    // Sakelar fitur publik (site_settings.site_features) + mode maintenance.
    const [systemSettings, setSystemSettings] = useState({
        maintenanceMode: false,
        allowEventRegistration: DEFAULT_SITE_FEATURES.allowEventRegistration,
    })
    const [saveError, setSaveError] = useState<string | null>(null)

    useEffect(() => {
        getBrowserClient()
            .from('site_settings')
            .select('key, value')
            .in('key', ['site_profile', 'site_features'])
            .then(({ data }) => {
                for (const row of (data as { key: string; value: unknown }[] | null) ?? []) {
                    if (row.key === 'site_profile') {
                        const { social, ...general } = mergeSiteProfile(row.value)
                        setGeneralSettings(general)
                        setSocialSettings(social)
                    } else if (row.key === 'site_features') {
                        const value = row.value as { allowEventRegistration?: boolean } | null
                        setSystemSettings((prev) => ({ ...prev, allowEventRegistration: value?.allowEventRegistration !== false }))
                    }
                }
            })
    }, [])

    // Kebijakan keamanan: kewajiban MFA (TOTP) bagi seluruh pengurus.
    const [requireMfa, setRequireMfa] = useState(false)
    const [isSavingSecurity, setIsSavingSecurity] = useState(false)

    useEffect(() => {
        getBrowserClient()
            .from('site_settings')
            .select('value')
            .eq('key', 'security_config')
            .maybeSingle()
            .then(({ data }) => {
                setRequireMfa(Boolean((data?.value as { requireMfaForStaff?: boolean } | null)?.requireMfaForStaff))
            })
    }, [])

    const handleToggleMfaRequirement = async (next: boolean) => {
        if (next && !confirm('Wajibkan MFA untuk seluruh pengurus? Pengurus tanpa MFA akan diminta mengaktifkannya saat login berikutnya.')) return
        setIsSavingSecurity(true)
        const { error } = await getBrowserClient()
            .from('site_settings')
            .upsert({ key: 'security_config', value: { requireMfaForStaff: next } }, { onConflict: 'key' })
        setIsSavingSecurity(false)
        if (error) {
            showCrudToast(friendlyDbError(error, 'Gagal menyimpan kebijakan keamanan.'), 'error')
            return
        }
        setRequireMfa(next)
        showCrudToast(next ? 'MFA kini wajib untuk seluruh pengurus.' : 'Kewajiban MFA dinonaktifkan.', 'success')
    }

    const handleSave = async (e?: React.FormEvent) => {
        if (e) e.preventDefault()
        setSaveError(null)

        // 1. Validasi profil (tautan wajib https, format email/telepon) sebelum menyentuh database.
        const parsedProfile = siteProfileSchema.safeParse({ ...generalSettings, social: socialSettings })
        if (!parsedProfile.success) {
            const message = firstIssueMessage(parsedProfile.error)
            setSaveError(message)
            showCrudToast(message, 'error')
            if (parsedProfile.error.issues[0]?.path[0] === 'social') setActiveTab('sosial')
            else setActiveTab('umum')
            return
        }

        setIsSavingMaintenance(true)
        const supabase = getBrowserClient()
        const { error: settingsError } = await supabase.from('site_settings').upsert(
            [
                { key: 'site_profile', value: parsedProfile.data },
                { key: 'site_features', value: { allowEventRegistration: systemSettings.allowEventRegistration } },
            ],
            { onConflict: 'key' }
        )

        // 2. Status maintenance.
        const syncedSettings: MaintenanceSettings = {
            ...maintenanceSettings,
            globalMaintenance: systemSettings.maintenanceMode || maintenanceSettings.globalMaintenance,
        }
        const { syncedToSupabase } = await saveMaintenanceSettings(syncedSettings)
        setIsSavingMaintenance(false)

        if (settingsError || !syncedToSupabase) {
            const message = settingsError
                ? friendlyDbError(settingsError, 'Pengaturan gagal disimpan ke database. Periksa koneksi & hak akses admin.')
                : 'Status maintenance gagal disimpan ke database. Periksa koneksi & hak akses admin, lalu coba simpan ulang.'
            setSaveError(message)
            showCrudToast(message, 'error')
            return
        }

        // Kedaluwarsakan cache pengaturan publik di server agar perubahan langsung tampil.
        await refreshPublicSiteSettingsAction().catch(() => ({ ok: false }))

        const { social, ...general } = parsedProfile.data
        setGeneralSettings(general)
        setSocialSettings(social)
        setIsSaved(true)
        showCrudToast('Pengaturan website & status halaman berhasil disimpan!', 'success')
        setTimeout(() => setIsSaved(false), 3000)
    }

    const togglePageMaintenance = (path: string) => {
        setMaintenanceSettings((prev) => ({
            ...prev,
            maintenancePages: {
                ...prev.maintenancePages,
                [path]: !prev.maintenancePages[path],
            },
        }))
    }

    const setAllPagesMaintenance = (isMaintenance: boolean) => {
        const nextPages: Record<string, boolean> = {}
        PUBLIC_PAGES_CONFIG.forEach((p) => {
            nextPages[p.path] = isMaintenance
        })
        setMaintenanceSettings((prev) => ({
            ...prev,
            globalMaintenance: isMaintenance,
            maintenancePages: nextPages,
        }))
        setSystemSettings((prev) => ({ ...prev, maintenanceMode: isMaintenance }))
    }

    const maintenanceActiveCount = PUBLIC_PAGES_CONFIG.filter(
        (p) => maintenanceSettings.globalMaintenance || maintenanceSettings.maintenancePages[p.path]
    ).length

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-5">
                <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 mb-1">
                        <span>SIM HIMATIFA</span>
                        <ChevronRight className="size-3 text-slate-400" />
                        <span className="text-slate-500">Konfigurasi Sistem</span>
                    </div>
                    <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                        Pengaturan Website
                    </h1>
                    <p className="mt-1 text-xs sm:text-sm text-slate-500">
                        Kelola identitas organisasi, kontak sekretariat, tautan media sosial, dan fitur sistem.
                    </p>
                </div>

                <button
                    onClick={() => handleSave()}
                    disabled={isSavingMaintenance}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-md shadow-blue-600/10 transition hover:bg-blue-500 active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                >
                    <Save className="size-4" />
                    <span>{isSavingMaintenance ? 'Menyimpan...' : isSaved ? 'Tersimpan!' : 'Simpan Perubahan'}</span>
                </button>
            </div>

            {isSaved && (
                <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs font-semibold text-emerald-800 shadow-xs">
                    <div className="grid size-6 place-items-center rounded-full bg-emerald-600 text-white shrink-0">
                        <Check className="size-3.5 stroke-[3]" />
                    </div>
                    <span>Pengaturan berhasil diperbarui dan diterapkan ke seluruh sistem portal.</span>
                </div>
            )}

            {saveError && (
                <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
                    {saveError}
                </div>
            )}

            <div className="flex items-center gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs scrollbar-none">
                {[
                    { id: 'umum', label: 'Profil & Kontak', icon: Globe },
                    { id: 'branding', label: 'Logo & Branding', icon: ImageIcon },
                    { id: 'sosial', label: 'Media Sosial', icon: Share2 },
                    { id: 'maintenance', label: 'Status & Maintenance', icon: Wrench, badge: maintenanceActiveCount },
                    { id: 'sistem', label: 'Sistem & SEO', icon: Sliders },
                ].map((tab) => {
                    const isActive = activeTab === tab.id
                    return (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id as typeof activeTab)}
                            className={`flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-bold transition-all cursor-pointer ${
                                isActive
                                    ? 'bg-slate-900 text-white shadow-xs'
                                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                            }`}
                        >
                            <tab.icon className="size-4" />
                            <span>{tab.label}</span>
                            {typeof tab.badge === 'number' && tab.badge > 0 && (
                                <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white leading-none">
                                    {tab.badge}
                                </span>
                            )}
                        </button>
                    )
                })}
            </div>

            <form onSubmit={handleSave}>
                {activeTab === 'umum' && (
                    <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
                        <div className="border-b border-slate-100 pb-4">
                            <h2 className="text-base font-bold text-slate-900">Informasi Umum Organisasi</h2>
                            <p className="text-xs text-slate-500">Deskripsi, email, telepon, alamat & jam pelayanan tampil di footer dan halaman Kontak.</p>
                        </div>

                        <div className="grid gap-5 md:grid-cols-2">
                            <div>
                                <label className="mb-2 block text-xs font-semibold text-slate-700">
                                    Nama Website / Organisasi
                                </label>
                                <input
                                    type="text"
                                    value={generalSettings.siteName}
                                    onChange={(e) => setGeneralSettings({ ...generalSettings, siteName: e.target.value })}
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 px-4 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10"
                                />
                            </div>

                            <div>
                                <label className="mb-2 block text-xs font-semibold text-slate-700">
                                    Tagline Himpunan
                                </label>
                                <input
                                    type="text"
                                    value={generalSettings.tagline}
                                    onChange={(e) => setGeneralSettings({ ...generalSettings, tagline: e.target.value })}
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 px-4 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="mb-2 block text-xs font-semibold text-slate-700">
                                Deskripsi Singkat Profil
                            </label>
                            <textarea
                                rows={3}
                                value={generalSettings.description}
                                onChange={(e) => setGeneralSettings({ ...generalSettings, description: e.target.value })}
                                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10"
                            />
                        </div>

                        <div className="border-b border-slate-100 pt-2 pb-4">
                            <h2 className="text-base font-bold text-slate-900">Kontak & Sekretariat</h2>
                            <p className="text-xs text-slate-500">Informasi kontak publik untuk pertanyaan dan kerjasama.</p>
                        </div>

                        <div className="grid gap-5 md:grid-cols-2">
                            <div>
                                <label className="mb-2 block text-xs font-semibold text-slate-700">Email Resmi</label>
                                <div className="relative">
                                    <Mail className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="email"
                                        value={generalSettings.email}
                                        onChange={(e) => setGeneralSettings({ ...generalSettings, email: e.target.value })}
                                        className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-4 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="mb-2 block text-xs font-semibold text-slate-700">Nomor Telepon / WhatsApp Hubin</label>
                                <div className="relative">
                                    <Phone className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        value={generalSettings.phone}
                                        onChange={(e) => setGeneralSettings({ ...generalSettings, phone: e.target.value })}
                                        className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-4 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10"
                                    />
                                </div>
                            </div>
                        </div>

                        <div>
                            <label className="mb-2 block text-xs font-semibold text-slate-700">Alamat Sekretariat</label>
                            <div className="relative">
                                <MapPin className="absolute left-3.5 top-3.5 size-4 text-slate-400" />
                                <textarea
                                    rows={2}
                                    value={generalSettings.address}
                                    onChange={(e) => setGeneralSettings({ ...generalSettings, address: e.target.value })}
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-4 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10"
                                />
                            </div>
                            <p className="mt-1 text-[11px] text-slate-400">Gunakan baris baru untuk memisahkan baris alamat di footer.</p>
                        </div>

                        <div>
                            <label className="mb-2 block text-xs font-semibold text-slate-700">Jam Pelayanan Sekretariat</label>
                            <input
                                type="text"
                                value={generalSettings.officeHours}
                                onChange={(e) => setGeneralSettings({ ...generalSettings, officeHours: e.target.value })}
                                placeholder="Senin – Jumat (09.00 – 16.30 WIB)"
                                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 px-4 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10"
                            />
                        </div>

                        <div className="border-b border-slate-100 pt-2 pb-4">
                            <h2 className="text-base font-bold text-slate-900">Ekraf Store</h2>
                            <p className="text-xs text-slate-500">Kontak CS & rekening tujuan transfer yang tampil di toko, checkout, dan halaman pesanan.</p>
                        </div>

                        <div className="grid gap-5 md:grid-cols-3">
                            <div>
                                <label htmlFor="ekraf-phone" className="mb-2 block text-xs font-semibold text-slate-700">WhatsApp Admin Ekraf</label>
                                <input
                                    id="ekraf-phone"
                                    type="text"
                                    inputMode="tel"
                                    value={generalSettings.ekrafPhone}
                                    onChange={(e) => setGeneralSettings({ ...generalSettings, ekrafPhone: e.target.value })}
                                    placeholder="0877-6272-8979"
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 px-4 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10"
                                />
                            </div>
                            <div>
                                <label htmlFor="ekraf-account" className="mb-2 block text-xs font-semibold text-slate-700">Nomor SeaBank / DANA</label>
                                <input
                                    id="ekraf-account"
                                    type="text"
                                    inputMode="numeric"
                                    value={generalSettings.ekrafAccountNumber}
                                    onChange={(e) => setGeneralSettings({ ...generalSettings, ekrafAccountNumber: e.target.value })}
                                    placeholder="087762728979"
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 px-4 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10 font-mono"
                                />
                            </div>
                            <div>
                                <label htmlFor="ekraf-holder" className="mb-2 block text-xs font-semibold text-slate-700">Nama Pemilik Rekening</label>
                                <input
                                    id="ekraf-holder"
                                    type="text"
                                    value={generalSettings.ekrafAccountHolder}
                                    onChange={(e) => setGeneralSettings({ ...generalSettings, ekrafAccountHolder: e.target.value })}
                                    placeholder="HIMATIFA PREMIUM SERVICES"
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 px-4 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10"
                                />
                            </div>
                        </div>
                        <p className="-mt-3 text-[11px] text-slate-400">Perubahan nomor rekening tercatat di audit log. Pastikan nomor benar sebelum menyimpan.</p>
                    </div>
                )}

                {activeTab === 'branding' && (
                    <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
                        <div className="border-b border-slate-100 pb-4">
                            <h2 className="text-base font-bold text-slate-900">Identitas Visual & Branding</h2>
                            <p className="text-xs text-slate-500">Aset identitas visual yang sedang dipakai website.</p>
                        </div>

                        <div className="grid gap-6 md:grid-cols-2">
                            <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-6 text-center">
                                <div className="mx-auto mb-3 grid size-20 place-items-center rounded-2xl border border-slate-200 bg-white p-2">
                                    <Image src="/himatifa1.png" alt="Logo HIMATIFA saat ini" width={64} height={64} className="object-contain" />
                                </div>
                                <p className="text-sm font-bold text-slate-900">Logo Utama HIMATIFA</p>
                                <p className="mt-1 font-mono text-[11px] text-slate-500">public/himatifa1.png</p>
                            </div>

                            <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-6 text-center">
                                <div className="mx-auto mb-3 grid size-20 place-items-center rounded-2xl border border-slate-200 bg-white p-2">
                                    <Image src="/himatifabg.png" alt="Ikon situs saat ini" width={48} height={48} className="object-contain" />
                                </div>
                                <p className="text-sm font-bold text-slate-900">Ikon / Favicon</p>
                                <p className="mt-1 font-mono text-[11px] text-slate-500">public/icons/* (ikon tab & layar utama) · public/himatifabg.png (Open Graph)</p>
                            </div>
                        </div>

                        <p className="rounded-xl border border-blue-100 bg-blue-50/70 px-4 py-3 text-xs leading-relaxed text-blue-900">
                            Logo & favicon disajikan sebagai aset statis (cepat, ter-cache CDN, dipakai di metadata SEO/Open Graph),
                            sehingga penggantiannya dilakukan lewat repositori lalu deploy ulang — bukan unggah dari dashboard.
                            Untuk gambar konten (poster, dokumentasi) gunakan menu{' '}
                            <Link href="/admin/media" className="font-bold underline">Media Library</Link>.
                        </p>
                    </div>
                )}

                {activeTab === 'sosial' && (
                    <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
                        <div className="border-b border-slate-100 pb-4">
                            <h2 className="text-base font-bold text-slate-900">Tautan Media Sosial</h2>
                            <p className="text-xs text-slate-500">Ikon media sosial di footer seluruh halaman publik.</p>
                        </div>

                        <div className="space-y-4">
                            <div>
                                <label className="mb-2 block text-xs font-semibold text-slate-700">Instagram</label>
                                <input
                                    type="url"
                                    value={socialSettings.instagram}
                                    onChange={(e) => setSocialSettings({ ...socialSettings, instagram: e.target.value })}
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 px-4 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10"
                                />
                            </div>

                            <div>
                                <label className="mb-2 block text-xs font-semibold text-slate-700">LinkedIn</label>
                                <input
                                    type="url"
                                    value={socialSettings.linkedin}
                                    onChange={(e) => setSocialSettings({ ...socialSettings, linkedin: e.target.value })}
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 px-4 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10"
                                />
                            </div>

                            <div>
                                <label className="mb-2 block text-xs font-semibold text-slate-700">GitHub Organization</label>
                                <input
                                    type="url"
                                    value={socialSettings.github}
                                    onChange={(e) => setSocialSettings({ ...socialSettings, github: e.target.value })}
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 px-4 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10"
                                />
                            </div>

                            <div>
                                <label className="mb-2 block text-xs font-semibold text-slate-700">YouTube Channel</label>
                                <input
                                    type="url"
                                    value={socialSettings.youtube}
                                    onChange={(e) => setSocialSettings({ ...socialSettings, youtube: e.target.value })}
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 px-4 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10"
                                />
                            </div>

                            <div>
                                <label className="mb-2 block text-xs font-semibold text-slate-700">TikTok</label>
                                <input
                                    type="url"
                                    value={socialSettings.tiktok}
                                    onChange={(e) => setSocialSettings({ ...socialSettings, tiktok: e.target.value })}
                                    placeholder="https://www.tiktok.com/@..."
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 px-4 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10"
                                />
                            </div>
                            <p className="text-[11px] text-slate-400">
                                Kosongkan untuk menyembunyikan ikon. Hanya tautan yang diawali <code>https://</code> yang diterima.
                            </p>
                        </div>
                    </div>
                )}

                {activeTab === 'maintenance' && (
                    <div className="space-y-6">
                        {/* Global Control & Preview Bar */}
                        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-5">
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
                                <div>
                                    <h2 className="text-base font-bold text-slate-900">
                                        Kontrol Status Halaman Publik & Maintenance
                                    </h2>
                                    <p className="text-xs text-slate-500">
                                        Pilih halaman publik mana saja yang dibuka untuk pengunjung dan mana yang menampilkan modal sedang maintenance.
                                    </p>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowPreviewModal(true)}
                                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                                    >
                                        <Eye className="size-3.5 text-blue-600" />
                                        <span>Pratinjau Modal</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setAllPagesMaintenance(false)}
                                        className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition cursor-pointer"
                                    >
                                        Buka Semua
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setAllPagesMaintenance(true)}
                                        className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-100 transition cursor-pointer"
                                    >
                                        Maintenance Semua
                                    </button>
                                </div>
                            </div>

                            {/* Master Global Maintenance Switch */}
                            <div className="flex items-center justify-between rounded-xl border border-amber-200/80 bg-amber-50/50 p-4">
                                <div className="flex items-start gap-3">
                                    <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-700">
                                        <Power className="size-4.5" />
                                    </div>
                                    <div>
                                        <p className="text-xs font-bold text-slate-900">
                                            Mode Maintenance Global (Seluruh Portal Publik)
                                        </p>
                                        <p className="mt-0.5 text-[11px] text-slate-600">
                                            Jika diaktifkan, seluruh halaman publik akan menampilkan modal maintenance tanpa terkecuali.
                                        </p>
                                    </div>
                                </div>

                                <label className="relative inline-flex cursor-pointer items-center shrink-0">
                                    <input
                                        type="checkbox"
                                        className="sr-only peer"
                                        checked={maintenanceSettings.globalMaintenance}
                                        onChange={(e) => {
                                            const checked = e.target.checked
                                            setMaintenanceSettings((prev) => ({
                                                ...prev,
                                                globalMaintenance: checked,
                                            }))
                                            setSystemSettings((prev) => ({
                                                ...prev,
                                                maintenanceMode: checked,
                                            }))
                                        }}
                                    />
                                    <div className="w-11 h-6 bg-slate-200 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
                                </label>
                            </div>

                            {/* Per-Page Public Routes List */}
                            <div>
                                <div className="mb-3 flex items-center justify-between">
                                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                        Pengaturan Per Halaman Publik ({PUBLIC_PAGES_CONFIG.length - maintenanceActiveCount} Dibuka &bull; {maintenanceActiveCount} Maintenance)
                                    </h3>
                                </div>

                                <div className="grid gap-3 sm:grid-cols-2">
                                    {PUBLIC_PAGES_CONFIG.map((page) => {
                                        const isPageMaintenance =
                                            maintenanceSettings.globalMaintenance ||
                                            Boolean(maintenanceSettings.maintenancePages[page.path])

                                        return (
                                            <div
                                                key={page.path}
                                                className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                                                    isPageMaintenance
                                                        ? 'border-amber-200 bg-amber-50/40'
                                                        : 'border-slate-200 bg-slate-50/50 hover:border-slate-300'
                                                }`}
                                            >
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-2">
                                                        <p className="text-xs font-bold text-slate-900 truncate">
                                                            {page.label}
                                                        </p>
                                                        <span
                                                            className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                                                isPageMaintenance
                                                                    ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                                                    : 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                                                            }`}
                                                        >
                                                            {isPageMaintenance ? 'Maintenance' : 'Dibuka'}
                                                        </span>
                                                    </div>
                                                    <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                                                        <code className="font-mono text-[10px] bg-white px-1.5 py-0.5 rounded border border-slate-200">
                                                            {page.path}
                                                        </code>
                                                        <a
                                                            href={page.path}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="inline-flex items-center gap-0.5 text-blue-600 hover:underline"
                                                        >
                                                            <span>Buka</span>
                                                            <ExternalLink className="size-2.5" />
                                                        </a>
                                                    </div>
                                                </div>

                                                <label className="relative inline-flex cursor-pointer items-center shrink-0">
                                                    <input
                                                        type="checkbox"
                                                        className="sr-only peer"
                                                        disabled={maintenanceSettings.globalMaintenance}
                                                        checked={isPageMaintenance}
                                                        onChange={() => togglePageMaintenance(page.path)}
                                                    />
                                                    <div className="w-10 h-5.5 bg-emerald-500 rounded-full peer peer-disabled:opacity-60 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4.5 after:w-4.5 after:transition-all peer-checked:bg-amber-500"></div>
                                                </label>
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>

                            {/* Custom Maintenance Message & Estimate */}
                            <div className="grid gap-4 border-t border-slate-100 pt-5 md:grid-cols-2">
                                <div className="md:col-span-2">
                                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                                        Pesan pada Modal Maintenance
                                    </label>
                                    <textarea
                                        rows={2}
                                        value={maintenanceSettings.maintenanceMessage}
                                        onChange={(e) =>
                                            setMaintenanceSettings((prev) => ({
                                                ...prev,
                                                maintenanceMessage: e.target.value,
                                            }))
                                        }
                                        placeholder="Tuliskan pesan pemberitahuan untuk pengunjung..."
                                        className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10"
                                    />
                                </div>

                                <div>
                                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                                        Estimasi Selesai (Opsional)
                                    </label>
                                    <div className="relative">
                                        <Clock className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            value={maintenanceSettings.estimatedFinish}
                                            onChange={(e) =>
                                                setMaintenanceSettings((prev) => ({
                                                    ...prev,
                                                    estimatedFinish: e.target.value,
                                                }))
                                            }
                                            placeholder="Contoh: 30 Nov 2026, 23:00 WIB"
                                            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-4 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10"
                                        />
                                    </div>
                                </div>

                                <div className="flex items-end">
                                    <button
                                        type="button"
                                        onClick={() => handleSave()}
                                        disabled={isSavingMaintenance}
                                        className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 transition cursor-pointer"
                                    >
                                        <Save className="size-4" />
                                        <span>Simpan Status Halaman</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {activeTab === 'sistem' && (
                    <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
                        <div className="border-b border-slate-100 pb-4">
                            <h2 className="text-base font-bold text-slate-900">Aksesibilitas & Fitur Website</h2>
                            <p className="text-xs text-slate-500">Atur ketersediaan pendaftaran dan mode pemeliharaan portal.</p>
                        </div>

                        <div className="space-y-4 divide-y divide-slate-100">
                            <div className="flex items-center justify-between pt-2">
                                <div>
                                    <p className="text-xs font-bold text-slate-900">Mode Pemeliharaan (Maintenance Mode)</p>
                                    <p className="text-[11px] text-slate-500">Nonaktifkan akses publik sementara waktu untuk pembaruan sistem.</p>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={systemSettings.maintenanceMode}
                                    onChange={(e) => setSystemSettings({ ...systemSettings, maintenanceMode: e.target.checked })}
                                    className="size-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                />
                            </div>

                            <div className="flex items-center justify-between pt-4">
                                <div>
                                    <p className="text-xs font-bold text-slate-900">Buka Pendaftaran Peserta Agenda</p>
                                    <p className="text-[11px] text-slate-500">
                                        Sakelar global tombol &quot;Daftar Acara&quot; di halaman Kegiatan. Kuota & buka/tutup per agenda diatur di menu Agenda.
                                    </p>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={systemSettings.allowEventRegistration}
                                    onChange={(e) => setSystemSettings({ ...systemSettings, allowEventRegistration: e.target.checked })}
                                    className="size-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                />
                            </div>
                        </div>

                        <div className="border-b border-slate-100 pt-2 pb-4">
                            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                                <ShieldCheck className="size-4 text-emerald-600" /> Keamanan Akun Pengurus
                            </h2>
                            <p className="text-xs text-slate-500">Kebijakan autentikasi untuk seluruh akun dashboard SIM HIMATIFA.</p>
                        </div>

                        <div className="flex items-center justify-between gap-4">
                            <div>
                                <p className="text-xs font-bold text-slate-900">Wajibkan Verifikasi Dua Langkah (MFA)</p>
                                <p className="text-[11px] text-slate-500">
                                    Setiap pengurus wajib memakai kode aplikasi autentikator saat login. Diperiksa oleh database (AAL2),
                                    bukan hanya tampilan. Hanya bisa diaktifkan dari sesi yang sudah terverifikasi MFA —{' '}
                                    <Link href="/login/mfa/setup" className="font-semibold text-blue-600 hover:underline">
                                        atur MFA akun Anda
                                    </Link>
                                    .
                                </p>
                            </div>
                            <input
                                type="checkbox"
                                checked={requireMfa}
                                disabled={isSavingSecurity}
                                onChange={(e) => handleToggleMfaRequirement(e.target.checked)}
                                className="size-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                                aria-label="Wajibkan MFA untuk seluruh pengurus"
                            />
                        </div>
                    </div>
                )}
            </form>

            {showPreviewModal && (
                <MaintenanceModal
                    previewSettings={maintenanceSettings}
                    previewPath="/ekrafstore"
                    onClosePreview={() => setShowPreviewModal(false)}
                />
            )}
        </div>
    )
}
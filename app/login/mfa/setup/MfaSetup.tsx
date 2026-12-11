'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, CheckCircle2, Copy, KeyRound, Loader2, ShieldAlert, ShieldCheck, Smartphone, Trash2 } from 'lucide-react'
import { getBrowserClient } from '@/lib/supabase/browser'

interface FactorSummary {
    id: string
    friendlyName: string | null
    status: string
    createdAt: string
}

interface Enrollment {
    factorId: string
    qrCode: string
    secret: string
}

export default function MfaSetup({
    required,
    enrolled,
    policyRequired,
    homePath,
}: {
    required: boolean
    enrolled: boolean
    policyRequired: boolean
    homePath: string
}) {
    const [factors, setFactors] = useState<FactorSummary[]>([])
    const [enrollment, setEnrollment] = useState<Enrollment | null>(null)
    const [code, setCode] = useState('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [copied, setCopied] = useState(false)

    const loadFactors = useCallback(async () => {
        const { data, error: listError } = await getBrowserClient().auth.mfa.listFactors()
        if (listError) {
            setError('Gagal memuat status MFA.')
            return
        }
        setFactors(
            (data?.all ?? []).map((f) => ({
                id: f.id,
                friendlyName: f.friendly_name ?? null,
                status: f.status,
                createdAt: f.created_at,
            }))
        )
    }, [])

    useEffect(() => {
        loadFactors()
    }, [loadFactors])

    const verified = factors.filter((f) => f.status === 'verified')

    const startEnrollment = async () => {
        setBusy(true)
        setError(null)
        const supabase = getBrowserClient()
        // Bersihkan pendaftaran lama yang tidak pernah diselesaikan.
        for (const stale of factors.filter((f) => f.status !== 'verified')) {
            await supabase.auth.mfa.unenroll({ factorId: stale.id })
        }
        const { data, error: enrollError } = await supabase.auth.mfa.enroll({
            factorType: 'totp',
            friendlyName: `HIMATIFA ${new Date().toISOString().slice(0, 10)} ${Math.random().toString(36).slice(2, 6)}`,
        })
        setBusy(false)
        if (enrollError || !data) {
            setError('Gagal memulai aktivasi MFA. Pastikan MFA TOTP diaktifkan di pengaturan Supabase Auth.')
            return
        }
        setEnrollment({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret })
    }

    const confirmEnrollment = async (event: React.FormEvent) => {
        event.preventDefault()
        if (!enrollment || !/^\d{6}$/.test(code)) {
            setError('Masukkan 6 digit kode dari aplikasi autentikator.')
            return
        }
        setBusy(true)
        setError(null)
        const { error: verifyError } = await getBrowserClient().auth.mfa.challengeAndVerify({
            factorId: enrollment.factorId,
            code,
        })
        if (verifyError) {
            setBusy(false)
            setCode('')
            setError('Kode tidak cocok. Pastikan jam ponsel akurat lalu coba kode terbaru.')
            return
        }
        // Muat ulang penuh (bukan router.push) agar sesi & level AAL baru terbaca ulang dari cookie.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign('/login')
    }

    const removeFactor = async (factorId: string) => {
        if (!window.confirm('Nonaktifkan MFA untuk akun ini? Keamanan akun akan berkurang.')) return
        setBusy(true)
        setError(null)
        const { error: unenrollError } = await getBrowserClient().auth.mfa.unenroll({ factorId })
        setBusy(false)
        if (unenrollError) {
            setError('Gagal menonaktifkan MFA. Verifikasi ulang (login + kode MFA) lalu coba lagi.')
            return
        }
        // Muat ulang penuh (bukan router.push) agar sesi & level AAL baru terbaca ulang dari cookie.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign('/login/mfa/setup')
    }

    const copySecret = () => {
        if (!enrollment) return
        navigator.clipboard?.writeText(enrollment.secret)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
    }

    return (
        <main className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-10">
            <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-7 shadow-sm">
                {!required && (
                    <Link href={homePath} className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-blue-600">
                        <ArrowLeft className="size-3.5" /> Kembali ke dashboard
                    </Link>
                )}

                <div className="flex items-center gap-3">
                    <div className={`grid size-11 place-items-center rounded-2xl ${verified.length ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'}`}>
                        {verified.length ? <ShieldCheck className="size-6" /> : <ShieldAlert className="size-6" />}
                    </div>
                    <div>
                        <h1 className="text-lg font-bold text-slate-900">Verifikasi Dua Langkah (MFA)</h1>
                        <p className="text-xs text-slate-500">
                            Lindungi akun pengurus dengan kode dari aplikasi autentikator (Google Authenticator, Authy, 1Password, dll).
                        </p>
                    </div>
                </div>

                {required && !verified.length && (
                    <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
                        Admin mewajibkan MFA untuk seluruh pengurus. Aktifkan MFA untuk melanjutkan ke dashboard.
                    </p>
                )}

                {verified.length > 0 && !enrollment && (
                    <div className="mt-6 space-y-3">
                        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                            <CheckCircle2 className="size-4" /> MFA aktif pada akun ini.
                        </div>
                        {verified.map((factor) => (
                            <div key={factor.id} className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-3">
                                <div className="flex items-center gap-2.5">
                                    <Smartphone className="size-4 text-slate-400" />
                                    <div>
                                        <p className="text-xs font-semibold text-slate-800">{factor.friendlyName || 'Aplikasi autentikator'}</p>
                                        <p className="text-[11px] text-slate-500">
                                            Didaftarkan {new Date(factor.createdAt).toLocaleDateString('id-ID', { dateStyle: 'medium' })}
                                        </p>
                                    </div>
                                </div>
                                {!policyRequired && (
                                    <button
                                        type="button"
                                        onClick={() => removeFactor(factor.id)}
                                        disabled={busy}
                                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                                    >
                                        <Trash2 className="size-3" /> Nonaktifkan
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                )}

                {!verified.length && !enrollment && (
                    <button
                        type="button"
                        onClick={startEnrollment}
                        disabled={busy}
                        className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60"
                    >
                        {busy && <Loader2 className="size-4 animate-spin" />}
                        Aktifkan MFA sekarang
                    </button>
                )}

                {enrollment && (
                    <form onSubmit={confirmEnrollment} className="mt-6 space-y-4">
                        <ol className="list-decimal space-y-1.5 pl-5 text-xs text-slate-600">
                            <li>Buka aplikasi autentikator di ponsel Anda.</li>
                            <li>Pindai QR code berikut (atau masukkan kunci rahasia secara manual).</li>
                            <li>Masukkan 6 digit kode yang muncul untuk mengonfirmasi.</li>
                        </ol>
                        <div className="flex justify-center rounded-2xl border border-slate-200 bg-white p-4">
                            <img src={enrollment.qrCode} alt="QR code MFA" className="size-48" />
                        </div>
                        <button
                            type="button"
                            onClick={copySecret}
                            className="flex w-full items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2.5 font-mono text-[11px] text-slate-700"
                        >
                            <span className="truncate">{enrollment.secret}</span>
                            <span className="inline-flex items-center gap-1 font-sans text-[11px] font-semibold text-blue-600">
                                <Copy className="size-3" /> {copied ? 'Tersalin' : 'Salin'}
                            </span>
                        </button>
                        <div className="relative">
                            <KeyRound className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                            <input
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                maxLength={6}
                                required
                                value={code}
                                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-3 text-center font-mono text-lg tracking-[0.5em] outline-none focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100"
                                placeholder="••••••"
                                aria-label="Kode autentikator"
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={busy}
                            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60"
                        >
                            {busy && <Loader2 className="size-4 animate-spin" />}
                            Konfirmasi & aktifkan
                        </button>
                    </form>
                )}

                {error && (
                    <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                        {error}
                    </p>
                )}

                {enrolled && !verified.length && (
                    <p className="mt-4 text-[11px] text-slate-500">Memuat status faktor MFA…</p>
                )}
            </div>
        </main>
    )
}

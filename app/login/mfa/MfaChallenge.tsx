'use client'

import { useEffect, useState, useTransition } from 'react'
import { KeyRound, Loader2, LogOut, ShieldCheck } from 'lucide-react'
import { getBrowserClient } from '@/lib/supabase/browser'
import { logoutAction } from '@/app/actions/auth'

export default function MfaChallenge({ next }: { next?: string }) {
    const [factorId, setFactorId] = useState<string | null>(null)
    const [code, setCode] = useState('')
    const [error, setError] = useState<string | null>(null)
    const [isVerifying, setIsVerifying] = useState(false)
    const [isLoggingOut, startLogout] = useTransition()

    useEffect(() => {
        getBrowserClient()
            .auth.mfa.listFactors()
            .then(({ data, error: listError }) => {
                if (listError) {
                    setError('Gagal memuat faktor MFA. Muat ulang halaman.')
                    return
                }
                const factor = data?.totp?.[0]
                if (factor) setFactorId(factor.id)
                else setError('Tidak ada faktor MFA terverifikasi pada akun ini.')
            })
    }, [])

    const handleVerify = async (event: React.FormEvent) => {
        event.preventDefault()
        if (!factorId || !/^\d{6}$/.test(code)) {
            setError('Masukkan 6 digit kode dari aplikasi autentikator.')
            return
        }
        setIsVerifying(true)
        setError(null)
        const { error: verifyError } = await getBrowserClient().auth.mfa.challengeAndVerify({ factorId, code })
        if (verifyError) {
            setIsVerifying(false)
            setCode('')
            setError('Kode salah atau sudah kedaluwarsa. Coba kode terbaru.')
            return
        }
        // Navigasi penuh agar server membaca sesi AAL2 yang baru.
        window.location.assign(next ? `/login?next=${encodeURIComponent(next)}` : '/login')
    }

    return (
        <main className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-10">
            <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-sm">
                <div className="flex items-center gap-3">
                    <div className="grid size-11 place-items-center rounded-2xl bg-blue-50 text-blue-600">
                        <ShieldCheck className="size-6" />
                    </div>
                    <div>
                        <h1 className="text-lg font-bold text-slate-900">Verifikasi Dua Langkah</h1>
                        <p className="text-xs text-slate-500">Masukkan kode 6 digit dari aplikasi autentikator Anda.</p>
                    </div>
                </div>

                <form onSubmit={handleVerify} className="mt-6 flex flex-col gap-4">
                    <label htmlFor="mfa-code" className="text-xs font-semibold text-slate-700">
                        Kode Autentikator
                    </label>
                    <div className="relative">
                        <KeyRound className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                        <input
                            id="mfa-code"
                            name="code"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            pattern="\d{6}"
                            maxLength={6}
                            required
                            autoFocus
                            value={code}
                            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-3 text-center font-mono text-lg tracking-[0.5em] text-slate-900 outline-none focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100"
                            placeholder="••••••"
                        />
                    </div>

                    {error && (
                        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                            {error}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={isVerifying || !factorId}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {isVerifying && <Loader2 className="size-4 animate-spin" />}
                        Verifikasi & Masuk
                    </button>
                </form>

                <button
                    type="button"
                    onClick={() => startLogout(() => logoutAction())}
                    disabled={isLoggingOut}
                    className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                >
                    <LogOut className="size-3.5" />
                    Batal & keluar
                </button>

                <p className="mt-5 text-[11px] leading-relaxed text-slate-500">
                    Kehilangan akses ke aplikasi autentikator? Hubungi Admin HIMATIFA untuk mereset faktor MFA akun Anda
                    setelah verifikasi identitas.
                </p>
            </div>
        </main>
    )
}

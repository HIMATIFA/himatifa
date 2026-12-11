import type { Metadata } from 'next'
import Link from 'next/link'
import { headers } from 'next/headers'
import { CalendarDays, CircleSlash, SearchX, ShieldAlert } from 'lucide-react'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'
import { getClientIp, hashIdentifier } from '@/lib/security/request'
import { getAdminClient, isAdminClientConfigured } from '@/lib/supabase/admin'
import CheckinForm from './CheckinForm'

export const metadata: Metadata = {
    title: 'Presensi Kegiatan',
    robots: { index: false, follow: false },
}

const CODE_PATTERN = /^PRES-[0-9A-Z]{5,8}$/

interface SessionInfo {
    session_code: string
    event_name: string
    session_date: string | null
    status: string
}

type LookupState = { kind: 'ok'; session: SessionInfo } | { kind: 'not_found' } | { kind: 'limited' } | { kind: 'unavailable' }

async function lookupSession(code: string): Promise<LookupState> {
    if (!CODE_PATTERN.test(code)) return { kind: 'not_found' }
    if (!isAdminClientConfigured()) return { kind: 'unavailable' }

    const limit = await consumeRateLimit(RATE_LIMITS.presensiLookup, hashIdentifier('ip', getClientIp(await headers())))
    if (!limit.allowed) return { kind: 'limited' }

    const { data, error } = await getAdminClient().rpc('get_presensi_session', { p_session_code: code })
    if (error) {
        console.error('[presensi] gagal memuat sesi:', error.message)
        return { kind: 'unavailable' }
    }
    const session = ((data ?? []) as SessionInfo[])[0]
    return session ? { kind: 'ok', session } : { kind: 'not_found' }
}

function Notice({ icon: Icon, title, body }: { icon: React.ElementType; title: string; body: string }) {
    return (
        <div className="text-center">
            <Icon className="mx-auto size-9 text-slate-400" />
            <h1 className="mt-3 text-lg font-bold text-slate-900">{title}</h1>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{body}</p>
            <Link href="/" className="mt-5 inline-flex rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">
                Ke Beranda HIMATIFA
            </Link>
        </div>
    )
}

export default async function PresensiPage({ params }: { params: Promise<{ code: string }> }) {
    const { code: rawCode } = await params
    const code = decodeURIComponent(rawCode).trim().toUpperCase()
    const state = await lookupSession(code)

    return (
        <main className="min-h-screen bg-slate-50 px-4 py-10">
            <div className="mx-auto w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
                {state.kind === 'not_found' && (
                    <Notice icon={SearchX} title="Sesi presensi tidak ditemukan" body="Periksa kembali QR code atau tautan presensi dari panitia." />
                )}
                {state.kind === 'limited' && (
                    <Notice icon={ShieldAlert} title="Terlalu banyak permintaan" body="Tunggu beberapa menit lalu muat ulang halaman ini." />
                )}
                {state.kind === 'unavailable' && (
                    <Notice icon={ShieldAlert} title="Layanan presensi sedang tidak tersedia" body="Silakan hubungi panitia/Sekretaris Umum HIMATIFA." />
                )}
                {state.kind === 'ok' && state.session.status !== 'Berlangsung' && (
                    <Notice
                        icon={CircleSlash}
                        title="Sesi presensi sudah ditutup"
                        body={`Presensi untuk "${state.session.event_name}" tidak lagi menerima kehadiran.`}
                    />
                )}
                {state.kind === 'ok' && state.session.status === 'Berlangsung' && (
                    <>
                        <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                            {state.session.session_code}
                        </span>
                        <h1 className="mt-3 text-xl font-extrabold tracking-tight text-slate-900">{state.session.event_name}</h1>
                        {state.session.session_date && (
                            <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                                <CalendarDays className="size-3.5" />
                                {new Date(state.session.session_date).toLocaleDateString('id-ID', { dateStyle: 'full' })}
                            </p>
                        )}
                        <CheckinForm sessionCode={state.session.session_code} />
                    </>
                )}
            </div>
        </main>
    )
}

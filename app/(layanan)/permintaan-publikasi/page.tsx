'use client'

import { useState } from 'react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import {
    ArrowLeft,
    CalendarClock,
    Check,
    CheckCircle2,
    Clapperboard,
    Copy,
    ExternalLink,
    Image as ImageIcon,
    Loader2,
    Megaphone,
    Newspaper,
    Repeat2,
    Search,
    Send,
    Sparkles,
    Video,
} from 'lucide-react'
import {
    submitPublicationRequestAction,
    trackPublicationRequestAction,
    type TrackedPublicationRequest,
} from '@/app/actions/publication-request'

const TYPES = [
    { value: 'Poster / Feed', icon: ImageIcon },
    { value: 'Video / Reels', icon: Video },
    { value: 'Liputan Kegiatan', icon: Clapperboard },
    { value: 'Rilis Berita', icon: Newspaper },
    { value: 'Publikasi Ulang', icon: Repeat2 },
    { value: 'Lainnya', icon: Megaphone },
] as const

const STATUS_STYLE: Record<TrackedPublicationRequest['status'], string> = {
    Baru: 'bg-slate-50 border-slate-200 text-slate-700',
    Diterima: 'bg-blue-50 border-blue-200 text-blue-700',
    Dikerjakan: 'bg-amber-50 border-amber-200 text-amber-700',
    Selesai: 'bg-emerald-50 border-emerald-200 text-emerald-700',
    Ditolak: 'bg-rose-50 border-rose-200 text-rose-700',
}

const inputClass =
    'w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10'

function minDeadline(): string {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
    const d = new Date(`${today}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + 3)
    return d.toISOString().slice(0, 10)
}

function formatDate(value: string | null | undefined): string {
    if (!value) return '-'
    const d = new Date(value.length === 10 ? `${value}T00:00:00+07:00` : value)
    return Number.isNaN(d.getTime())
        ? '-'
        : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })
}

const EMPTY = {
    requesterName: '',
    requesterDivision: '',
    requesterContact: '',
    requestType: 'Poster / Feed',
    title: '',
    brief: '',
    eventDate: '',
    deadline: '',
    referenceUrl: '',
}

export default function PermintaanPublikasiPage() {
    const [form, setForm] = useState(EMPTY)
    const [website, setWebsite] = useState('')
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [submitError, setSubmitError] = useState<string | null>(null)
    const [ticket, setTicket] = useState<string | null>(null)
    const [isCopied, setIsCopied] = useState(false)

    const [trackQuery, setTrackQuery] = useState('')
    const [isTracking, setIsTracking] = useState(false)
    const [trackError, setTrackError] = useState<string | null>(null)
    const [tracked, setTracked] = useState<TrackedPublicationRequest | 'not_found' | null>(null)

    const set = (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setForm((prev) => ({ ...prev, [key]: e.target.value }))

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setSubmitError(null)
        setIsSubmitting(true)
        const result = await submitPublicationRequestAction({ ...form, website })
        setIsSubmitting(false)
        if (!result.ok) {
            setSubmitError(result.error)
            return
        }
        setTicket(result.ticket)
        setForm(EMPTY)
    }

    const handleTrack = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!trackQuery.trim()) return
        setTrackError(null)
        setTracked(null)
        setIsTracking(true)
        const result = await trackPublicationRequestAction(trackQuery)
        setIsTracking(false)
        if (!result.ok) {
            setTrackError(result.error)
            return
        }
        setTracked(result.result ?? 'not_found')
    }

    const copyTicket = async () => {
        if (!ticket) return
        try {
            await navigator.clipboard.writeText(ticket)
            setIsCopied(true)
            setTimeout(() => setIsCopied(false), 2000)
        } catch {
            /* clipboard tidak tersedia */
        }
    }

    return (
        <main className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased relative overflow-hidden">
            <div className="absolute inset-0 -z-10 feed-grid-squares opacity-40 pointer-events-none" />
            <div className="absolute top-20 right-1/4 -z-10 size-[380px] rounded-full bg-blue-400/10 blur-[130px] pointer-events-none" />
            <div className="absolute bottom-40 left-10 -z-10 size-[360px] rounded-full bg-indigo-400/10 blur-[120px] pointer-events-none" />

            <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
                <motion.div
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.3 }}
                    className="flex flex-wrap items-center justify-between gap-3"
                >
                    <Link
                        href="/"
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white/90 px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-xs backdrop-blur-xs transition hover:border-slate-300 hover:bg-white hover:text-slate-900 active:scale-[0.98]"
                    >
                        <ArrowLeft className="size-3.5" />
                        <span>Kembali ke Beranda</span>
                    </Link>

                    <form onSubmit={handleTrack} className="flex items-center gap-2">
                        <input
                            type="text"
                            aria-label="Nomor tiket permintaan"
                            value={trackQuery}
                            onChange={(e) => setTrackQuery(e.target.value)}
                            placeholder="Cek tiket: PUB-26-..."
                            className="w-44 sm:w-52 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-blue-600"
                        />
                        <button
                            type="submit"
                            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                        >
                            {isTracking ? <Loader2 className="size-3.5 animate-spin" /> : <Search className="size-3.5" />}
                            <span>Lacak</span>
                        </button>
                    </form>
                </motion.div>

                {trackError && (
                    <p role="alert" className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-600">
                        {trackError}
                    </p>
                )}

                {tracked && (
                    <div className="mt-4 rounded-2xl border border-blue-200 bg-white p-4 shadow-xs text-xs" data-testid="tracked-request">
                        {tracked === 'not_found' ? (
                            <div className="flex items-center justify-between font-semibold text-rose-600">
                                <span>Nomor tiket &quot;{trackQuery}&quot; tidak ditemukan.</span>
                                <button onClick={() => setTracked(null)} className="text-slate-400 underline hover:text-slate-600">
                                    Tutup
                                </button>
                            </div>
                        ) : (
                            <div className="space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <span className="font-mono font-extrabold text-blue-600">{tracked.ticket}</span>
                                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">{tracked.request_type}</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${STATUS_STYLE[tracked.status]}`}>
                                            Status: {tracked.status}
                                        </span>
                                        <button onClick={() => setTracked(null)} className="text-slate-400 underline hover:text-slate-600">
                                            Tutup
                                        </button>
                                    </div>
                                </div>
                                <p className="font-semibold text-slate-800">{tracked.title}</p>
                                <p className="text-slate-500">Tenggat tayang: {formatDate(tracked.deadline)}</p>
                                {tracked.response_note && (
                                    <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-slate-700">
                                        <span className="mb-0.5 block font-bold text-blue-800">Catatan Medkominfo:</span>
                                        {tracked.response_note}
                                    </div>
                                )}
                                {tracked.result_url && (
                                    <a
                                        href={tracked.result_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 font-bold text-blue-600 hover:text-blue-700"
                                    >
                                        Lihat hasil publikasi <ExternalLink className="size-3.5" />
                                    </a>
                                )}
                            </div>
                        )}
                    </div>
                )}

                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: 0.05 }}
                    className="mt-8 mb-8 max-w-2xl"
                >
                    <div className="flex items-center gap-3 mb-3">
                        <div className="h-[1px] w-6 sm:w-12 bg-blue-600/40" />
                        <span className="text-[10px] sm:text-xs font-bold tracking-[0.25em] uppercase text-blue-600">
                            Departemen Medkominfo
                        </span>
                    </div>
                    <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-900 leading-tight">
                        Permintaan <span className="text-blue-600">Publikasi</span>
                    </h1>
                    <p className="mt-3 text-sm sm:text-base leading-relaxed text-slate-600 font-normal">
                        Untuk departemen dan kepanitiaan HIMATIFA yang membutuhkan poster, video, liputan, atau rilis berita. Ajukan
                        minimal H-3 sebelum tanggal tayang, lalu pantau statusnya dengan nomor tiket.
                    </p>
                </motion.div>

                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: 0.1 }}>
                    <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 p-6 sm:p-8 shadow-xs backdrop-blur-xs">
                        <AnimatePresence mode="wait">
                            {ticket ? (
                                <motion.div
                                    key="success"
                                    initial={{ opacity: 0, scale: 0.98 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0, scale: 0.98 }}
                                    className="flex flex-col items-center justify-center py-8 text-center"
                                >
                                    <div className="mb-4 grid size-16 place-items-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-600">
                                        <CheckCircle2 className="size-8" />
                                    </div>
                                    <h2 className="text-xl sm:text-2xl font-bold text-slate-900">Permintaan Terkirim!</h2>
                                    <p className="mt-2 max-w-md text-xs sm:text-sm font-medium leading-relaxed text-slate-600">
                                        Tim Medkominfo akan meninjau dan menghubungi kontak yang Anda cantumkan.
                                    </p>
                                    <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4">
                                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Nomor Tiket</p>
                                        <div className="mt-1 flex items-center justify-center gap-2">
                                            <span className="font-mono text-lg font-extrabold text-blue-600" data-testid="publication-ticket">
                                                {ticket}
                                            </span>
                                            <button
                                                onClick={copyTicket}
                                                className="rounded-lg p-1 text-slate-500 transition hover:bg-slate-200 hover:text-slate-800 cursor-pointer"
                                                title="Salin Nomor Tiket"
                                            >
                                                {isCopied ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}
                                            </button>
                                        </div>
                                    </div>
                                    <button
                                        onClick={() => setTicket(null)}
                                        className="mt-6 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-500 active:scale-[0.98] cursor-pointer"
                                    >
                                        <Sparkles className="size-4" />
                                        <span>Ajukan Permintaan Lain</span>
                                    </button>
                                </motion.div>
                            ) : (
                                <form key="form" onSubmit={handleSubmit} className="space-y-6">
                                    <input
                                        type="text"
                                        name="website"
                                        value={website}
                                        onChange={(e) => setWebsite(e.target.value)}
                                        tabIndex={-1}
                                        autoComplete="off"
                                        aria-hidden="true"
                                        className="hidden"
                                    />
                                    {submitError && (
                                        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
                                            {submitError}
                                        </div>
                                    )}

                                    <div className="grid gap-4 sm:grid-cols-3">
                                        <div>
                                            <label htmlFor="pub-name" className="mb-1.5 block text-xs font-semibold text-slate-700">Nama Pemohon</label>
                                            <input id="pub-name" required minLength={2} maxLength={120} value={form.requesterName} onChange={set('requesterName')} placeholder="Nama lengkap" className={inputClass} />
                                        </div>
                                        <div>
                                            <label htmlFor="pub-division" className="mb-1.5 block text-xs font-semibold text-slate-700">Departemen / Kepanitiaan</label>
                                            <input id="pub-division" required minLength={2} maxLength={120} value={form.requesterDivision} onChange={set('requesterDivision')} placeholder="Contoh: Dept. Pendidikan" className={inputClass} />
                                        </div>
                                        <div>
                                            <label htmlFor="pub-contact" className="mb-1.5 block text-xs font-semibold text-slate-700">WhatsApp / Email</label>
                                            <input id="pub-contact" required minLength={5} maxLength={120} value={form.requesterContact} onChange={set('requesterContact')} placeholder="08xx / nama@email" className={inputClass} />
                                        </div>
                                    </div>

                                    <fieldset>
                                        <legend className="mb-2 block text-xs font-semibold text-slate-700">Jenis Publikasi</legend>
                                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                                            {TYPES.map(({ value, icon: Icon }) => {
                                                const active = form.requestType === value
                                                return (
                                                    <button
                                                        key={value}
                                                        type="button"
                                                        aria-pressed={active}
                                                        onClick={() => setForm((prev) => ({ ...prev, requestType: value }))}
                                                        className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition cursor-pointer ${
                                                            active
                                                                ? 'border-blue-600 bg-blue-50/60 text-blue-700 ring-2 ring-blue-600/10'
                                                                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                                                        }`}
                                                    >
                                                        <Icon className="size-4 shrink-0" />
                                                        <span className="text-[11px] font-bold leading-tight">{value}</span>
                                                    </button>
                                                )
                                            })}
                                        </div>
                                    </fieldset>

                                    <div>
                                        <label htmlFor="pub-title" className="mb-1.5 block text-xs font-semibold text-slate-700">Judul Kegiatan / Konten</label>
                                        <input id="pub-title" required minLength={3} maxLength={160} value={form.title} onChange={set('title')} placeholder="Contoh: Seminar Nasional AI 2027" className={inputClass} />
                                    </div>

                                    <div>
                                        <div className="mb-1.5 flex items-center justify-between">
                                            <label htmlFor="pub-brief" className="text-xs font-semibold text-slate-700">Brief</label>
                                            <span className="font-mono text-[11px] text-slate-400">{form.brief.length} / 3000</span>
                                        </div>
                                        <textarea
                                            id="pub-brief"
                                            required
                                            rows={5}
                                            minLength={10}
                                            maxLength={3000}
                                            value={form.brief}
                                            onChange={set('brief')}
                                            placeholder="Tujuan, target audiens, informasi wajib (tanggal, tempat, CP, link pendaftaran), ukuran/format yang diinginkan..."
                                            className={inputClass}
                                        />
                                    </div>

                                    <div className="grid gap-4 sm:grid-cols-3">
                                        <div>
                                            <label htmlFor="pub-event-date" className="mb-1.5 block text-xs font-semibold text-slate-700">
                                                Tanggal Kegiatan <span className="font-normal text-slate-400">(opsional)</span>
                                            </label>
                                            <input id="pub-event-date" type="date" value={form.eventDate} onChange={set('eventDate')} className={inputClass} />
                                        </div>
                                        <div>
                                            <label htmlFor="pub-deadline" className="mb-1.5 block text-xs font-semibold text-slate-700">Tenggat Tayang</label>
                                            <input id="pub-deadline" type="date" required min={minDeadline()} value={form.deadline} onChange={set('deadline')} className={inputClass} />
                                        </div>
                                        <div>
                                            <label htmlFor="pub-reference" className="mb-1.5 block text-xs font-semibold text-slate-700">
                                                Folder Materi <span className="font-normal text-slate-400">(opsional)</span>
                                            </label>
                                            <input id="pub-reference" type="url" maxLength={500} value={form.referenceUrl} onChange={set('referenceUrl')} placeholder="https://drive.google.com/..." className={inputClass} />
                                        </div>
                                    </div>

                                    <p className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-[11px] font-medium text-slate-500">
                                        <CalendarClock className="mt-0.5 size-3.5 shrink-0 text-blue-600" />
                                        Tenggat minimal H+3 dari hari ini. Pastikan folder materi (logo, foto, teks) dapat diakses tim Medkominfo.
                                    </p>

                                    <button
                                        disabled={isSubmitting}
                                        type="submit"
                                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-xs font-semibold text-white shadow-md shadow-blue-600/10 transition hover:bg-blue-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                                    >
                                        {isSubmitting ? (
                                            <Loader2 className="size-4 animate-spin" />
                                        ) : (
                                            <>
                                                <span>Kirim Permintaan</span>
                                                <Send className="size-3.5" />
                                            </>
                                        )}
                                    </button>
                                </form>
                            )}
                        </AnimatePresence>
                    </div>
                </motion.div>
            </div>
        </main>
    )
}

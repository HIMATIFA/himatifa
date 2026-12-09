'use client'

import { useState } from 'react'
import { CheckCircle2, Loader2 } from 'lucide-react'
import { presensiCheckinAction } from '@/app/actions/presensi'

const DIVISIONS = ['BPI', 'PSDM', 'Deplu', 'Kepsos', 'Ekraf', 'Medkominfo', 'Anggota / Umum'] as const
const STATUSES = ['Hadir', 'Izin', 'Sakit'] as const

const inputClass =
    'w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10'

export default function CheckinForm({ sessionCode }: { sessionCode: string }) {
    const [status, setStatus] = useState<(typeof STATUSES)[number]>('Hadir')
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [success, setSuccess] = useState<{ eventName: string; checkedInAt: string } | null>(null)

    const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        setIsSubmitting(true)
        setError(null)
        const result = await presensiCheckinAction({
            sessionCode,
            fullName: String(form.get('fullName') ?? ''),
            nim: String(form.get('nim') ?? ''),
            division: String(form.get('division') ?? ''),
            attendanceStatus: status,
            notes: String(form.get('notes') ?? ''),
            website: String(form.get('website') ?? ''),
        })
        setIsSubmitting(false)
        if (!result.ok) {
            setError(result.error)
            return
        }
        setSuccess({ eventName: result.eventName, checkedInAt: result.checkedInAt })
    }

    if (success) {
        return (
            <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
                <CheckCircle2 className="mx-auto size-9 text-emerald-600" />
                <p className="mt-2 text-sm font-bold text-emerald-900">Presensi berhasil dicatat!</p>
                <p className="mt-1 text-xs text-emerald-700">
                    {success.eventName} ·{' '}
                    {new Date(success.checkedInAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIB
                </p>
            </div>
        )
    }

    return (
        <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
            <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />

            <div>
                <label htmlFor="fullName" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Nama Lengkap <span className="text-red-500">*</span>
                </label>
                <input id="fullName" name="fullName" required minLength={2} maxLength={120} autoComplete="name" className={inputClass} />
            </div>

            <div>
                <label htmlFor="nim" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    NIM <span className="text-red-500">*</span>
                </label>
                <input
                    id="nim"
                    name="nim"
                    required
                    minLength={5}
                    maxLength={20}
                    pattern="[0-9A-Za-z ]{5,24}"
                    autoComplete="off"
                    className={`${inputClass} font-mono uppercase`}
                />
            </div>

            <div>
                <label htmlFor="division" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Departemen / Keanggotaan
                </label>
                <select id="division" name="division" defaultValue="Anggota / Umum" className={inputClass}>
                    {DIVISIONS.map((division) => (
                        <option key={division} value={division}>
                            {division}
                        </option>
                    ))}
                </select>
            </div>

            <fieldset>
                <legend className="mb-1.5 block text-xs font-semibold text-slate-700">Status Kehadiran</legend>
                <div className="grid grid-cols-3 gap-2">
                    {STATUSES.map((option) => (
                        <button
                            key={option}
                            type="button"
                            onClick={() => setStatus(option)}
                            aria-pressed={status === option}
                            className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                                status === option
                                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                                    : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100'
                            }`}
                        >
                            {option}
                        </button>
                    ))}
                </div>
            </fieldset>

            {status !== 'Hadir' && (
                <div>
                    <label htmlFor="notes" className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Keterangan
                    </label>
                    <textarea id="notes" name="notes" rows={3} maxLength={500} className={`${inputClass} resize-none`} />
                </div>
            )}

            {error && (
                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                    {error}
                </p>
            )}

            <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60"
            >
                {isSubmitting && <Loader2 className="size-4 animate-spin" />}
                Kirim Presensi
            </button>
        </form>
    )
}

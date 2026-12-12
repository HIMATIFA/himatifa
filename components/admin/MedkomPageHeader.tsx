import { ChevronRight } from 'lucide-react'

export function MedkomPageHeader({ title, description, children }: { title: string; description: string; children?: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
                <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-blue-600">
                    <span>SIM HIMATIFA</span>
                    <ChevronRight className="size-3 text-slate-400" />
                    <span className="text-slate-500">Medkominfo</span>
                </div>
                <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
                <p className="mt-1 text-xs text-slate-500 sm:text-sm">{description}</p>
            </div>
            {children}
        </div>
    )
}

export const inputClass =
    'w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/10'

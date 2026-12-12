'use client'

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

export function CopyButton({ value, label }: { value: string; label: string }) {
    const [copied, setCopied] = useState(false)
    return (
        <button
            type="button"
            aria-label={label}
            onClick={async () => {
                try {
                    await navigator.clipboard.writeText(value)
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1500)
                } catch {
                    /* clipboard tidak tersedia */
                }
            }}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
        >
            {value}
            {copied ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3 opacity-60" />}
        </button>
    )
}

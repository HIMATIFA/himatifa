'use client'

import { useRef, useState } from 'react'
import {
    Bold,
    Eye,
    Heading2,
    Heading3,
    ImagePlus,
    Italic,
    Link2,
    List,
    ListOrdered,
    Loader2,
    Minus,
    PenLine,
    Quote,
} from 'lucide-react'
import { ArticleBody } from '@/components/content/ArticleBody'
import { ARTICLE_MAX_LENGTH } from '@/lib/content/markdown'

interface MarkdownEditorProps {
    id: string
    value: string
    onChange: (value: string) => void
    /** Unggah gambar lalu kembalikan URL publiknya (atau pesan galat). */
    onUploadImage: (file: File) => Promise<{ url: string } | { error: string }>
    placeholder?: string
}

type Edit = { before: string; after?: string; placeholder: string; line?: boolean }

const TOOLS: Array<{ label: string; icon: React.ElementType; edit: Edit }> = [
    { label: 'Subjudul', icon: Heading2, edit: { before: '## ', placeholder: 'Subjudul', line: true } },
    { label: 'Sub-subjudul', icon: Heading3, edit: { before: '### ', placeholder: 'Sub-subjudul', line: true } },
    { label: 'Tebal', icon: Bold, edit: { before: '**', after: '**', placeholder: 'teks tebal' } },
    { label: 'Miring', icon: Italic, edit: { before: '*', after: '*', placeholder: 'teks miring' } },
    { label: 'Tautan', icon: Link2, edit: { before: '[', after: '](https://)', placeholder: 'teks tautan' } },
    { label: 'Daftar', icon: List, edit: { before: '- ', placeholder: 'Poin', line: true } },
    { label: 'Daftar bernomor', icon: ListOrdered, edit: { before: '1. ', placeholder: 'Langkah', line: true } },
    { label: 'Kutipan', icon: Quote, edit: { before: '> ', placeholder: 'Kutipan narasumber', line: true } },
    { label: 'Garis pemisah', icon: Minus, edit: { before: '\n---\n', placeholder: '', line: true } },
]

export function MarkdownEditor({ id, value, onChange, onUploadImage, placeholder }: MarkdownEditorProps) {
    const textareaRef = useRef<HTMLTextAreaElement>(null)
    const fileRef = useRef<HTMLInputElement>(null)
    const [mode, setMode] = useState<'tulis' | 'pratinjau'>('tulis')
    const [isUploading, setIsUploading] = useState(false)
    const [uploadError, setUploadError] = useState<string | null>(null)

    const replaceSelection = (build: (selected: string) => { text: string; cursorStart: number; cursorEnd: number }) => {
        const el = textareaRef.current
        if (!el) return
        const start = el.selectionStart
        const end = el.selectionEnd
        const { text, cursorStart, cursorEnd } = build(value.slice(start, end))
        const next = value.slice(0, start) + text + value.slice(end)
        onChange(next.slice(0, ARTICLE_MAX_LENGTH))
        requestAnimationFrame(() => {
            el.focus()
            el.setSelectionRange(start + cursorStart, start + cursorEnd)
        })
    }

    const applyEdit = ({ before, after = '', placeholder: ph, line }: Edit) => {
        replaceSelection((selected) => {
            const el = textareaRef.current
            const atLineStart = !el || el.selectionStart === 0 || value[el.selectionStart - 1] === '\n'
            const prefix = line && !atLineStart ? `\n${before}` : before
            const body = line && selected.includes('\n')
                ? selected.split('\n').map((l) => `${before}${l}`).join('\n').slice(before.length)
                : selected || ph
            const text = `${prefix}${body}${after}`
            return { text, cursorStart: prefix.length, cursorEnd: prefix.length + body.length }
        })
    }

    const handleImage = async (file: File | undefined) => {
        if (!file) return
        setUploadError(null)
        setIsUploading(true)
        const result = await onUploadImage(file)
        setIsUploading(false)
        if (fileRef.current) fileRef.current.value = ''
        if ('error' in result) {
            setUploadError(result.error)
            return
        }
        const alt = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/[[\]()]/g, '').trim().slice(0, 80) || 'Gambar'
        replaceSelection(() => {
            const text = `\n![${alt}](${result.url})\n`
            return { text, cursorStart: 3, cursorEnd: 3 + alt.length }
        })
    }

    return (
        <div className="overflow-hidden rounded-xl border border-slate-200 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/10">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-2 py-1.5">
                <div className="flex flex-wrap items-center gap-0.5" role="toolbar" aria-label="Format isi artikel">
                    {TOOLS.map(({ label, icon: Icon, edit }) => (
                        <button
                            key={label}
                            type="button"
                            title={label}
                            aria-label={label}
                            disabled={mode !== 'tulis'}
                            onClick={() => applyEdit(edit)}
                            className="cursor-pointer rounded-lg p-1.5 text-slate-500 transition hover:bg-white hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            <Icon className="size-4" />
                        </button>
                    ))}
                    <button
                        type="button"
                        title="Sisipkan gambar"
                        aria-label="Sisipkan gambar"
                        disabled={mode !== 'tulis' || isUploading}
                        onClick={() => fileRef.current?.click()}
                        className="cursor-pointer rounded-lg p-1.5 text-slate-500 transition hover:bg-white hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        {isUploading ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
                    </button>
                    <input
                        ref={fileRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        aria-label="Berkas gambar untuk isi artikel"
                        onChange={(e) => handleImage(e.target.files?.[0])}
                    />
                </div>
                <div className="flex items-center gap-1 rounded-lg bg-white p-0.5 shadow-xs">
                    {(['tulis', 'pratinjau'] as const).map((m) => (
                        <button
                            key={m}
                            type="button"
                            onClick={() => setMode(m)}
                            aria-pressed={mode === m}
                            className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
                                mode === m ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-900'
                            }`}
                        >
                            {m === 'tulis' ? <PenLine className="size-3" /> : <Eye className="size-3" />}
                            {m === 'tulis' ? 'Tulis' : 'Pratinjau'}
                        </button>
                    ))}
                </div>
            </div>

            {mode === 'tulis' ? (
                <textarea
                    id={id}
                    ref={textareaRef}
                    rows={12}
                    value={value}
                    maxLength={ARTICLE_MAX_LENGTH}
                    onChange={(e) => onChange(e.target.value)}
                    placeholder={placeholder}
                    className="block w-full resize-y border-0 px-3.5 py-3 font-mono text-[12px] leading-relaxed text-slate-900 outline-none"
                />
            ) : (
                <div className="max-h-[420px] min-h-[240px] overflow-y-auto bg-white px-5 py-2">
                    {value.trim() ? (
                        <ArticleBody content={value} />
                    ) : (
                        <p className="py-10 text-center text-xs font-medium text-slate-400">Belum ada isi artikel untuk dipratinjau.</p>
                    )}
                </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/50 px-3.5 py-2 text-[11px] text-slate-400">
                <span>
                    Baris kosong = paragraf baru · <code>## Subjudul</code> · <code>**tebal**</code> · <code>[teks](https://…)</code>
                </span>
                <span>
                    {value.length.toLocaleString('id-ID')} / {ARTICLE_MAX_LENGTH.toLocaleString('id-ID')}
                </span>
            </div>
            {uploadError && (
                <p role="alert" className="border-t border-red-100 bg-red-50 px-3.5 py-2 text-[11px] font-semibold text-red-700">
                    {uploadError}
                </p>
            )}
        </div>
    )
}

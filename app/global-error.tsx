'use client'

import './globals.css'
import ErrorView from './error'

/**
 * Batas galat terakhir (layout akar gagal dirender). Memakai tampilan yang sama
 * dengan app/error.tsx; dokumen & CSS global harus disediakan sendiri di sini.
 */
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
    return (
        <html lang="id">
            <body className="font-sans antialiased">
                <title>Terjadi Kesalahan | HIMATIFA UMSURA</title>
                <ErrorView error={error} retry={retry} />
            </body>
        </html>
    )
}

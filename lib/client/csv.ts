import { toCsv } from '@/lib/security/privacy'

/**
 * Unduh CSV dengan aman:
 * - setiap sel di-escape (anti CSV/formula injection, lihat csvCell),
 * - memakai Blob (bukan data: URI, yang terpotong bila ada karakter '#'),
 * - diawali BOM agar Excel membaca UTF-8 dengan benar.
 */
export function downloadCsv(filename: string, rows: unknown[][]): void {
    const blob = new Blob(['﻿', toCsv(rows)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename.replace(/[^\w.\-]+/g, '_')
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 0)
}

export const todayStamp = () => new Date().toISOString().split('T')[0]

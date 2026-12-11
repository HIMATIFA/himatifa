/** Penyamaran data pribadi untuk tampilan publik & ekspor yang aman. */

export function maskPhone(phone: string | null | undefined): string {
    if (!phone) return '-'
    const digits = phone.replace(/\s/g, '')
    if (digits.length <= 6) return '*'.repeat(digits.length)
    return `${digits.slice(0, 4)}${'*'.repeat(Math.max(digits.length - 7, 3))}${digits.slice(-3)}`
}

export function maskEmail(email: string | null | undefined): string {
    if (!email || !email.includes('@')) return '-'
    const [local, domain] = email.split('@')
    const visible = local.slice(0, Math.min(2, Math.max(local.length - 1, 1)))
    return `${visible}${'*'.repeat(Math.max(local.length - visible.length, 2))}@${domain}`
}

/**
 * Sel CSV aman dari "CSV/formula injection": nilai yang diawali = + - @ tab/CR
 * diberi prefiks apostrof agar Excel/Sheets tidak mengeksekusinya sebagai rumus.
 */
const FORMULA_PREFIX = /^[=+\-@\t\r\uFF1D\uFF0B\uFF0D\uFF20]/
/** Angka biasa (mis. -5, +12%, 1.500,00) atau placeholder "-" bukan rumus. */
const PLAIN_NUMBER = /^[+-]?(\d[\d.,]*)?%?$/

export function csvCell(value: unknown): string {
    let s = value === null || value === undefined ? '' : String(value)
    if (FORMULA_PREFIX.test(s) && !PLAIN_NUMBER.test(s)) s = `'${s}`
    return `"${s.replace(/"/g, '""')}"`
}

export function toCsv(rows: unknown[][]): string {
    return rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
}

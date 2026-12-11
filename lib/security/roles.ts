/**
 * Matriks role & akses route — SATU sumber kebenaran untuk proxy, layout server,
 * Sidebar, dan redirect setelah login. Otorisasi data tetap ditegakkan RLS.
 */

export const APP_ROLES = ['admin', 'sekum', 'bendum', 'adminekraf', 'medkom', 'medkom_staf'] as const
export type AppRole = (typeof APP_ROLES)[number]

/** Nilai role yang mungkin tersimpan di tabel `profiles` (termasuk alias lama). */
export type StoredRole = AppRole | 'ekraf'

export const ROLE_HOME: Record<AppRole, string> = {
    admin: '/admin',
    sekum: '/sekum/surat',
    bendum: '/bendum/kas',
    adminekraf: '/adminekraf',
    medkom: '/admin/berita',
    medkom_staf: '/admin/berita',
}

export const PROTECTED_PREFIXES = ['/admin', '/sekum', '/bendum', '/adminekraf', '/medkom'] as const

/** Aturan paling spesifik ditulis lebih dulu. Admin selalu diizinkan. */
const ACCESS_RULES: ReadonlyArray<{ prefix: string; roles: readonly AppRole[] }> = [
    { prefix: '/sekum/lpj', roles: ['sekum', 'bendum'] },
    { prefix: '/bendum/lpj', roles: ['sekum', 'bendum'] },
    { prefix: '/sekum', roles: ['sekum'] },
    { prefix: '/bendum', roles: ['bendum'] },
    { prefix: '/adminekraf', roles: ['adminekraf'] },
    // MEDKOMINFO: staf menulis berita & mengunggah media; Kepala Departemen
    // mengelola seluruh konten publik, kanal masuk, dan analitik.
    { prefix: '/admin/berita', roles: ['medkom', 'medkom_staf'] },
    { prefix: '/admin/media', roles: ['medkom', 'medkom_staf'] },
    { prefix: '/admin/agenda', roles: ['medkom'] },
    { prefix: '/admin/kategori', roles: ['medkom'] },
    { prefix: '/admin/aspirasi', roles: ['medkom'] },
    { prefix: '/admin/pesan', roles: ['medkom'] },
    { prefix: '/admin/analytics', roles: ['medkom'] },
    { prefix: '/medkom/kalender', roles: ['medkom', 'medkom_staf'] },
    { prefix: '/medkom/permintaan', roles: ['medkom', 'medkom_staf'] },
    { prefix: '/medkom', roles: ['medkom'] },
    { prefix: '/admin', roles: [] },
]

export function normalizeRole(role: unknown): AppRole | null {
    if (role === 'ekraf') return 'adminekraf'
    return typeof role === 'string' && (APP_ROLES as readonly string[]).includes(role) ? (role as AppRole) : null
}

export function matchesPrefix(pathname: string, prefix: string): boolean {
    return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

export function isProtectedPath(pathname: string): boolean {
    return PROTECTED_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix))
}

export function canAccessPath(role: AppRole, pathname: string): boolean {
    if (!isProtectedPath(pathname)) return true
    if (role === 'admin') return true
    const rule = ACCESS_RULES.find((r) => matchesPrefix(pathname, r.prefix))
    return rule ? rule.roles.includes(role) : false
}

export function hasRole(role: AppRole, allowed: readonly AppRole[]): boolean {
    return role === 'admin' || allowed.includes(role)
}

export function homePathFor(role: AppRole): string {
    return ROLE_HOME[role]
}

/**
 * Validasi parameter `next` setelah login agar tidak menjadi open redirect:
 * hanya path internal yang dilindungi dan boleh diakses role tersebut.
 */
export function safeNextPath(next: unknown, role: AppRole): string {
    if (typeof next !== 'string' || next.length > 300) return homePathFor(role)
    if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\') || /[\r\n\t]/.test(next)) {
        return homePathFor(role)
    }
    let pathname: string
    try {
        pathname = new URL(next, 'http://internal.local').pathname
    } catch {
        return homePathFor(role)
    }
    if (!isProtectedPath(pathname) || !canAccessPath(role, pathname)) return homePathFor(role)
    return pathname
}

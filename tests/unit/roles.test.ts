import { describe, expect, it } from 'vitest'
import { canAccessPath, hasRole, isProtectedPath, normalizeRole, safeNextPath } from '@/lib/security/roles'

describe('normalizeRole', () => {
    it('menerima role valid & alias lama', () => {
        expect(normalizeRole('admin')).toBe('admin')
        expect(normalizeRole('ekraf')).toBe('adminekraf')
        expect(normalizeRole('bendum')).toBe('bendum')
    })

    it('menolak role tidak dikenal (case-sensitive, bukan string)', () => {
        for (const value of ['Admin', 'superadmin', '', null, undefined, 1, { role: 'admin' }]) {
            expect(normalizeRole(value)).toBeNull()
        }
    })
})

describe('matriks akses route', () => {
    const cases: [Parameters<typeof canAccessPath>[0], string, boolean][] = [
        ['admin', '/admin', true],
        ['admin', '/sekum/surat', true],
        ['admin', '/bendum/kas', true],
        ['sekum', '/sekum/surat', true],
        ['sekum', '/sekum/lpj', true],
        ['sekum', '/bendum/kas', false],
        ['sekum', '/admin', false],
        ['sekum', '/admin/audit', false],
        ['bendum', '/bendum/kas', true],
        ['bendum', '/bendum/lpj', true],
        ['bendum', '/sekum/lpj', true],
        ['bendum', '/sekum/surat', false],
        ['bendum', '/sekum/notulensi', false],
        ['adminekraf', '/adminekraf', true],
        ['adminekraf', '/admin', false],
        ['adminekraf', '/sekum/lpj', false],
    ]
    it.each(cases)('%s → %s = %s', (role, path, expected) => {
        expect(canAccessPath(role, path)).toBe(expected)
    })

    it('pencocokan prefix berbasis segmen (bukan startsWith mentah)', () => {
        expect(isProtectedPath('/administrator')).toBe(false)
        expect(isProtectedPath('/admin-panel')).toBe(false)
        expect(isProtectedPath('/adminekraf/x')).toBe(true)
        expect(isProtectedPath('/sekumx')).toBe(false)
    })

    it('admin selalu lolos hasRole', () => {
        expect(hasRole('admin', [])).toBe(true)
        expect(hasRole('sekum', ['bendum'])).toBe(false)
    })
})

describe('safeNextPath (anti open redirect)', () => {
    it('meneruskan path internal yang boleh diakses', () => {
        expect(safeNextPath('/sekum/surat', 'sekum')).toBe('/sekum/surat')
        expect(safeNextPath('/admin/audit?tab=1', 'admin')).toBe('/admin/audit')
    })

    it('menolak URL eksternal & trik penyamaran', () => {
        for (const next of ['https://evil.com', '//evil.com', '/\\evil.com', '\\\\evil.com', 'javascript:alert(1)', '/%0d%0aSet-Cookie:x', ' /admin']) {
            expect(safeNextPath(next, 'admin')).toBe('/admin')
        }
    })

    it('menolak path yang tidak boleh diakses role tersebut (termasuk traversal)', () => {
        expect(safeNextPath('/admin', 'sekum')).toBe('/sekum/surat')
        expect(safeNextPath('/sekum/../admin', 'sekum')).toBe('/sekum/surat')
        expect(safeNextPath('/login', 'bendum')).toBe('/bendum/kas')
        expect(safeNextPath(undefined, 'adminekraf')).toBe('/adminekraf')
        expect(safeNextPath('/' + 'a'.repeat(400), 'admin')).toBe('/admin')
    })
})

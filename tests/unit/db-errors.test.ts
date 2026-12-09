import { describe, expect, it } from 'vitest'
import { dbErrorCode, friendlyDbError } from '@/lib/security/db-errors'

describe('friendlyDbError', () => {
    it('menerjemahkan kode terkontrol HMT:*', () => {
        expect(dbErrorCode({ message: 'HMT:ALREADY_CHECKED_IN' })).toBe('ALREADY_CHECKED_IN')
        expect(friendlyDbError({ message: 'HMT:ALREADY_CHECKED_IN' })).toMatch(/sudah tercatat hadir/)
    })

    it('tidak membocorkan detail SQL/skema untuk error lain', () => {
        const leaked = friendlyDbError({ message: 'relation "public.secret_table" does not exist' }, 'Gagal.')
        expect(leaked).toBe('Gagal.')
        expect(friendlyDbError(null)).toMatch(/Terjadi kesalahan/)
    })
})

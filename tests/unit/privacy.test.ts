import { describe, expect, it } from 'vitest'
import { csvCell, maskEmail, maskPhone, toCsv } from '@/lib/security/privacy'

describe('masking data pribadi', () => {
    it('menyamarkan nomor telepon', () => {
        expect(maskPhone('081234567890')).toBe('0812*****890')
        expect(maskPhone('12345')).toBe('*****')
        expect(maskPhone(null)).toBe('-')
    })

    it('menyamarkan email', () => {
        expect(maskEmail('budi@example.com')).toBe('bu**@example.com')
        expect(maskEmail('a@x.co')).toBe('a**@x.co')
        expect(maskEmail('bukan-email')).toBe('-')
        expect(maskEmail(undefined)).toBe('-')
    })
})

describe('CSV aman dari formula injection', () => {
    it.each([
        ['=1+1', `"'=1+1"`],
        ['+cmd|x', `"'+cmd|x"`],
        ['-2+3+cmd|calc', `"'-2+3+cmd|calc"`],
        ['@SUM(A1)', `"'@SUM(A1)"`],
        ['\t=x', `"'\t=x"`],
        ['＝HYPERLINK("x")', `"'＝HYPERLINK(""x"")"`],
    ])('memberi prefiks pada %j', (input, expected) => {
        expect(csvCell(input)).toBe(expected)
    })

    it('tidak mengubah angka biasa & placeholder', () => {
        expect(csvCell('-')).toBe('"-"')
        expect(csvCell('-5')).toBe('"-5"')
        expect(csvCell('+12%')).toBe('"+12%"')
        expect(csvCell(15000)).toBe('"15000"')
        expect(csvCell(null)).toBe('""')
    })

    it('meng-escape tanda kutip & menyusun baris CRLF', () => {
        expect(csvCell('Dia bilang "halo"')).toBe('"Dia bilang ""halo"""')
        expect(toCsv([['a', 'b'], ['c']])).toBe('"a","b"\r\n"c"')
    })
})

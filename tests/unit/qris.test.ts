import { describe, expect, it } from 'vitest'
import { buildDynamicQris, crc16, formatQrisAmount, inspectQris, parseTlv, QrisError } from '@/lib/payments/qris'
import { createDynamicQris } from '@/lib/payments/merchant'
import { resolvePaymentKind } from '@/lib/payments/payment-kind'

// Payload hasil decode poster QRIS resmi HIMATIFA (informasi publik).
const STATIC =
    '00020101021126610016ID.CO.SHOPEE.WWW01189360091800235417790208235417790303UMI' +
    '51440014ID.CO.QRIS.WWW0215ID10265742336680303UMI5204572253033605802ID5908himatifa' +
    '6008SURABAYA61056011362070703A016304AEF5'

function tags(payload: string) {
    return Object.fromEntries(parseTlv(payload).map((e) => [e.tag, e.value]))
}

describe('crc16 (CRC-16/CCITT-FALSE)', () => {
    it('cocok dengan vektor uji standar "123456789" = 29B1', () => {
        expect(crc16('123456789')).toBe('29B1')
    })

    it('cocok dengan CRC yang tercetak di QRIS HIMATIFA', () => {
        expect(crc16(STATIC.slice(0, -4))).toBe('AEF5')
    })
})

describe('inspectQris', () => {
    it('membaca identitas merchant QRIS statis', () => {
        const info = inspectQris(STATIC)
        expect(info).toMatchObject({
            merchantName: 'himatifa',
            merchantCity: 'SURABAYA',
            postalCode: '60113',
            nmid: 'ID1026574233668',
            isDynamic: false,
            amount: null,
            currency: '360',
            country: 'ID',
        })
    })

    it('menolak CRC yang salah (QR rusak / dimanipulasi)', () => {
        expect(() => inspectQris(STATIC.slice(0, -4) + '0000')).toThrow(/CRC tidak cocok/)
    })

    it('menolak payload yang isinya diubah tanpa menghitung ulang CRC', () => {
        const tampered = STATIC.replace('5908himatifa', '5908penipuan')
        expect(() => inspectQris(tampered)).toThrow(QrisError)
    })

    it('menolak struktur TLV yang terpotong', () => {
        expect(() => inspectQris(STATIC.slice(0, 60))).toThrow(QrisError)
    })

    it('menolak mata uang selain Rupiah', () => {
        const body = STATIC.slice(0, -4).replace('5303360', '5303840')
        expect(() => inspectQris(body + crc16(body))).toThrow(/Rupiah/)
    })
})

describe('buildDynamicQris', () => {
    it('membuat QRIS dinamis bernominal pas dengan CRC valid', () => {
        const dynamic = buildDynamicQris(STATIC, 26000)
        const t = tags(dynamic)
        expect(t['01']).toBe('12')
        expect(t['54']).toBe('26000')
        expect(dynamic).toContain('540526000')
        expect(dynamic.endsWith(crc16(dynamic.slice(0, -4)))).toBe(true)
        expect(inspectQris(dynamic)).toMatchObject({ isDynamic: true, amount: '26000', nmid: 'ID1026574233668' })
    })

    it('tidak mengubah identitas merchant (akun penerima tetap sama)', () => {
        const before = tags(STATIC)
        const after = tags(buildDynamicQris(STATIC, 15000))
        for (const tag of ['00', '26', '51', '52', '53', '58', '59', '60', '61', '62']) {
            expect(after[tag]).toBe(before[tag])
        }
    })

    it('menempatkan tag 54 setelah 53 dan CRC di akhir', () => {
        const order = parseTlv(buildDynamicQris(STATIC, 1000)).map((e) => e.tag)
        expect(order).toEqual(['00', '01', '26', '51', '52', '53', '54', '58', '59', '60', '61', '62', '63'])
    })

    it('mengganti nominal bila payload dasar sudah dinamis', () => {
        const first = buildDynamicQris(STATIC, 1000)
        const second = buildDynamicQris(first, 2500)
        expect(tags(second)['54']).toBe('2500')
        expect(parseTlv(second).filter((e) => e.tag === '54')).toHaveLength(1)
    })

    it('menolak nominal nol, negatif, NaN, atau terlalu besar', () => {
        for (const bad of [0, -1000, Number.NaN, Number.POSITIVE_INFINITY, 1e14]) {
            expect(() => buildDynamicQris(STATIC, bad)).toThrow(QrisError)
        }
    })

    it('menolak payload dasar yang tidak valid', () => {
        expect(() => buildDynamicQris('bukan-qris', 1000)).toThrow(QrisError)
    })
})

describe('formatQrisAmount', () => {
    it('format bilangan bulat & desimal', () => {
        expect(formatQrisAmount(15000)).toBe('15000')
        expect(formatQrisAmount(15000.5)).toBe('15000.50')
        expect(formatQrisAmount(1000.004)).toBe('1000')
    })
})

describe('createDynamicQris (konfigurasi server)', () => {
    it('memakai QRIS resmi HIMATIFA secara default', () => {
        const qris = createDynamicQris(41000)
        expect(qris).not.toBeNull()
        expect(qris).toMatchObject({ merchantName: 'himatifa', nmid: 'ID1026574233668', amount: '41000' })
    })
})

describe('resolvePaymentKind', () => {
    it('membedakan QRIS & COD lama berdasarkan biaya admin', () => {
        expect(resolvePaymentKind('QRIS', 0)).toBe('qris')
        expect(resolvePaymentKind('Tunai / QRIS', 1000)).toBe('qris')
        expect(resolvePaymentKind('Tunai / QRIS', 0)).toBe('cod')
        expect(resolvePaymentKind('SeaBank', 0)).toBe('seabank')
        expect(resolvePaymentKind('DANA', 0)).toBe('dana')
        expect(resolvePaymentKind(null, 0)).toBe('cod')
    })
})

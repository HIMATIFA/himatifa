import 'server-only'
import { buildDynamicQris, inspectQris, QrisError } from '@/lib/payments/qris'

/**
 * Payload QRIS statis HIMATIFA (NMID ID1026574233668, tercetak di poster QRIS resmi,
 * bukan rahasia). Dapat diganti tanpa ubah kode lewat env `QRIS_STATIC_PAYLOAD`
 * (hasil decode QR statis yang baru); payload yang tidak lolos validasi ditolak.
 */
const DEFAULT_QRIS_PAYLOAD =
    '00020101021126610016ID.CO.SHOPEE.WWW01189360091800235417790208235417790303UMI' +
    '51440014ID.CO.QRIS.WWW0215ID10265742336680303UMI5204572253033605802ID5908himatifa' +
    '6008SURABAYA61056011362070703A016304AEF5'

/** Batas waktu pembayaran pesanan (sama dengan hitung mundur di halaman pesanan). */
export const PAYMENT_WINDOW_MS = 24 * 60 * 60 * 1000

export interface DynamicQris {
    payload: string
    merchantName: string
    merchantCity: string
    nmid: string | null
    amount: string
}

function merchantPayload(): string | null {
    const raw = process.env.QRIS_STATIC_PAYLOAD?.trim() || DEFAULT_QRIS_PAYLOAD
    try {
        inspectQris(raw)
        return raw
    } catch (err) {
        console.error('[qris] QRIS_STATIC_PAYLOAD tidak valid:', err instanceof QrisError ? err.message : err)
        return null
    }
}

/** QRIS dinamis bernominal pas, atau null bila konfigurasi QRIS tidak valid. */
export function createDynamicQris(amount: number): DynamicQris | null {
    const base = merchantPayload()
    if (!base) return null
    try {
        const payload = buildDynamicQris(base, amount)
        const info = inspectQris(payload)
        return {
            payload,
            merchantName: info.merchantName,
            merchantCity: info.merchantCity,
            nmid: info.nmid,
            amount: info.amount ?? '',
        }
    } catch (err) {
        console.error('[qris] gagal membuat QRIS dinamis:', err)
        return null
    }
}

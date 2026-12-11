export type PaymentKind = 'qris' | 'seabank' | 'dana' | 'cod'

/** Label metode bayar yang disimpan di kolom ekraf_orders.payment_method. */
export const PAYMENT_METHOD_LABELS = ['QRIS', 'SeaBank', 'DANA', 'Tunai / QRIS'] as const
export type PaymentMethodLabel = (typeof PAYMENT_METHOD_LABELS)[number]

/**
 * Data lama menyimpan QRIS & COD sebagai 'Tunai / QRIS' (dibedakan oleh biaya admin
 * QRIS); pesanan baru menyimpan 'QRIS' secara eksplisit.
 */
export function resolvePaymentKind(method: string | null, adminFee: number): PaymentKind {
    if (method === 'QRIS') return 'qris'
    if (method === 'SeaBank') return 'seabank'
    if (method === 'DANA') return 'dana'
    return adminFee > 0 ? 'qris' : 'cod'
}

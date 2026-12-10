'use server'

import { headers } from 'next/headers'
import { resolvePaymentKind, type PaymentKind } from '@/lib/payments/payment-kind'
import { createDynamicQris, PAYMENT_WINDOW_MS, type DynamicQris } from '@/lib/payments/merchant'
import { friendlyDbError } from '@/lib/security/db-errors'
import { maskEmail, maskPhone } from '@/lib/security/privacy'
import { consumeRateLimit, formatRetryAfter, RATE_LIMITS } from '@/lib/security/rate-limit'
import { getClientIp, hashIdentifier } from '@/lib/security/request'
import { checkoutSchema, firstIssueMessage, orderLookupSchema, PROOF_MAX_BYTES } from '@/lib/security/validation'
import { getAdminClient, ServerConfigError } from '@/lib/supabase/admin'

type Result<T> = ({ ok: true } & T) | { ok: false; error: string }

const UNAVAILABLE = 'Layanan pemesanan sedang tidak tersedia. Silakan hubungi admin via WhatsApp.'

async function clientKey() {
    return hashIdentifier('ip', getClientIp(await headers()))
}

function serverFailure(err: unknown, context: string): { ok: false; error: string } {
    if (err instanceof ServerConfigError) {
        console.error(`[ekraf:${context}] konfigurasi server belum lengkap: ${err.message}`)
        return { ok: false, error: UNAVAILABLE }
    }
    console.error(`[ekraf:${context}]`, err)
    return { ok: false, error: 'Terjadi kesalahan pada server. Silakan coba lagi.' }
}

// ---------------------------------------------------------------------------
// Checkout
// ---------------------------------------------------------------------------
export interface CreateOrderInput {
    customerName: string
    customerPhone: string
    customerEmail: string
    paymentOption: string
    items: { productId: string; qty: number }[]
    website?: string
}

export async function createOrderAction(
    input: CreateOrderInput
): Promise<Result<{ orderCode: string; token: string; subtotal: number; adminFee: number; total: number }>> {
    const parsed = checkoutSchema.safeParse(input)
    if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) }

    const limit = await consumeRateLimit(RATE_LIMITS.orderCreate, await clientKey())
    if (!limit.allowed) {
        return { ok: false, error: `Terlalu banyak pesanan dari perangkat ini. Coba lagi dalam ${formatRetryAfter(limit.retryAfterSeconds)}.` }
    }

    try {
        const { customerName, customerPhone, customerEmail, paymentOption, items } = parsed.data
        const { data, error } = await getAdminClient().rpc('create_ekraf_order', {
            p_customer_name: customerName,
            p_customer_contact: customerPhone,
            p_customer_email: customerEmail,
            p_payment_option: paymentOption,
            p_items: items.map((item) => ({ product_id: item.productId, qty: item.qty })),
        })
        if (error) {
            console.warn('[ekraf:create] ditolak database:', error.message)
            return { ok: false, error: friendlyDbError(error, 'Pesanan gagal dibuat. Silakan coba lagi.') }
        }
        const result = data as { order_code: string; tracking_token: string; subtotal: number; admin_fee: number; total: number }
        return {
            ok: true,
            orderCode: result.order_code,
            token: result.tracking_token,
            subtotal: Number(result.subtotal),
            adminFee: Number(result.admin_fee),
            total: Number(result.total),
        }
    } catch (err) {
        return serverFailure(err, 'create')
    }
}

// ---------------------------------------------------------------------------
// Pelacakan pesanan (kode + token rahasia, pencocokan exact)
// ---------------------------------------------------------------------------
export interface TrackedOrder {
    orderCode: string
    customerName: string
    customerPhoneMasked: string
    customerEmailMasked: string
    paymentMethod: string | null
    /** Metode bayar yang sudah dinormalisasi server (termasuk data lama). */
    paymentKind: PaymentKind
    status: 'Diproses' | 'Selesai' | 'Batal'
    createdAt: string
    items: { id: string; name: string; price: number; qty: number }[]
    baseTotal: number
    adminFee: number
    grandTotal: number
    proofUploadedAt: string | null
    /** Batas pembayaran (ISO). */
    expiresAt: string
    /** QRIS dinamis bernominal pas; hanya untuk pesanan QRIS yang masih menunggu pembayaran. */
    qris: DynamicQris | null
}

const ORDER_COLUMNS =
    'id, order_code, product_name, qty, unit_price, admin_fee, total_price, status, payment_method, created_at, customer_name, customer_contact, customer_email, payment_proof_uploaded_at'

interface OrderRow {
    id: string | number
    order_code: string
    product_name: string | null
    qty: number
    unit_price: number | string
    admin_fee: number | string | null
    total_price: number | string
    status: TrackedOrder['status']
    payment_method: string | null
    created_at: string
    customer_name: string
    customer_contact: string | null
    customer_email: string | null
    payment_proof_uploaded_at: string | null
    payment_proof_path?: string | null
}

async function loadOrderRows(orderCode: string, token: string, columns = ORDER_COLUMNS): Promise<OrderRow[]> {
    const { data, error } = await getAdminClient()
        .from('ekraf_orders')
        .select(columns)
        .eq('tracking_token', token)
        .order('created_at', { ascending: true })
        .order('order_code', { ascending: true })
    if (error) throw error
    const rows = (data ?? []) as unknown as OrderRow[]
    const belongsToOrder = (code: string) =>
        code === orderCode || (code.startsWith(orderCode) && /^-\d+$/.test(code.slice(orderCode.length)))
    return rows.filter((row) => belongsToOrder(row.order_code))
}

export async function getOrderAction(orderCode: string, token: string): Promise<Result<{ order: TrackedOrder }>> {
    const parsed = orderLookupSchema.safeParse({ orderCode, token })
    if (!parsed.success) return { ok: false, error: 'Tautan pesanan tidak valid.' }

    const limit = await consumeRateLimit(RATE_LIMITS.orderLookup, await clientKey())
    if (!limit.allowed) return { ok: false, error: 'Terlalu banyak permintaan. Coba lagi sebentar lagi.' }

    try {
        const rows = await loadOrderRows(parsed.data.orderCode, parsed.data.token)
        if (!rows.length) return { ok: false, error: 'Pesanan tidak ditemukan.' }

        const first = rows[0]
        const adminFee = rows.reduce((sum, r) => sum + Number(r.admin_fee || 0), 0)
        const grandTotal = rows.reduce((sum, r) => sum + Number(r.total_price || 0), 0)
        const paymentKind = resolvePaymentKind(first.payment_method, adminFee)
        const expiresAtMs = new Date(first.created_at).getTime() + PAYMENT_WINDOW_MS
        const awaitingPayment = first.status === 'Diproses' && Date.now() < expiresAtMs
        // Nominal QRIS selalu dari total di database, tidak pernah dari input klien.
        const qris = paymentKind === 'qris' && awaitingPayment && grandTotal > 0 ? createDynamicQris(grandTotal) : null
        return {
            ok: true,
            order: {
                orderCode: parsed.data.orderCode,
                customerName: first.customer_name,
                customerPhoneMasked: maskPhone(first.customer_contact),
                customerEmailMasked: maskEmail(first.customer_email),
                paymentMethod: first.payment_method,
                paymentKind,
                status: first.status,
                createdAt: first.created_at,
                items: rows.map((r) => ({
                    id: String(r.id),
                    name: r.product_name || 'Layanan HIMATIFA',
                    price: Number(r.unit_price),
                    qty: Number(r.qty),
                })),
                baseTotal: Math.max(0, grandTotal - adminFee),
                adminFee,
                grandTotal,
                proofUploadedAt: first.payment_proof_uploaded_at,
                expiresAt: new Date(expiresAtMs).toISOString(),
                qris,
            },
        }
    } catch (err) {
        return serverFailure(err, 'lookup')
    }
}

// ---------------------------------------------------------------------------
// Upload bukti pembayaran (bucket privat)
// ---------------------------------------------------------------------------
const SIGNATURES: { mime: string; ext: string; test: (b: Uint8Array) => boolean }[] = [
    { mime: 'image/jpeg', ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
    { mime: 'image/png', ext: 'png', test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
    {
        mime: 'image/webp',
        ext: 'webp',
        test: (b) =>
            b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
            b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
    },
    { mime: 'application/pdf', ext: 'pdf', test: (b) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d },
]

/** Tipe file ditentukan dari isi (magic bytes), bukan dari nama/MIME kiriman klien. */
function detectFileType(bytes: Uint8Array) {
    return SIGNATURES.find((sig) => bytes.length >= 12 && sig.test(bytes)) ?? null
}

export async function uploadPaymentProofAction(formData: FormData): Promise<Result<{ uploadedAt: string }>> {
    const parsed = orderLookupSchema.safeParse({ orderCode: formData.get('orderCode'), token: formData.get('token') })
    if (!parsed.success) return { ok: false, error: 'Tautan pesanan tidak valid.' }

    const file = formData.get('file')
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: 'Pilih file bukti transfer terlebih dahulu.' }
    if (file.size > PROOF_MAX_BYTES) return { ok: false, error: 'Ukuran file maksimal 4 MB.' }

    const limit = await consumeRateLimit(RATE_LIMITS.proofUpload, await clientKey())
    if (!limit.allowed) {
        return { ok: false, error: `Terlalu banyak unggahan. Coba lagi dalam ${formatRetryAfter(limit.retryAfterSeconds)}.` }
    }

    const bytes = new Uint8Array(await file.arrayBuffer())
    const type = detectFileType(bytes)
    if (!type) return { ok: false, error: 'Format file harus JPG, PNG, WEBP, atau PDF.' }

    try {
        const admin = getAdminClient()
        const rows = await loadOrderRows(parsed.data.orderCode, parsed.data.token, `${ORDER_COLUMNS}, payment_proof_path`)
        if (!rows.length) return { ok: false, error: 'Pesanan tidak ditemukan.' }
        if (rows[0].status !== 'Diproses') return { ok: false, error: 'Pesanan ini sudah tidak menunggu pembayaran.' }

        const path = `${parsed.data.orderCode}/${crypto.randomUUID()}.${type.ext}`
        const { error: uploadError } = await admin.storage.from('ekraf-bukti').upload(path, bytes, {
            contentType: type.mime,
            upsert: false,
            cacheControl: '0',
        })
        if (uploadError) throw uploadError

        const uploadedAt = new Date().toISOString()
        const { error: updateError } = await admin
            .from('ekraf_orders')
            .update({ payment_proof_path: path, payment_proof_uploaded_at: uploadedAt })
            .eq('tracking_token', parsed.data.token)
        if (updateError) {
            await admin.storage.from('ekraf-bukti').remove([path])
            throw updateError
        }

        const previous = rows[0].payment_proof_path
        if (previous && previous !== path) {
            await admin.storage.from('ekraf-bukti').remove([previous])
        }
        return { ok: true, uploadedAt }
    } catch (err) {
        return serverFailure(err, 'proof')
    }
}

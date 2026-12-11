import { z } from '@/lib/zod'

/** Hapus karakter kontrol (kecuali baris baru & tab) dan rapikan spasi tepi. */
export function sanitizeText(value: unknown): string {
    if (typeof value !== 'string') return ''
    return value
        .normalize('NFC')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩]/g, '')
        .trim()
}

const text = (min: number, max: number, label: string) =>
    z.preprocess(
        sanitizeText,
        z.string().min(min, `${label} minimal ${min} karakter.`).max(max, `${label} maksimal ${max} karakter.`)
    )

const optionalText = (max: number, label: string) =>
    z.preprocess(
        (v) => {
            const s = sanitizeText(v)
            return s === '' ? undefined : s
        },
        z.string().max(max, `${label} maksimal ${max} karakter.`).optional()
    )

/** Honeypot anti-bot: field tersembunyi yang wajib kosong. */
export const honeypot = z.preprocess(sanitizeText, z.string().max(0, 'Permintaan ditolak.'))

export const emailField = z.preprocess(
    (v) => sanitizeText(v).toLowerCase(),
    z.email('Format email tidak valid.').max(254, 'Email terlalu panjang.')
)

/** Nomor WhatsApp Indonesia/internasional, dinormalisasi ke digit (+ opsional). */
export const phoneField = z.preprocess(
    (v) => sanitizeText(v).replace(/[\s\-().]/g, ''),
    z.string().regex(/^\+?[0-9]{8,15}$/, 'Nomor WhatsApp tidak valid (8–15 digit).')
)

export const nimField = z.preprocess(
    (v) => sanitizeText(v).replace(/\s/g, '').toUpperCase(),
    z.string().regex(/^[0-9A-Z]{5,20}$/, 'NIM hanya boleh berisi huruf/angka (5–20 karakter).')
)

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------
export const loginSchema = z.object({
    email: emailField,
    password: z.string().min(1, 'Kata sandi wajib diisi.').max(200, 'Kata sandi terlalu panjang.'),
    website: honeypot,
    next: z.string().max(300).optional(),
})

// ---------------------------------------------------------------------------
// Aspirasi
// ---------------------------------------------------------------------------
export const ASPIRASI_CATEGORIES = [
    'Akademik & Perkuliahan',
    'Fasilitas Laboratorium',
    'Program Kerja HIMATIFA',
    'Kemahasiswaan & UKT',
    'Lainnya',
] as const

export const ASPIRASI_SENTIMENTS = ['ide', 'fasilitas', 'akademik', 'apresiasi'] as const

export const aspirasiSchema = z
    .object({
        sentiment: z.enum(ASPIRASI_SENTIMENTS),
        category: z.enum(ASPIRASI_CATEGORIES),
        isAnonymous: z.boolean(),
        name: optionalText(120, 'Nama'),
        nim: z.preprocess((v) => (sanitizeText(v) === '' ? undefined : v), nimField.optional()),
        message: text(15, 2000, 'Pesan aspirasi'),
        website: honeypot,
    })
    .transform((data) => ({
        ...data,
        name: data.isAnonymous ? undefined : data.name,
        nim: data.isAnonymous ? undefined : data.nim,
    }))

export const ticketSchema = z.preprocess(
    (v) => sanitizeText(v).toUpperCase(),
    z.string().regex(/^ASP-[0-9A-Z-]{4,20}$/, 'Format nomor tiket tidak valid.')
)

// ---------------------------------------------------------------------------
// Ekraf
// ---------------------------------------------------------------------------
export const PAYMENT_OPTIONS = ['qris', 'seabank', 'dana', 'cod'] as const
export type PaymentOption = (typeof PAYMENT_OPTIONS)[number]

export const checkoutSchema = z.object({
    customerName: text(2, 120, 'Nama pemesan'),
    customerPhone: phoneField,
    customerEmail: emailField,
    paymentOption: z.enum(PAYMENT_OPTIONS),
    items: z
        .array(
            z.object({
                productId: z.string().min(1).max(64).regex(/^[0-9a-zA-Z-]+$/, 'Produk tidak valid.'),
                qty: z.number().int().min(1).max(50),
            })
        )
        .min(1, 'Keranjang kosong.')
        .max(20, 'Maksimal 20 jenis produk per pesanan.'),
    website: honeypot.optional(),
})

export const orderCodeField = z.preprocess(
    (v) => sanitizeText(v).toUpperCase(),
    z.string().regex(/^ORD-[0-9A-Z]{4,10}$/, 'Kode pesanan tidak valid.')
)

export const orderLookupSchema = z.object({
    orderCode: orderCodeField,
    token: z.uuid('Token pesanan tidak valid.'),
})

export const PROOF_MAX_BYTES = 4 * 1024 * 1024

// ---------------------------------------------------------------------------
// Kontak
// ---------------------------------------------------------------------------
export const contactSchema = z.object({
    name: text(2, 120, 'Nama'),
    institution: optionalText(160, 'Instansi'),
    email: emailField,
    category: optionalText(80, 'Kategori'),
    message: text(10, 4000, 'Pesan'),
    website: honeypot,
})

// ---------------------------------------------------------------------------
// Presensi
// ---------------------------------------------------------------------------
export const ATTENDANCE_STATUSES = ['Hadir', 'Izin', 'Sakit'] as const

export const presensiSchema = z.object({
    sessionCode: z.preprocess(
        (v) => sanitizeText(v).toUpperCase(),
        z.string().regex(/^PRES-[0-9A-Z]{5,8}$/, 'Kode sesi tidak valid.')
    ),
    fullName: text(2, 120, 'Nama lengkap'),
    nim: nimField,
    division: optionalText(80, 'Divisi'),
    attendanceStatus: z.enum(ATTENDANCE_STATUSES),
    notes: optionalText(500, 'Catatan'),
    website: honeypot,
})

// ---------------------------------------------------------------------------
// Pendaftaran agenda
// ---------------------------------------------------------------------------
export const eventRegistrationSchema = z.object({
    agendaId: z.uuid('Agenda tidak valid.'),
    fullName: text(2, 120, 'Nama lengkap'),
    nim: nimField,
    whatsapp: phoneField,
    consent: z.preprocess(
        (v) => v === true || v === 'on' || v === 'true',
        z.literal(true, 'Centang persetujuan penggunaan data untuk melanjutkan.')
    ),
    website: honeypot,
})

// ---------------------------------------------------------------------------
// Chatbot
// ---------------------------------------------------------------------------
export const CHAT_USER_MAX_CHARS = 1000

// Balasan CS (model) boleh lebih panjang; pesan pengguna dibatasi ketat.
export const chatSchema = z.object({
    messages: z
        .array(
            z.discriminatedUnion('sender', [
                z.object({
                    sender: z.literal('user'),
                    text: z.preprocess(sanitizeText, z.string().min(1).max(CHAT_USER_MAX_CHARS)),
                }),
                z.object({
                    sender: z.literal('cs'),
                    text: z.preprocess(sanitizeText, z.string().min(1).max(4000)),
                }),
            ])
        )
        .min(1)
        .max(30),
})

/** Ubah error zod menjadi satu pesan yang ramah pengguna. */
export function firstIssueMessage(error: z.ZodError): string {
    const issue = error.issues[0]
    if (!issue) return 'Data tidak valid.'
    return issue.message && !issue.message.startsWith('Invalid') ? issue.message : 'Data yang dikirim tidak valid.'
}

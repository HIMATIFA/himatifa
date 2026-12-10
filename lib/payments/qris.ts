/**
 * QRIS (EMVCo Merchant-Presented Mode) — parser, validator & pembuat QRIS dinamis.
 *
 * QRIS statis (dicetak di poster) tidak memuat nominal, sehingga pembeli harus
 * mengetik sendiri jumlahnya. QRIS dinamis dibuat dari payload statis yang sama:
 *   - tag 01 (Point of Initiation) diubah dari "11" (statis) menjadi "12" (dinamis)
 *   - tag 54 (Transaction Amount) disisipkan dengan nominal tagihan
 *   - tag 63 (CRC) dihitung ulang (CRC-16/CCITT-FALSE)
 * Identitas merchant (NMID, akun penerima) tidak berubah, jadi dana tetap masuk
 * ke rekening merchant yang sama. Modul ini murni (tanpa I/O) agar mudah diuji.
 */

export interface TlvEntry {
    tag: string
    value: string
}

export class QrisError extends Error {
    constructor(message: string) {
        super(message)
        this.name = 'QrisError'
    }
}

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) atas byte UTF-8, 4 digit hex kapital. */
export function crc16(input: string): string {
    let crc = 0xffff
    for (const byte of new TextEncoder().encode(input)) {
        crc ^= byte << 8
        for (let i = 0; i < 8; i++) {
            crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
        }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0')
}

/** Urai TLV EMVCo (tag 2 digit, panjang 2 digit). Melempar QrisError bila rusak. */
export function parseTlv(data: string): TlvEntry[] {
    const entries: TlvEntry[] = []
    let i = 0
    while (i < data.length) {
        const tag = data.slice(i, i + 2)
        const lengthText = data.slice(i + 2, i + 4)
        if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lengthText)) {
            throw new QrisError(`Struktur TLV tidak valid pada posisi ${i}.`)
        }
        const length = Number(lengthText)
        const value = data.slice(i + 4, i + 4 + length)
        if (value.length !== length) {
            throw new QrisError(`Panjang tag ${tag} tidak sesuai.`)
        }
        entries.push({ tag, value })
        i += 4 + length
    }
    return entries
}

function encodeTlv({ tag, value }: TlvEntry): string {
    if (value.length > 99) throw new QrisError(`Nilai tag ${tag} terlalu panjang.`)
    return `${tag}${String(value.length).padStart(2, '0')}${value}`
}

function findTag(entries: TlvEntry[], tag: string) {
    return entries.find((e) => e.tag === tag)?.value
}

export interface QrisInfo {
    merchantName: string
    merchantCity: string
    postalCode: string | null
    nmid: string | null
    isDynamic: boolean
    amount: string | null
    currency: string
    country: string
}

/**
 * Validasi menyeluruh payload QRIS: struktur TLV, urutan wajib (00 di awal,
 * 63 di akhir), CRC, versi format, mata uang Rupiah & identitas merchant.
 */
export function inspectQris(payload: string): QrisInfo {
    if (typeof payload !== 'string' || payload.length < 30 || payload.length > 512) {
        throw new QrisError('Panjang payload QRIS tidak wajar.')
    }
    const entries = parseTlv(payload)
    if (entries[0]?.tag !== '00' || entries[0].value !== '01') {
        throw new QrisError('Payload Format Indicator (tag 00) harus "01" di awal.')
    }
    const last = entries[entries.length - 1]
    if (last?.tag !== '63' || last.value.length !== 4) {
        throw new QrisError('CRC (tag 63) wajib berada di akhir payload.')
    }
    const expectedCrc = crc16(payload.slice(0, -4))
    if (last.value.toUpperCase() !== expectedCrc) {
        throw new QrisError(`CRC tidak cocok (tertulis ${last.value}, seharusnya ${expectedCrc}).`)
    }
    const tags = entries.map((e) => e.tag)
    if (new Set(tags).size !== tags.length) throw new QrisError('Ada tag QRIS yang duplikat.')

    const initiation = findTag(entries, '01')
    if (initiation !== undefined && initiation !== '11' && initiation !== '12') {
        throw new QrisError('Point of Initiation (tag 01) tidak dikenal.')
    }
    const currency = findTag(entries, '53')
    if (currency !== '360') throw new QrisError('Mata uang QRIS harus Rupiah (360).')
    const country = findTag(entries, '58')
    if (country !== 'ID') throw new QrisError('Kode negara QRIS harus ID.')
    const merchantName = findTag(entries, '59')
    const merchantCity = findTag(entries, '60')
    if (!merchantName || !merchantCity) throw new QrisError('Nama/kota merchant tidak ditemukan.')
    if (!entries.some((e) => Number(e.tag) >= 26 && Number(e.tag) <= 51)) {
        throw new QrisError('Informasi akun merchant (tag 26–51) tidak ditemukan.')
    }

    const amount = findTag(entries, '54') ?? null
    if (amount !== null && !/^\d{1,13}(\.\d{1,2})?$/.test(amount)) {
        throw new QrisError('Format nominal (tag 54) tidak valid.')
    }

    let nmid: string | null = null
    const qrisDomain = findTag(entries, '51')
    if (qrisDomain) {
        try {
            nmid = findTag(parseTlv(qrisDomain), '02') ?? null
        } catch {
            nmid = null
        }
    }

    return {
        merchantName,
        merchantCity,
        postalCode: findTag(entries, '61') ?? null,
        nmid,
        isDynamic: initiation === '12',
        amount,
        currency,
        country,
    }
}

/** Nominal Rupiah → format tag 54 ("15000" atau "15000.50"). */
export function formatQrisAmount(amount: number): string {
    if (!Number.isFinite(amount) || amount <= 0) {
        throw new QrisError('Nominal QRIS harus lebih dari 0.')
    }
    const rounded = Math.round(amount * 100) / 100
    const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2)
    if (!/^\d{1,13}(\.\d{1,2})?$/.test(text)) throw new QrisError('Nominal QRIS terlalu besar.')
    return text
}

/**
 * Buat QRIS dinamis bernominal pas dari payload QRIS (statis maupun dinamis).
 * Tag 54/63 lama dibuang, tag 01 diset "12", lalu CRC dihitung ulang.
 */
export function buildDynamicQris(basePayload: string, amount: number): string {
    inspectQris(basePayload)
    const amountText = formatQrisAmount(amount)

    const entries = parseTlv(basePayload).filter((e) => e.tag !== '54' && e.tag !== '63')
    const withoutInitiation = entries.filter((e) => e.tag !== '01')
    const body: TlvEntry[] = [
        ...withoutInitiation.filter((e) => e.tag === '00'),
        { tag: '01', value: '12' },
        ...withoutInitiation.filter((e) => e.tag !== '00'),
        { tag: '54', value: amountText },
    ]
    // Urutkan menurut nomor tag (00 tetap pertama karena terkecil); CRC di akhir.
    body.sort((a, b) => Number(a.tag) - Number(b.tag))

    const withoutCrc = body.map(encodeTlv).join('') + '6304'
    const payload = withoutCrc + crc16(withoutCrc)
    inspectQris(payload)
    return payload
}

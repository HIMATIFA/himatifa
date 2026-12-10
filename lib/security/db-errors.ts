/**
 * Menerjemahkan error terkontrol dari fungsi database (`HMT:<KODE>`) menjadi
 * pesan untuk pengguna. Error lain TIDAK diteruskan apa adanya ke klien
 * (mencegah kebocoran detail skema/SQL).
 */

const MESSAGES: Record<string, string> = {
    INVALID_NAME: 'Nama tidak valid.',
    INVALID_CONTACT: 'Nomor WhatsApp tidak valid.',
    INVALID_EMAIL: 'Email tidak valid.',
    INVALID_PAYMENT: 'Metode pembayaran tidak dikenal.',
    INVALID_ITEMS: 'Isi keranjang tidak valid. Muat ulang katalog lalu coba lagi.',
    PRODUCT_NOT_FOUND: 'Ada produk di keranjang yang sudah tidak tersedia. Silakan perbarui keranjang.',
    OUT_OF_STOCK: 'Stok produk tidak mencukupi.',
    SESSION_NOT_FOUND: 'Sesi presensi tidak ditemukan.',
    SESSION_CLOSED: 'Sesi presensi sudah ditutup.',
    INVALID_NIM: 'NIM tidak valid.',
    INVALID_STATUS: 'Status kehadiran tidak valid.',
    INVALID_DIVISION: 'Divisi terlalu panjang.',
    INVALID_NOTES: 'Catatan terlalu panjang.',
    ALREADY_CHECKED_IN: 'NIM ini sudah tercatat hadir pada sesi ini.',
    MFA_REQUIRED_TO_ENABLE: 'Verifikasi MFA (sesi AAL2) diperlukan untuk mewajibkan MFA bagi pengurus.',
    AGENDA_NOT_FOUND: 'Agenda tidak ditemukan atau belum dipublikasikan.',
    REGISTRATION_CLOSED: 'Pendaftaran untuk agenda ini sudah ditutup.',
    REGISTRATION_FULL: 'Kuota peserta agenda ini sudah penuh.',
    ALREADY_REGISTERED: 'NIM ini sudah terdaftar pada agenda tersebut.',
    INVALID_SETTINGS: 'Pengaturan tidak valid. Pastikan semua tautan diawali https://.',
    FORBIDDEN: 'Anda tidak memiliki akses untuk data ini.',
}

export function dbErrorCode(error: { message?: string } | null | undefined): string | null {
    const match = error?.message?.match(/HMT:([A-Z_]+)/)
    return match ? match[1] : null
}

export function friendlyDbError(
    error: { message?: string; details?: string | null } | null | undefined,
    fallback = 'Terjadi kesalahan pada server. Silakan coba lagi.'
): string {
    const code = dbErrorCode(error)
    if (!code) return fallback
    const base = MESSAGES[code] ?? fallback
    if (code === 'OUT_OF_STOCK' && error?.details && !error.details.startsWith('Stok')) {
        return `Stok "${error.details}" tidak mencukupi.`
    }
    return base
}

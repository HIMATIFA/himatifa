import { z } from 'zod'

/**
 * Zod v4 mendeteksi dukungan JIT dengan mencoba `Function("")`. CSP situs ini
 * melarang eval, jadi percobaan itu memicu laporan pelanggaran CSP di setiap
 * halaman (tidak merusak, tetapi membanjiri /api/csp-report). Mode jitless
 * mematikan deteksi tersebut. Selalu impor `z` dari modul ini, bukan dari 'zod'.
 */
z.config({ jitless: true })

export { z }

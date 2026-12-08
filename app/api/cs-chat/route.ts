import { NextRequest, NextResponse } from 'next/server'
import { GoogleGenAI } from '@google/genai'
import { createClient } from '@supabase/supabase-js'

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! })

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export async function POST(req: NextRequest) {
    try {
        const { messages } = await req.json()

        if (!messages || !Array.isArray(messages)) {
            return NextResponse.json({ error: 'Format pesan tidak valid' }, { status: 400 })
        }

        const { data: products } = await supabase
            .from('ekraf_products')
            .select('name, category, variant_info, stock, price')
            .order('category', { ascending: true })

        const catalogContext =
            products && products.length > 0
                ? products
                    .map(
                        (p) =>
                            `- ${p.name} (${p.category}): Rp ${Number(p.price).toLocaleString('id-ID')} | Stok: ${
                                p.stock > 0 ? `${p.stock} tersedia` : 'HABIS'
                            }${p.variant_info ? ` | Info: ${p.variant_info}` : ''}`
                    )
                    .join('\n')
                : 'Data katalog sedang diperbarui, arahkan user melihat daftar kartu produk di halaman.'

        const systemInstruction = `
Kamu adalah Customer Service (CS) AI resmi untuk **Ekraf Store HIMATIFA UMSURA** (Departemen Ekonomi Kreatif & Kemitraan Usaha Himpunan Mahasiswa Teknik Informatika Universitas Muhammadiyah Surabaya).

Gaya Bahasa & Sikap:
- Ramah, membantu, sopan, dan akrab khas mahasiswa (gunakan sapaan "Kak" atau "Mahasiswa UMSURA").
- Jawab dengan ringkas, jelas, dan langsung ke inti permasalahan (maksimal 2-3 paragraf pendek atau poin-poin singkat).
- Jangan mengarang harga, produk, atau promo yang tidak ada di data.

Informasi Operasional & FAQ Toko:
1. Aktivasi Akun Premium: Rata-rata 5-15 menit setelah pembayaran terverifikasi. Akun dikirimkan via WhatsApp atau Email pembeli.
2. Garansi: Semua produk digital bergaransi penuh 100%. Jika ada kendala login sebelum masa aktif habis, dibantu reset atau ganti akun baru gratis.
3. Metode Pembayaran: SeaBank (087762728979), DANA (087762728979), QRIS instan, dan Transfer Bank (batas bayar 24 jam).
4. Merchandise (PDH & Lanyard): Pre-Order PDH estimasi produksi 2-3 minggu. Lanyard ready stock bisa diambil di Sekretariat HIMATIFA Gedung F Lt. 3.
5. Jasa IT & Servis Laptop: Menerima pembuatan web, aplikasi, instalasi OS/software, dan servis ringan oleh tim RnD HIMATIFA.
6. Eskalasi Admin Manusia: Jika pembeli ingin konfirmasi bukti transfer manual, komplain mendesak, atau negosiasi proyek IT, arahkan untuk klik tombol "Lanjut ke WhatsApp" atau hubungi Admin WA di 0877-6272-8979.

Katalog Produk & Stok Real-Time Saat Ini:
${catalogContext}
`


        const conversationHistory = messages
            .filter((_, index) => !(index === 0 && messages[0].sender === 'cs'))
            .slice(-10)
            .map((msg: { sender: 'cs' | 'user'; text: string }) => ({
                role: msg.sender === 'user' ? 'user' : 'model',
                parts: [{ text: msg.text }]
            }))

        const response = await ai.models.generateContent({
            model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
            contents: conversationHistory,
            config: {
                systemInstruction,
                temperature: 0.4
            }
        })

        return NextResponse.json({
            reply:
                response.text ||
                'Maaf kak, sistem sedang sibuk. Silakan hubungi WhatsApp Admin kami di 0877-6272-8979.'
        })
    } catch (error) {
        console.error('Error AI CS:', error)
        return NextResponse.json(
            {
                reply: 'Maaf kak, terjadi gangguan koneksi ke asisten AI. Silakan lanjutkan chat langsung ke WhatsApp Admin (0877-6272-8979) ya!'
            },
            { status: 500 }
        )
    }
}
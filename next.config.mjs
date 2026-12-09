import { securityHeaders } from './lib/security/headers.mjs'

/** @type {import('next').NextConfig} */
const nextConfig = {
    // Error TypeScript TIDAK lagi diabaikan saat build: bug tipe harus diperbaiki.
    poweredByHeader: false,
    images: {
        // Aset statis sudah dikompresi (webp) di repo; gambar admin bisa dari URL mana pun,
        // jadi optimizer Next tidak dipakai untuk menghindari open image proxy.
        unoptimized: true,
    },
    experimental: {
        serverActions: {
            // Bukti transfer maks 4 MB + overhead multipart.
            bodySizeLimit: '4.5mb',
        },
    },
    async headers() {
        return [
            {
                source: '/:path*',
                headers: securityHeaders,
            },
        ]
    },
}

export default nextConfig

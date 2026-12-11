import { headers } from 'next/headers'

/**
 * Structured data (JSON-LD) yang aman: karakter `<` di-escape sehingga isi data
 * tidak pernah bisa menutup tag `<script>` (mencegah XSS via data SEO).
 * Nonce CSP diambil dari header request (diset proxy.ts) agar konsisten dengan
 * kebijakan script berbasis nonce.
 */
export async function JsonLd({ data, nonce }: { data: unknown; nonce?: string }) {
    const effectiveNonce = nonce ?? (await headers()).get('x-nonce') ?? undefined
    return (
        <script
            type="application/ld+json"
            nonce={effectiveNonce}
            // eslint-disable-next-line react/no-danger -- sudah di-serialize & di-escape di atas
            dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
        />
    )
}

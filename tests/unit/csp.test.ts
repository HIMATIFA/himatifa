import { describe, expect, it } from 'vitest'
import { buildContentSecurityPolicy, generateNonce } from '@/lib/security/csp'

describe('Content Security Policy', () => {
    const prod = buildContentSecurityPolicy({ nonce: 'abc123', isDev: false, supabaseUrl: 'https://proj.supabase.co' })

    it('production: nonce + strict-dynamic, tanpa unsafe-eval/unsafe-inline di script', () => {
        const script = prod.split('; ').find((d) => d.startsWith('script-src '))
        expect(script).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic'")
        expect(prod).toContain("object-src 'none'")
        expect(prod).toContain("frame-ancestors 'none'")
        expect(prod).toContain("base-uri 'self'")
        expect(prod).toContain('upgrade-insecure-requests')
        expect(prod).toContain("connect-src 'self' https://proj.supabase.co wss://proj.supabase.co")
    })

    it('development: mengizinkan eval & websocket HMR', () => {
        const dev = buildContentSecurityPolicy({ nonce: 'n', isDev: true, supabaseUrl: 'http://127.0.0.1:54321' })
        expect(dev).toContain("'unsafe-eval'")
        expect(dev).toContain('ws://127.0.0.1:54321')
        expect(dev).not.toContain('upgrade-insecure-requests')
    })

    it('nonce 128-bit acak & unik', () => {
        const a = generateNonce()
        const b = generateNonce()
        expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/)
        expect(a).not.toBe(b)
    })
})

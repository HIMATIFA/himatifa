import { describe, expect, it } from 'vitest'
import { consumeRateLimit, formatRetryAfter, peekRateLimit, resetRateLimit, type RateLimitRule } from '@/lib/security/rate-limit'

// Tanpa env Supabase, limiter memakai fallback memori (perilaku sama dengan versi database).
const rule: RateLimitRule = { bucket: `test-${Date.now()}`, limit: 3, windowSeconds: 60 }

describe('rate limiter (fallback memori)', () => {
    it('mengizinkan sampai batas lalu memblokir dengan retry-after', async () => {
        for (let i = 1; i <= 3; i++) {
            const result = await consumeRateLimit(rule, 'k1')
            expect(result.allowed).toBe(true)
            expect(result.remaining).toBe(3 - i)
        }
        const blocked = await consumeRateLimit(rule, 'k1')
        expect(blocked.allowed).toBe(false)
        expect(blocked.retryAfterSeconds).toBeGreaterThan(0)
    })

    it('peek tidak mengonsumsi kuota & reset membersihkan', async () => {
        await consumeRateLimit(rule, 'k2')
        const peek1 = await peekRateLimit(rule, 'k2')
        const peek2 = await peekRateLimit(rule, 'k2')
        expect(peek1.hits).toBe(1)
        expect(peek2.hits).toBe(1)
        await resetRateLimit(rule, 'k2')
        expect((await peekRateLimit(rule, 'k2')).hits).toBe(0)
    })

    it('format waktu tunggu dalam bahasa Indonesia', () => {
        expect(formatRetryAfter(45)).toBe('45 detik')
        expect(formatRetryAfter(125)).toBe('2 menit 05 detik')
    })
})

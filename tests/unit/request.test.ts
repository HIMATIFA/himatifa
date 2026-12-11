import { describe, expect, it } from 'vitest'
import { getClientIp, hashIdentifier, isSameOriginRequest } from '@/lib/security/request'

const h = (values: Record<string, string>) => new Headers(values)

describe('getClientIp', () => {
    it('memprioritaskan x-real-ip lalu entri pertama x-forwarded-for', () => {
        expect(getClientIp(h({ 'x-real-ip': '1.1.1.1', 'x-forwarded-for': '2.2.2.2' }))).toBe('1.1.1.1')
        expect(getClientIp(h({ 'x-forwarded-for': '3.3.3.3, 10.0.0.1' }))).toBe('3.3.3.3')
        expect(getClientIp(h({}))).toBe('unknown')
    })
})

describe('hashIdentifier', () => {
    it('deterministik, tidak menyimpan nilai mentah & terpisah per tujuan', () => {
        const a = hashIdentifier('login-email', 'Budi@Example.com')
        expect(a).toBe(hashIdentifier('login-email', 'budi@example.com'))
        expect(a).toMatch(/^[0-9a-f]{48}$/)
        expect(a).not.toContain('budi')
        expect(a).not.toBe(hashIdentifier('ip', 'budi@example.com'))
    })
})

describe('isSameOriginRequest', () => {
    it('menerima request dari origin yang sama', () => {
        expect(isSameOriginRequest(h({ origin: 'https://himatifa.or.id', host: 'himatifa.or.id', 'sec-fetch-site': 'same-origin' }))).toBe(true)
    })

    it('menolak cross-site & origin berbeda', () => {
        expect(isSameOriginRequest(h({ origin: 'https://evil.com', host: 'himatifa.or.id' }))).toBe(false)
        expect(isSameOriginRequest(h({ 'sec-fetch-site': 'cross-site', origin: 'https://himatifa.or.id', host: 'himatifa.or.id' }))).toBe(false)
        expect(isSameOriginRequest(h({ host: 'himatifa.or.id' }))).toBe(false)
    })
})

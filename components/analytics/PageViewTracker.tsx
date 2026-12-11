'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { classifyReferrer, detectDevice, INTERNAL_REFERRER, normalizeTrackedPath } from '@/lib/analytics/page-view'

const VISITOR_KEY = 'hmt_vid'
const SESSION_KEY = 'hmt_sid'
const ENDPOINT = '/api/track'

function randomId() {
    return typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
              (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16)
          )
}

function storedId(storage: Storage, key: string) {
    const existing = storage.getItem(key)
    if (existing && /^[0-9a-f-]{36}$/i.test(existing)) return existing
    const fresh = randomId()
    storage.setItem(key, fresh)
    return fresh
}

function trackingAllowed() {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean }
    const dnt = nav.doNotTrack ?? (window as Window & { doNotTrack?: string }).doNotTrack
    return dnt !== '1' && dnt !== 'yes' && nav.globalPrivacyControl !== true
}

function send(body: unknown, beacon = false) {
    const json = JSON.stringify(body)
    if (beacon && typeof navigator.sendBeacon === 'function') {
        navigator.sendBeacon(ENDPOINT, new Blob([json], { type: 'application/json' }))
        return Promise.resolve(null)
    }
    return fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: json,
        keepalive: true,
        credentials: 'same-origin',
    })
        .then((res) => (res.status === 201 ? (res.json() as Promise<{ id?: string }>) : null))
        .catch(() => null)
}

/**
 * Pencatat kunjungan first-party untuk dashboard analytics admin.
 * Tanpa cookie & tanpa pihak ketiga; menghormati Do Not Track / Global Privacy Control.
 */
export function PageViewTracker() {
    const pathname = usePathname()
    const current = useRef<{ viewId: string | null; startedAt: number; visitorId: string } | null>(null)
    const isFirstView = useRef(true)

    useEffect(() => {
        const flush = () => {
            const view = current.current
            if (!view?.viewId) return
            const seconds = Math.round((Date.now() - view.startedAt) / 1000)
            send({ type: 'duration', viewId: view.viewId, visitorId: view.visitorId, seconds: Math.min(seconds, 86_400) }, true)
            current.current = { ...view, viewId: null }
        }
        const onVisibility = () => {
            if (document.visibilityState === 'hidden') flush()
        }
        window.addEventListener('pagehide', flush)
        document.addEventListener('visibilitychange', onVisibility)
        return () => {
            window.removeEventListener('pagehide', flush)
            document.removeEventListener('visibilitychange', onVisibility)
            flush()
        }
    }, [pathname])

    useEffect(() => {
        if (!pathname) return
        const path = normalizeTrackedPath(pathname)
        if (!path) return
        let visitorId: string
        let sessionId: string
        try {
            if (!trackingAllowed()) return
            visitorId = storedId(localStorage, VISITOR_KEY)
            sessionId = storedId(sessionStorage, SESSION_KEY)
        } catch {
            return // penyimpanan diblokir (mode privat ketat): tidak dicatat
        }

        const referrer = isFirstView.current ? classifyReferrer(document.referrer, window.location.hostname) : INTERNAL_REFERRER
        isFirstView.current = false
        const startedAt = Date.now()
        current.current = { viewId: null, startedAt, visitorId }

        // Tunggu sebentar agar <title> halaman baru sudah terpasang.
        const timer = window.setTimeout(() => {
            send({
                type: 'view',
                path,
                title: document.title.slice(0, 200),
                referrer,
                device: detectDevice(navigator.userAgent, window.innerWidth),
                visitorId,
                sessionId,
            }).then((res) => {
                const id = res && typeof res === 'object' && 'id' in res ? res.id : null
                if (id && current.current && current.current.startedAt === startedAt) {
                    current.current = { ...current.current, viewId: id }
                }
            })
        }, 400)
        return () => window.clearTimeout(timer)
    }, [pathname])

    return null
}

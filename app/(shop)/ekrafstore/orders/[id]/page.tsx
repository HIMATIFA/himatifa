'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useParams } from 'next/navigation'
import { QRCodeCanvas } from 'qrcode.react'
import { getOrderAction, uploadPaymentProofAction } from '@/app/actions/ekraf'
import {
    ArrowLeft,
    Check,
    Clock,
    Copy,
    Download,
    MapPin,
    MessageCircle,
    Package,
    AlertTriangle,
    RefreshCw,
    QrCode,
    CreditCard,
    Upload,
    CheckCircle2,
    ExternalLink,
    Loader2
} from 'lucide-react'
import { useSiteProfile } from '@/lib/content/use-site-profile'
import { phoneDigits } from '@/lib/content/site-profile'

type PaymentMethod = 'qris' | 'transfer' | 'cod'

interface OrderItem {
    id: number | string
    name: string
    price: number
    qty: number
    category?: string
}

interface OrderData {
    orderId: string
    customerName: string
    customerPhone: string
    customerEmail: string
    paymentMethod: PaymentMethod
    selectedBank?: string
    items?: OrderItem[]
    baseTotal: number
    adminFee: number
    grandTotal: number
    createdAt: string
    dbStatus?: 'Diproses' | 'Selesai' | 'Batal'
    proofUploadedAt?: string | null
    expiresAt?: string
    qris?: { payload: string; merchantName: string; merchantCity: string; nmid: string | null } | null
}


const TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MISSING_TOKEN = 'missing-token'
const POLL_INTERVAL_MS = 20_000
const PROOF_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf'
const PROOF_MAX_BYTES = 4 * 1024 * 1024

type StoredOrder = Partial<OrderData> & { token?: string }

function readStoredOrder(code: string): StoredOrder | null {
    try {
        const raw = localStorage.getItem(`himatifa_order_${code}`)
        const parsed = raw ? (JSON.parse(raw) as unknown) : null
        return parsed && typeof parsed === 'object' ? (parsed as StoredOrder) : null
    } catch {
        return null
    }
}

function toDisplayMethod(kind: 'qris' | 'seabank' | 'dana' | 'cod'): { method: PaymentMethod; bank: string } {
    if (kind === 'dana') return { method: 'transfer', bank: 'dana' }
    if (kind === 'seabank') return { method: 'transfer', bank: 'seabank' }
    return { method: kind, bank: 'seabank' }
}

export default function OrderDetailPage() {
    // Kontak & rekening tujuan dari Pengaturan admin (site_settings.site_profile).
    const { ekrafPhone, ekrafAccountNumber, ekrafAccountHolder } = useSiteProfile()
    const ekrafWa = phoneDigits(ekrafPhone)
    const bankAccounts: Record<string, { name: string; number: string; holder: string }> = {
        seabank: { name: 'SeaBank', number: ekrafAccountNumber, holder: ekrafAccountHolder },
        dana: { name: 'DANA E-Wallet', number: ekrafAccountNumber, holder: ekrafAccountHolder },
    }
    const params = useParams()
    const rawId = typeof params?.id === 'string' ? decodeURIComponent(params.id) : ''
    const orderId = rawId.toUpperCase()

    const [copiedAccount, setCopiedAccount] = useState(false)
    const [copiedTotal, setCopiedTotal] = useState(false)
    const [orderData, setOrderData] = useState<OrderData | null>(null)
    const [isLoadingOrder, setIsLoadingOrder] = useState(true)

    const [timeLeft, setTimeLeft] = useState<{ hours: number; minutes: number; seconds: number }>({
        hours: 23,
        minutes: 59,
        seconds: 59
    })
    const [progressPercent, setProgressPercent] = useState(100)
    const [isExpired, setIsExpired] = useState(false)

    const [isCheckingPayment, setIsCheckingPayment] = useState(false)
    const [paymentVerified, setPaymentVerified] = useState(false)
    const [isUploaded, setIsUploaded] = useState(false)
    const [isUploading, setIsUploading] = useState(false)
    const [uploadError, setUploadError] = useState<string | null>(null)

    const [token, setToken] = useState<string | null>(null)
    const [tokenResolved, setTokenResolved] = useState(false)
    const [lookupError, setLookupError] = useState<string | null>(null)
    const terminalRef = useRef(false)
    const qrCanvasRef = useRef<HTMLCanvasElement>(null)

    // Token pelacakan ada di fragment URL (#t=...): tidak pernah dikirim ke server sebagai
    // bagian URL, tidak tercatat di log akses, dan tidak bocor lewat header Referer.
    useEffect(() => {
        if (!orderId) return
        const fromHash = new URLSearchParams(window.location.hash.slice(1)).get('t')
        const stored = readStoredOrder(orderId)
        const candidate =
            fromHash && TOKEN_PATTERN.test(fromHash)
                ? fromHash.toLowerCase()
                : stored?.token && TOKEN_PATTERN.test(stored.token)
                    ? stored.token
                    : null
        if (fromHash && candidate) {
            try {
                localStorage.setItem(`himatifa_order_${orderId}`, JSON.stringify({ ...(stored ?? {}), orderId, token: candidate }))
            } catch {
                // Penyimpanan lokal hanya untuk kemudahan membuka ulang di perangkat yang sama.
            }
        }
        setToken(candidate)
        setTokenResolved(true)
    }, [orderId])

    const fetchOrder = useCallback(async () => {
        if (!orderId) return
        const stored = readStoredOrder(orderId)
        const localFallback = stored?.items ? (stored as OrderData) : null

        if (!token) {
            setOrderData(localFallback)
            setLookupError(MISSING_TOKEN)
            setIsLoadingOrder(false)
            return
        }

        const result = await getOrderAction(orderId, token)
        if (result.ok) {
            const order = result.order
            // Metode bayar selalu dari server (localStorage bisa usang/diubah pengguna).
            const display = toDisplayMethod(order.paymentKind)
            setOrderData({
                orderId,
                customerName: order.customerName,
                customerPhone: order.customerPhoneMasked,
                customerEmail: order.customerEmailMasked,
                paymentMethod: display.method,
                selectedBank: display.bank,
                items: order.items,
                baseTotal: order.baseTotal,
                adminFee: order.adminFee,
                grandTotal: order.grandTotal,
                createdAt: order.createdAt,
                dbStatus: order.status,
                proofUploadedAt: order.proofUploadedAt,
                expiresAt: order.expiresAt,
                qris: order.qris
            })
            setLookupError(null)
            terminalRef.current = order.status !== 'Diproses'
            setPaymentVerified(order.status === 'Selesai')
            if (order.status === 'Batal') setIsExpired(true)
            if (order.proofUploadedAt) setIsUploaded(true)
        } else {
            setLookupError(result.error)
            setOrderData((prev) => prev ?? localFallback)
        }
        setIsLoadingOrder(false)
    }, [orderId, token])

    useEffect(() => {
        if (!tokenResolved) return
        fetchOrder()
        if (!token) return
        // Polling ringan via server (bukan realtime anon) agar data pesanan tidak bisa disadap.
        const interval = setInterval(() => {
            if (!terminalRef.current && document.visibilityState === 'visible') fetchOrder()
        }, POLL_INTERVAL_MS)
        return () => clearInterval(interval)
    }, [tokenResolved, token, fetchOrder])

    useEffect(() => {
        const createdAt = orderData?.createdAt ? new Date(orderData.createdAt).getTime() : Date.now()
        const twentyFourHours = 24 * 60 * 60 * 1000
        const serverExpiry = orderData?.expiresAt ? new Date(orderData.expiresAt).getTime() : NaN
        const expiryTime = Number.isFinite(serverExpiry) ? serverExpiry : createdAt + twentyFourHours

        const updateTimer = () => {
            if (orderData?.dbStatus === 'Batal') {
                setIsExpired(true)
                return
            }

            const now = Date.now()
            const diff = expiryTime - now

            if (diff <= 0) {
                setIsExpired(true)
                setTimeLeft({ hours: 0, minutes: 0, seconds: 0 })
                setProgressPercent(0)
            } else {
                const hours = Math.floor(diff / (1000 * 60 * 60))
                const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60))
                const seconds = Math.floor((diff % (1000 * 60)) / 1000)
                setTimeLeft({ hours, minutes, seconds })
                setProgressPercent((diff / twentyFourHours) * 100)
            }
        }

        updateTimer()
        const timer = setInterval(updateTimer, 1000)
        return () => clearInterval(timer)
    }, [orderData])

    const displayItems: OrderItem[] = orderData?.items || []
    const activePaymentMethod: PaymentMethod = orderData?.paymentMethod || 'transfer'
    const activeBankKey = orderData?.selectedBank || 'seabank'
    const activeBank = bankAccounts[activeBankKey] || bankAccounts.seabank

    const subtotal = orderData
        ? orderData.baseTotal
        : displayItems.reduce((acc, item) => acc + item.price * (item.qty || 1), 0)
    const adminFee = orderData ? orderData.adminFee : 0
    const grandTotal = orderData ? orderData.grandTotal : subtotal + adminFee

    const expiryDateFormatted = orderData?.createdAt
        ? new Date(new Date(orderData.createdAt).getTime() + 24 * 60 * 60 * 1000).toLocaleString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    }) + ' WIB'
        : '24 Jam sejak pemesanan'

    const handleCopy = (text: string, type: 'account' | 'total') => {
        navigator.clipboard.writeText(text)
        if (type === 'account') {
            setCopiedAccount(true)
            setTimeout(() => setCopiedAccount(false), 2000)
        } else {
            setCopiedTotal(true)
            setTimeout(() => setCopiedTotal(false), 2000)
        }
    }

    const handleDownloadQris = () => {
        const canvas = qrCanvasRef.current
        if (!canvas) return
        const link = document.createElement('a')
        link.href = canvas.toDataURL('image/png')
        link.download = `QRIS_HIMATIFA_${orderId}_Rp${grandTotal}.png`
        link.click()
    }

    const handleCheckPayment = async () => {
        setIsCheckingPayment(true)
        await fetchOrder()
        setTimeout(() => {
            setIsCheckingPayment(false)
        }, 600)
    }

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (!file || !token) return
        if (file.size > PROOF_MAX_BYTES) {
            setUploadError('Ukuran file maksimal 4 MB.')
            return
        }
        setIsUploading(true)
        setUploadError(null)
        const formData = new FormData()
        formData.set('orderCode', orderId)
        formData.set('token', token)
        formData.set('file', file)
        const result = await uploadPaymentProofAction(formData)
        setIsUploading(false)
        if (!result.ok) {
            setUploadError(result.error)
            return
        }
        setIsUploaded(true)
        setOrderData((prev) => (prev ? { ...prev, proofUploadedAt: result.uploadedAt } : prev))
    }

    const proofUploadSection = (
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
            <p className="text-xs font-bold text-white mb-1.5 flex items-center gap-1.5">
                <Upload className="size-3.5 text-blue-400" />
                <span>Unggah Bukti Pembayaran</span>
            </p>
            <p className="text-[11px] text-slate-400 mb-3">
                Bukti disimpan privat dan hanya dapat dilihat Admin Ekraf untuk verifikasi.
            </p>

            <label htmlFor="pesanan-1"
                className={`flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-900/60 p-4 text-center transition ${
                    token && !isUploading ? 'cursor-pointer hover:border-blue-500' : 'cursor-not-allowed opacity-60'
                }`}
            >
                <input id="pesanan-1"
                    type="file"
                    accept={PROOF_ACCEPT}
                    onChange={handleFileUpload}
                    disabled={!token || isUploading}
                    className="hidden"
                />
                {isUploading ? (
                    <div className="flex items-center gap-2 text-blue-300 text-xs font-bold">
                        <Loader2 className="size-4 animate-spin" />
                        <span>Mengunggah bukti pembayaran...</span>
                    </div>
                ) : isUploaded ? (
                    <div className="flex flex-col items-center gap-1 text-emerald-400 text-xs font-bold">
                        <span className="flex items-center gap-2">
                            <CheckCircle2 className="size-4" />
                            Bukti pembayaran terkirim ke Admin Ekraf
                        </span>
                        <span className="text-[10px] font-medium text-slate-400">Klik untuk mengganti file</span>
                    </div>
                ) : (
                    <>
                        <Upload className="size-5 text-slate-400 mb-1" />
                        <span className="text-xs font-semibold text-slate-300">
                            {token ? 'Pilih file bukti pembayaran' : 'Buka dari tautan pesanan untuk mengunggah'}
                        </span>
                        <span className="text-[10px] text-slate-500">Maks. 4 MB (JPG, PNG, WEBP, PDF)</span>
                    </>
                )}
            </label>
            {uploadError && (
                <p role="alert" className="mt-2 text-[11px] font-semibold text-red-400">
                    {uploadError}
                </p>
            )}
        </div>
    )

    if (isLoadingOrder) {
        return (
            <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-500">
                <Loader2 className="size-7 animate-spin text-blue-600" />
                <p className="text-xs font-semibold">Memuat detail pesanan {orderId}...</p>
            </div>
        )
    }

    if (!orderData) {
        return (
            <main className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
                <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-sm">
                    <AlertTriangle className="mx-auto size-8 text-amber-500" />
                    <h1 className="mt-3 text-lg font-bold text-slate-900">Pesanan tidak dapat ditampilkan</h1>
                    <p className="mt-2 text-xs leading-relaxed text-slate-500">
                        {lookupError && lookupError !== MISSING_TOKEN
                            ? lookupError
                            : 'Tautan pelacakan tidak lengkap. Gunakan tautan yang muncul setelah checkout, atau hubungi Admin Ekraf dengan menyebutkan kode pesanan.'}
                    </p>
                    <p className="mt-3 font-mono text-xs font-bold text-slate-700">{orderId}</p>
                    <div className="mt-5 flex flex-col gap-2">
                        <a
                            href={`https://wa.me/${ekrafWa}?text=${encodeURIComponent(`Halo Admin Ekraf HIMATIFA, saya ingin menanyakan status pesanan ${orderId}.`)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-500"
                        >
                            <MessageCircle className="size-4" /> Hubungi Admin via WhatsApp
                        </a>
                        <Link
                            href="/ekrafstore"
                            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                            <ArrowLeft className="size-4" /> Kembali ke Katalog
                        </Link>
                    </div>
                </div>
            </main>
        )
    }

    return (
        <main className="min-h-screen bg-slate-50 text-slate-800 selection:bg-blue-100">
            <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 px-4 py-3.5 backdrop-blur-md sm:px-6 lg:px-8">
                <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
                    <Link
                        href="/ekrafstore"
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs sm:text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-blue-600 active:scale-95"
                    >
                        <ArrowLeft className="size-4" />
                        <span>Kembali ke Katalog</span>
                    </Link>

                    <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-500 hidden sm:inline">Status Transaksi:</span>
                        <span
                            className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                                paymentVerified
                                    ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                                    : isExpired
                                        ? 'bg-red-100 text-red-700 border border-red-200'
                                        : 'bg-amber-100 text-amber-700 border border-amber-200'
                            }`}
                        >
                            {paymentVerified
                                ? '✓ Pembayaran Terverifikasi'
                                : isExpired
                                    ? '✕ Kadaluarsa / Batal'
                                    : 'Menunggu Pembayaran'}
                        </span>
                    </div>
                </div>
            </header>

            <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10 mb-16">
                {lookupError && (
                    <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                        <AlertTriangle className="size-4 shrink-0 mt-0.5 text-amber-600" />
                        <p className="font-medium leading-relaxed">
                            {lookupError === MISSING_TOKEN
                                ? 'Data di bawah berasal dari perangkat ini dan belum terverifikasi server. Buka pesanan lewat tautan lengkap yang muncul setelah checkout untuk melihat status terbaru & mengunggah bukti bayar.'
                                : `${lookupError} Data di bawah mungkin belum yang terbaru.`}
                        </p>
                    </div>
                )}

                <div
                    className={`mb-6 overflow-hidden rounded-3xl border p-5 sm:p-7 lg:p-8 shadow-xs transition-colors ${
                        paymentVerified
                            ? 'border-emerald-200 bg-emerald-50/70'
                            : isExpired
                                ? 'border-red-200 bg-red-50/80'
                                : 'border-amber-200 bg-gradient-to-r from-amber-50/90 via-white to-amber-50/70'
                    }`}
                >
                    <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <div className="flex items-center gap-2 mb-2">
                                <span className="rounded-md border border-slate-300 bg-white px-2.5 py-0.5 text-[10px] font-mono font-bold uppercase text-slate-700">
                                    ID: {orderId}
                                </span>
                                <span className="rounded-md bg-blue-100 text-blue-700 px-2.5 py-0.5 text-[10px] font-bold uppercase">
                                    {activePaymentMethod === 'qris'
                                        ? 'QRIS Dinamis'
                                        : activePaymentMethod === 'transfer'
                                            ? activeBank.name
                                            : 'COD Sekre'}
                                </span>
                            </div>

                            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
                                {paymentVerified
                                    ? 'Pembayaran Berhasil Dikonfirmasi!'
                                    : isExpired
                                        ? 'Pesanan Telah Kadaluarsa / Dibatalkan'
                                        : activePaymentMethod === 'cod'
                                            ? 'Pesanan Siap Diambil di Sekre'
                                            : 'Selesaikan Pembayaran Anda'}
                            </h1>

                            <p className="mt-1 text-xs sm:text-sm text-slate-600 font-normal">
                                {paymentVerified
                                    ? 'Akses akun premium atau jadwal pengambilan telah dikirimkan ke WhatsApp/Email Anda.'
                                    : isExpired
                                        ? 'Pesanan tidak lagi aktif. Silakan pesan ulang produk dari katalog Ekraf Store.'
                                        : activePaymentMethod === 'cod'
                                            ? 'Tunjukkan ID pesanan ini ke pengurus di Sekretariat HIMATIFA Gedung F Lt. 3.'
                                            : `Pembayaran berlaku hingga: ${expiryDateFormatted}`}
                            </p>
                        </div>

                        {!isExpired && !paymentVerified && activePaymentMethod !== 'cod' && (
                            <div className="flex flex-col items-center sm:items-end shrink-0">
                                <div className="flex items-center gap-2 rounded-2xl border border-amber-300 bg-white p-3.5 shadow-sm">
                                    <Clock className="size-5 text-amber-600 animate-pulse" />
                                    <div>
                                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                            Sisa Waktu Bayar
                                        </p>
                                        <div className="font-mono text-base font-extrabold text-slate-900 tracking-wider">
                                            <span>{String(timeLeft.hours).padStart(2, '0')}</span>h :{' '}
                                            <span>{String(timeLeft.minutes).padStart(2, '0')}</span>m :{' '}
                                            <span>{String(timeLeft.seconds).padStart(2, '0')}</span>s
                                        </div>
                                    </div>
                                </div>
                                <div className="w-full bg-amber-200 h-1.5 rounded-full mt-2 overflow-hidden">
                                    <div
                                        className="bg-amber-600 h-full transition-all duration-1000"
                                        style={{ width: `${progressPercent}%` }}
                                    />
                                </div>
                            </div>
                        )}

                        {paymentVerified && (
                            <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-emerald-600 text-white shadow-md">
                                <CheckCircle2 className="size-8" />
                            </div>
                        )}
                    </div>
                </div>

                <div className="grid gap-6 lg:grid-cols-[1.4fr_1.1fr] lg:items-start">
                    <div className="flex flex-col gap-6">
                        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-7 shadow-xs">
                            <h2 className="mb-4 flex items-center gap-2 text-sm sm:text-base font-bold text-slate-900">
                                <Package className="size-4.5 text-blue-600" />
                                <span>Rincian Paket Layanan / Produk</span>
                            </h2>

                            <div className="flex flex-col gap-3.5 border-b border-slate-100 pb-5">
                                {displayItems.length > 0 ? (
                                    displayItems.map((item, idx) => (
                                        <div key={item.id || idx} className="flex items-center justify-between gap-4">
                                            <div className="flex items-center gap-3">
                                                <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-slate-50 border border-slate-200 text-blue-600">
                                                    <Package className="size-5" />
                                                </div>
                                                <div>
                                                    <p className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-1">
                                                        {item.name}
                                                    </p>
                                                    <p className="text-[11px] text-slate-400 mt-0.5">
                                                        {item.qty || 1} &times; Rp {item.price.toLocaleString('id-ID')}
                                                    </p>
                                                </div>
                                            </div>
                                            <span className="text-xs sm:text-sm font-extrabold text-slate-900 shrink-0 font-mono">
                                                Rp {((item.qty || 1) * item.price).toLocaleString('id-ID')}
                                            </span>
                                        </div>
                                    ))
                                ) : (
                                    <div className="py-4 text-center text-xs text-slate-400">
                                        Data pesanan siap diproses.
                                    </div>
                                )}
                            </div>

                            <div className="mt-4 space-y-2 text-xs">
                                <div className="flex justify-between text-slate-500">
                                    <span>Subtotal Produk</span>
                                    <span className="font-semibold text-slate-800 font-mono">
                                        Rp {subtotal.toLocaleString('id-ID')}
                                    </span>
                                </div>
                                <div className="flex justify-between text-slate-500">
                                    <span>Biaya Transaksi ({activePaymentMethod.toUpperCase()})</span>
                                    <span className="font-semibold text-slate-800 font-mono">
                                        {adminFee > 0 ? `Rp ${adminFee.toLocaleString('id-ID')}` : 'Gratis (Rp 0)'}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-sm">
                                    <span className="font-bold text-slate-900">Total Pembayaran Pas</span>
                                    <div className="flex items-center gap-2">
                                        <span
                                            className={`text-lg sm:text-xl font-extrabold font-mono ${
                                                isExpired ? 'text-slate-400 line-through' : 'text-blue-600'
                                            }`}
                                        >
                                            Rp {grandTotal.toLocaleString('id-ID')}
                                        </span>
                                        <button
                                            onClick={() => handleCopy(grandTotal.toString(), 'total')}
                                            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                                            title="Salin Nominal Pas"
                                        >
                                            {copiedTotal ? (
                                                <Check className="size-4 text-emerald-600" />
                                            ) : (
                                                <Copy className="size-4" />
                                            )}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-7 shadow-xs">
                            <h2 className="mb-4 flex items-center gap-2 text-sm sm:text-base font-bold text-slate-900">
                                <MapPin className="size-4.5 text-blue-600" />
                                <span>Informasi Pemesan & Pengiriman Akun</span>
                            </h2>

                            <div className="grid gap-3.5 sm:grid-cols-2 text-xs">
                                <div>
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                        Nama Penerima
                                    </span>
                                    <p className="font-bold text-slate-900 mt-0.5">
                                        {orderData?.customerName || 'Mahasiswa UMSURA'}
                                    </p>
                                </div>
                                <div>
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                        WhatsApp Aktif
                                    </span>
                                    <p className="font-bold text-slate-900 mt-0.5">
                                        {orderData?.customerPhone || '-'}
                                    </p>
                                </div>
                                <div className="sm:col-span-2">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                        Email Akun
                                    </span>
                                    <p className="font-medium text-slate-700 mt-0.5">
                                        {orderData?.customerEmail || '-'}
                                    </p>
                                </div>
                                <div className="sm:col-span-2 border-t border-slate-100 pt-3">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                        Sekretariat Fisik
                                    </span>
                                    <p className="font-semibold text-slate-800 mt-0.5 leading-relaxed">
                                        Sekretariat HIMATIFA UMSURA, Gedung F Lt. 3, Kampus Sutorejo No. 59, Surabaya.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="rounded-3xl border border-slate-800 bg-slate-900 p-6 sm:p-7 text-white shadow-xl">
                        <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-5">
                            <div className="flex items-center gap-2">
                                {activePaymentMethod === 'qris' ? (
                                    <QrCode className="size-5 text-blue-400" />
                                ) : (
                                    <CreditCard className="size-5 text-emerald-400" />
                                )}
                                <h3 className="text-base font-bold text-white">
                                    {activePaymentMethod === 'qris'
                                        ? 'Pembayaran QRIS Dinamis'
                                        : activePaymentMethod === 'transfer'
                                            ? `Transfer ${activeBank.name}`
                                            : 'Bayar Tunai di Sekre'}
                                </h3>
                            </div>
                            <span className="rounded-md bg-slate-800 border border-slate-700 px-2 py-0.5 text-[10px] font-mono font-bold text-blue-400">
                                24H EXPIRY
                            </span>
                        </div>

                        {isExpired ? (
                            <div className="rounded-2xl border border-red-900/50 bg-red-950/40 p-6 text-center">
                                <AlertTriangle className="size-10 text-red-400 mx-auto mb-3" />
                                <h4 className="text-sm font-bold text-white">Batas Waktu Pembayaran Habis</h4>
                                <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                                    Pesanan dibatalkan atau melewati batas 24 jam. Silakan ulangi pembelian dari katalog
                                    produk.
                                </p>
                                <Link
                                    href="/ekrafstore"
                                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 transition"
                                >
                                    <RefreshCw className="size-3.5" />
                                    <span>Pesan Ulang Produk</span>
                                </Link>
                            </div>
                        ) : paymentVerified ? (
                            <div className="rounded-2xl border border-emerald-800 bg-emerald-950/40 p-6 text-center">
                                <CheckCircle2 className="size-10 text-emerald-400 mx-auto mb-3" />
                                <h4 className="text-base font-bold text-white">Lunas & Terverifikasi Admin</h4>
                                <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                                    Admin Ekraf HIMATIFA telah memvalidasi pesanan Anda. Cek pesan masuk di WhatsApp
                                    atau Email untuk detail akun premium Anda.
                                </p>
                                <Link
                                    href="/ekrafstore"
                                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-700 transition"
                                >
                                    <span>Kembali Belanja</span>
                                </Link>
                            </div>
                        ) : (
                            <div className="space-y-5">
                                {activePaymentMethod === 'qris' && (
                                    <div className="flex flex-col items-center text-center">
                                        <p className="text-xs text-slate-300 mb-4 leading-relaxed">
                                            Scan dari aplikasi e-wallet (GoPay, OVO, DANA, ShopeePay, LinkAja) atau
                                            mobile banking. Nominal <strong className="text-white">sudah terisi otomatis</strong>.
                                        </p>

                                        <div className="w-full max-w-[280px] rounded-2xl bg-white p-4 shadow-lg text-slate-900">
                                            <div className="flex items-center justify-between pb-2 border-b border-slate-200 mb-2">
                                                <div className="text-left">
                                                    <span className="font-extrabold text-xs text-blue-700 tracking-wider">
                                                        QRIS
                                                    </span>
                                                    <span className="text-[9px] text-slate-400 font-bold block">
                                                        {orderData.qris ? 'DINAMIS · NOMINAL PAS' : 'STATIS · ISI NOMINAL MANUAL'}
                                                    </span>
                                                </div>
                                                <span className="text-[10px] font-black text-rose-600 bg-rose-50 border border-rose-200 px-1.5 py-0.2 rounded">
                                                    GPN
                                                </span>
                                            </div>

                                            <div className="text-center mb-2">
                                                <p className="text-xs font-extrabold uppercase text-slate-900">
                                                    {orderData.qris?.merchantName || 'himatifa'} · {orderData.qris?.merchantCity || 'SURABAYA'}
                                                </p>
                                                <p className="text-[9px] font-mono text-slate-400">
                                                    NMID: {orderData.qris?.nmid || 'ID1026574233668'}
                                                </p>
                                            </div>

                                            <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-white border border-slate-200 p-2 flex items-center justify-center">
                                                {orderData.qris ? (
                                                    <QRCodeCanvas
                                                        ref={qrCanvasRef}
                                                        value={orderData.qris.payload}
                                                        size={512}
                                                        level="M"
                                                        marginSize={2}
                                                        title={`QRIS HIMATIFA pesanan ${orderId} sebesar Rp ${grandTotal.toLocaleString('id-ID')}`}
                                                        className="size-full"
                                                        data-testid="qris-dynamic"
                                                    />
                                                ) : (
                                                    <Image
                                                        src="/qris.png"
                                                        alt="QRIS statis HIMATIFA"
                                                        width={220}
                                                        height={220}
                                                        className="size-full object-contain"
                                                    />
                                                )}
                                            </div>

                                            <div className="mt-2.5 rounded-lg bg-slate-50 border border-slate-200 py-1.5 px-2">
                                                <p className="text-[9px] text-slate-400 font-semibold uppercase">
                                                    Total Tagihan Pas
                                                </p>
                                                <p className="font-mono text-sm font-black text-blue-600">
                                                    Rp {grandTotal.toLocaleString('id-ID')}
                                                </p>
                                            </div>
                                        </div>

                                        {!orderData.qris && (
                                            <p className="mt-3 rounded-xl border border-amber-800/60 bg-amber-950/40 px-3 py-2 text-[11px] text-amber-200">
                                                QRIS bernominal otomatis sedang tidak tersedia. Masukkan nominal{' '}
                                                <strong>Rp {grandTotal.toLocaleString('id-ID')}</strong> secara manual saat membayar.
                                            </p>
                                        )}

                                        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                                            {orderData.qris ? (
                                                <button
                                                    type="button"
                                                    onClick={handleDownloadQris}
                                                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 hover:text-white transition cursor-pointer"
                                                >
                                                    <Download className="size-3.5 text-blue-400" />
                                                    <span>Unduh Kode QR</span>
                                                </button>
                                            ) : (
                                                <a
                                                    href="/qris.png"
                                                    download={`QRIS_HIMATIFA_${orderId}.png`}
                                                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 hover:text-white transition"
                                                >
                                                    <Download className="size-3.5 text-blue-400" />
                                                    <span>Unduh Kode QR</span>
                                                </a>
                                            )}
                                            <button
                                                onClick={handleCheckPayment}
                                                disabled={isCheckingPayment}
                                                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition cursor-pointer"
                                            >
                                                {isCheckingPayment ? (
                                                    <span className="size-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                                                ) : (
                                                    <CheckCircle2 className="size-3.5" />
                                                )}
                                                <span>Refresh Status</span>
                                            </button>
                                        </div>

                                        <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
                                            Pastikan nama merchant <strong className="text-slate-200">HIMATIFA</strong> muncul di aplikasi
                                            sebelum membayar. Setelah berhasil, unggah tangkapan layar bukti bayar di bawah.
                                        </p>

                                        <div className="mt-4 w-full text-left">{proofUploadSection}</div>
                                    </div>
                                )}

                                {activePaymentMethod === 'transfer' && (
                                    <div>
                                        <p className="text-xs text-slate-300 leading-relaxed mb-4">
                                            Lakukan transfer nominal pas{' '}
                                            <strong className="text-white">
                                                Rp {grandTotal.toLocaleString('id-ID')}
                                            </strong>{' '}
                                            ke rekening resmi HIMATIFA Premium Services berikut:
                                        </p>

                                        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
                                            <div className="flex items-center justify-between mb-2">
                                                <span className="text-xs font-bold text-blue-400">{activeBank.name}</span>
                                                <span className="text-[10px] text-emerald-400 font-mono">
                                                    ● Resmi Ekraf
                                                </span>
                                            </div>

                                            <div className="flex items-center justify-between rounded-xl bg-slate-900 border border-slate-800 p-3 my-2">
                                                <span className="font-mono text-lg sm:text-xl font-extrabold text-white tracking-wider">
                                                    {activeBank.number}
                                                </span>
                                                <button
                                                    onClick={() => handleCopy(activeBank.number, 'account')}
                                                    className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-blue-500 transition cursor-pointer"
                                                    title="Salin Nomor"
                                                >
                                                    {copiedAccount ? (
                                                        <Check className="size-3.5" />
                                                    ) : (
                                                        <Copy className="size-3.5" />
                                                    )}
                                                    <span>{copiedAccount ? 'Tersalin' : 'Salin'}</span>
                                                </button>
                                            </div>

                                            <p className="text-xs text-slate-400">
                                                Atas Nama: <strong className="text-white">{activeBank.holder}</strong>
                                            </p>
                                        </div>

                                        <div className="mt-4">{proofUploadSection}</div>
                                    </div>
                                )}

                                {activePaymentMethod === 'cod' && (
                                    <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4 text-xs text-slate-300 leading-relaxed">
                                        <p className="font-bold text-white mb-2">Langkah Pembayaran di Sekre:</p>
                                        <ol className="list-decimal pl-4 space-y-1 text-slate-300">
                                            <li>Kunjungi Gedung F Lt. 3 Sekretariat HIMATIFA UMSURA.</li>
                                            <li>
                                                Tunjukkan kode pesanan <strong>{orderId}</strong>.
                                            </li>
                                            <li>
                                                Bayar nominal pas{' '}
                                                <strong>Rp {grandTotal.toLocaleString('id-ID')}</strong>.
                                            </li>
                                        </ol>
                                    </div>
                                )}

                                <div className="pt-4 border-t border-slate-800">
                                    <a
                                        href={`https://wa.me/${ekrafWa}?text=${encodeURIComponent(
                                            `Halo Admin Ekraf HIMATIFA, saya sudah melakukan pembayaran untuk pesanan ${orderId} atas nama ${
                                                orderData?.customerName || 'Mahasiswa'
                                            } sebesar Rp ${grandTotal.toLocaleString('id-ID')} via ${
                                                activePaymentMethod === 'qris'
                                                    ? 'QRIS'
                                                    : activePaymentMethod === 'transfer'
                                                        ? activeBank.name
                                                        : 'tunai di sekre'
                                            }. Mohon segera diproses ya kak!`
                                        )}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-xs sm:text-sm font-bold text-white transition hover:bg-emerald-500 active:scale-[0.98]"
                                    >
                                        <MessageCircle className="size-4" />
                                        <span>Konfirmasi via WhatsApp Resmi</span>
                                        <ExternalLink className="size-3.5" />
                                    </a>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </main>
    )
}
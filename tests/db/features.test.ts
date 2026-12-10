import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { anon, asIdentity, createDatabase, service, staff, USERS } from './harness'

/**
 * Migration 0500: pendaftaran agenda, analytics, kategori konten, media, profil situs,
 * dan QRIS. Dijalankan pada Postgres (PGlite) dengan migration yang sama persis
 * seperti production, sebagai role API sungguhan (anon / authenticated / service_role).
 */

const PERMISSION = /permission denied/i
const admin = staff(USERS.admin)
const sekum = staff(USERS.sekum)

const VISITOR_A = '11111111-1111-4111-8111-111111111111'
const VISITOR_B = '22222222-2222-4222-8222-222222222222'
const SESSION_A1 = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'
const SESSION_A2 = 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2'
const SESSION_B1 = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1'

let db: PGlite
const agenda: Record<string, string> = {}

async function sql<T = Record<string, unknown>>(query: string, params: unknown[] = []) {
    return (await db.query<T>(query, params)).rows
}

async function register(agendaId: string, nim: string, name = 'Peserta Uji', wa = '081234567890') {
    return asIdentity<{ r: { registered: number; quota: number | null } }>(
        db,
        service,
        `select public.register_agenda_participant($1, $2, $3, $4) as r`,
        [agendaId, name, nim, wa]
    )
}

async function track(path: string, visitor: string, session: string, referrer: string | null = null, device = 'Mobile') {
    return asIdentity<{ id: string }>(
        db,
        service,
        `select public.track_page_view($1, $2, $3, $4, $5, $6, $7) as id`,
        [path, 'Judul', 'Kategori', visitor, session, referrer, device]
    )
}

beforeAll(async () => {
    db = await createDatabase()
    const rows = await sql<{ id: string; title: string }>(`
        insert into public.agenda (title, status, date, registration_quota, registration_open) values
            ('Workshop Terbuka', 'Akan Datang', current_date + 7, null, true),
            ('Seminar Kuota 2', 'Akan Datang', current_date + 7, 2, true),
            ('Rapat Draft', 'Draft', current_date + 7, null, true),
            ('Makrab Selesai', 'Selesai', current_date - 30, null, true),
            ('Lomba Lewat', 'Akan Datang', current_date - 3, null, true),
            ('Kajian Ditutup', 'Akan Datang', current_date + 7, null, false)
        returning id, title`)
    for (const row of rows) agenda[row.title] = row.id
    await sql(`insert into public.berita (title, slug, status, category) values
        ('Rilis', 'rilis-publik', 'Published', 'Rilis Pers'),
        ('Draf', 'draf-internal', 'Draft', 'Rilis Pers')`)
})

describe('pendaftaran peserta agenda', () => {
    it('hanya server (service_role) yang dapat mendaftarkan peserta', async () => {
        for (const who of [anon, admin]) {
            const res = await asIdentity(db, who, `select public.register_agenda_participant($1, 'X Y', '2201001', '081234567890')`, [agenda['Workshop Terbuka']])
            expect(res.error).toMatch(PERMISSION)
        }
        const direct = await asIdentity(db, anon, `insert into public.event_registrations (agenda_id, full_name, nim, whatsapp) values ($1, 'X', '2201001', '0812345678')`, [agenda['Workshop Terbuka']])
        expect(direct.error).toMatch(PERMISSION)
    })

    it('menyimpan pendaftaran yang valid & menormalisasi NIM/WA', async () => {
        const res = await register(agenda['Workshop Terbuka'], ' 2201 abc ', 'Rina Putri', '0812-3456-7890')
        expect(res.error).toBeNull()
        expect(res.rows[0].r.registered).toBe(1)
        const stored = await sql<{ nim: string; whatsapp: string }>(`select nim, whatsapp from public.event_registrations where full_name = 'Rina Putri'`)
        expect(stored[0]).toEqual({ nim: '2201ABC', whatsapp: '081234567890' })
    })

    it('menolak NIM yang sama di agenda yang sama', async () => {
        const res = await register(agenda['Workshop Terbuka'], '2201ABC')
        expect(res.error).toMatch(/HMT:ALREADY_REGISTERED/)
    })

    it('menegakkan kuota secara atomik', async () => {
        expect((await register(agenda['Seminar Kuota 2'], '2301001')).error).toBeNull()
        expect((await register(agenda['Seminar Kuota 2'], '2301002')).error).toBeNull()
        expect((await register(agenda['Seminar Kuota 2'], '2301003')).error).toMatch(/HMT:REGISTRATION_FULL/)
    })

    it.each([
        ['Rapat Draft', /HMT:AGENDA_NOT_FOUND/],
        ['Makrab Selesai', /HMT:REGISTRATION_CLOSED/],
        ['Lomba Lewat', /HMT:REGISTRATION_CLOSED/],
        ['Kajian Ditutup', /HMT:REGISTRATION_CLOSED/],
    ])('menolak pendaftaran untuk agenda "%s"', async (title, pattern) => {
        expect((await register(agenda[title], '2401001')).error).toMatch(pattern)
    })

    it('menolak input tidak valid', async () => {
        expect((await register(agenda['Workshop Terbuka'], '12'))).toMatchObject({ error: expect.stringMatching(/HMT:INVALID_NIM/) })
        expect((await register(agenda['Workshop Terbuka'], '2201999', 'A'))).toMatchObject({ error: expect.stringMatching(/HMT:INVALID_NAME/) })
        expect((await register(agenda['Workshop Terbuka'], '2201999', 'Nama Oke', 'abc'))).toMatchObject({ error: expect.stringMatching(/HMT:INVALID_CONTACT/) })
    })

    it('sakelar global site_features menutup semua pendaftaran', async () => {
        await sql(`insert into public.site_settings (key, value) values ('site_features', '{"allowEventRegistration": false}')`)
        expect((await register(agenda['Workshop Terbuka'], '2501001')).error).toMatch(/HMT:REGISTRATION_CLOSED/)
        await sql(`update public.site_settings set value = '{"allowEventRegistration": true}' where key = 'site_features'`)
        expect((await register(agenda['Workshop Terbuka'], '2501001')).error).toBeNull()
    })

    it('data peserta hanya dapat dibaca & dihapus admin', async () => {
        expect((await asIdentity(db, anon, `select * from public.event_registrations`)).error).toMatch(PERMISSION)
        const bySekum = await asIdentity(db, sekum, `select * from public.event_registrations`)
        expect(bySekum.rows).toHaveLength(0)
        const byAdmin = await asIdentity<{ nim: string }>(db, admin, `select nim from public.event_registrations`)
        expect(byAdmin.rows.length).toBeGreaterThanOrEqual(4)
        const insertByAdmin = await asIdentity(db, admin, `insert into public.event_registrations (agenda_id, full_name, nim, whatsapp) values ($1, 'X Y', '2201777', '081234567890')`, [agenda['Workshop Terbuka']])
        expect(insertByAdmin.error).toMatch(PERMISSION)
        const del = await asIdentity(db, admin, `delete from public.event_registrations where nim = '2501001' returning id`)
        expect(del.rows).toHaveLength(1)
    })

    it('ringkasan publik hanya angka agregat & tanpa agenda Draft', async () => {
        const res = await asIdentity<Record<string, unknown>>(db, anon, `select * from public.get_agenda_registration_summary()`)
        expect(res.error).toBeNull()
        expect(Object.keys(res.rows[0]).sort()).toEqual(['agenda_id', 'quota', 'registered', 'registration_open'])
        const ids = res.rows.map((r) => r.agenda_id)
        expect(ids).not.toContain(agenda['Rapat Draft'])
        const seminar = res.rows.find((r) => r.agenda_id === agenda['Seminar Kuota 2'])
        expect(Number(seminar?.registered)).toBe(2)
        expect(seminar?.quota).toBe(2)
    })

    it('pendaftaran tercatat di audit log', async () => {
        const res = await sql<{ n: string }>(`select count(*) as n from public.audit_log where table_name = 'event_registrations' and action = 'INSERT'`)
        expect(Number(res[0].n)).toBeGreaterThanOrEqual(4)
    })
})

describe('analytics: pencatatan kunjungan', () => {
    it('hanya server yang dapat mencatat; anon tidak dapat membaca page_views', async () => {
        const byAnon = await asIdentity(db, anon, `select public.track_page_view('/', null, null, $1, $2, null, 'Mobile')`, [VISITOR_A, SESSION_A1])
        expect(byAnon.error).toMatch(PERMISSION)
        expect((await asIdentity(db, anon, `select * from public.page_views`)).error).toMatch(PERMISSION)
    })

    it('menolak path/ID/perangkat yang tidak valid', async () => {
        expect((await track('javascript:alert(1)', VISITOR_A, SESSION_A1)).error).toMatch(/HMT:INVALID_TRACKING/)
        expect((await track('/ok', 'bukan-uuid', SESSION_A1)).error).toMatch(/HMT:INVALID_TRACKING/)
        expect((await track('/ok', VISITOR_A, SESSION_A1, null, 'Kulkas')).error).toMatch(/HMT:INVALID_TRACKING/)
        expect((await track('/presensi/:kode', VISITOR_A, SESSION_A1)).error).toBeNull()
    })

    it('views berita bertambah sekali per pengunjung per 12 jam, hanya untuk berita Published', async () => {
        await track('/news/rilis-publik', VISITOR_A, SESSION_A1, 'Google Search')
        await track('/news/rilis-publik', VISITOR_A, SESSION_A1, 'Navigasi Internal Portal')
        await track('/news/rilis-publik', VISITOR_B, SESSION_B1, null, 'Desktop / PC')
        await track('/news/draf-internal', VISITOR_B, SESSION_B1, null, 'Desktop / PC')
        const views = await sql<{ slug: string; views: number }>(`select slug, views from public.berita order by slug`)
        expect(views).toEqual([
            { slug: 'draf-internal', views: 0 },
            { slug: 'rilis-publik', views: 2 },
        ])
    })

    it('kenaikan views tidak membanjiri audit log', async () => {
        const res = await sql<{ n: string }>(`select count(*) as n from public.audit_log where table_name = 'berita' and action = 'UPDATE'`)
        expect(Number(res[0].n)).toBe(0)
    })

    it('durasi hanya bisa diisi sekali oleh pemilik visitor_id & dibatasi 30 menit', async () => {
        const view = (await track('/events', VISITOR_A, SESSION_A2, 'Instagram')).rows[0].id
        const wrongVisitor = await asIdentity<{ ok: boolean }>(db, service, `select public.record_page_view_duration($1, $2, 60) as ok`, [view, VISITOR_B])
        expect(wrongVisitor.rows[0].ok).toBe(false)
        const first = await asIdentity<{ ok: boolean }>(db, service, `select public.record_page_view_duration($1, $2, 99999) as ok`, [view, VISITOR_A])
        expect(first.rows[0].ok).toBe(true)
        const second = await asIdentity<{ ok: boolean }>(db, service, `select public.record_page_view_duration($1, $2, 5) as ok`, [view, VISITOR_A])
        expect(second.rows[0].ok).toBe(false)
        const stored = await sql<{ duration_seconds: number }>(`select duration_seconds from public.page_views where id = $1`, [view])
        expect(stored[0].duration_seconds).toBe(1800)
    })
})

describe('analytics: agregasi get_site_analytics', () => {
    it('ditolak untuk anon & staf non-admin', async () => {
        expect((await asIdentity(db, anon, `select public.get_site_analytics(30)`)).error).toMatch(PERMISSION)
        expect((await asIdentity(db, sekum, `select public.get_site_analytics(30)`)).error).toMatch(/HMT:FORBIDDEN/)
    })

    it('menghitung KPI, sumber, perangkat & halaman dengan benar', async () => {
        // Kunjungan periode sebelumnya (40 hari lalu) untuk pembanding.
        await sql(`insert into public.page_views (path, visitor_id, session_id, device, created_at)
                   values ('/events', $1, $2, 'Mobile', now() - interval '40 days')`, [VISITOR_B, SESSION_B1])
        interface Totals { pageviews: number; visitors: number; sessions: number; single_page_sessions: number; avg_duration: number | string }
        interface Report {
            current: Totals
            previous: Totals
            daily: { pageviews: number }[]
            referrers: { name: string; visits: number }[]
            devices: Record<string, number>
            pages: { path: string; current: number; previous: number }[]
        }
        const res = await asIdentity<{ r: Report }>(db, admin, `select public.get_site_analytics(30) as r`)
        expect(res.error).toBeNull()
        const r = res.rows[0].r
        // Periode berjalan: /presensi/:kode, 3x /news/rilis-publik, /news/draf-internal, /events = 6 tayangan.
        expect(r.current.pageviews).toBe(6)
        expect(r.current.visitors).toBe(2)
        expect(r.current.sessions).toBe(3)
        expect(r.current.single_page_sessions).toBe(1)
        expect(Number(r.current.avg_duration)).toBe(1800)
        expect(r.previous.pageviews).toBe(1)
        expect(r.daily).toHaveLength(30)
        expect(r.daily.reduce((sum, d) => sum + d.pageviews, 0)).toBe(6)
        const sources = Object.fromEntries(r.referrers.map((x) => [x.name, x.visits]))
        expect(sources).toEqual({ 'Akses Langsung (Direct URL)': 3, 'Google Search': 1, Instagram: 1 })
        expect(r.devices).toEqual({ Mobile: 4, 'Desktop / PC': 2 })
        expect(r.pages[0]).toMatchObject({ path: '/news/rilis-publik', current: 3, previous: 0 })
        expect(r.pages.find((p) => p.path === '/events')).toMatchObject({ current: 1, previous: 1 })
    })

    it('purge_page_views hanya untuk service_role & menolak retensi < 30 hari', async () => {
        expect((await asIdentity(db, admin, `select public.purge_page_views()`)).error).toMatch(PERMISSION)
        expect((await asIdentity(db, service, `select public.purge_page_views(interval '1 day')`)).error).toMatch(/minimal 30 hari/)
        const purged = await asIdentity<{ n: number }>(db, service, `select public.purge_page_views(interval '35 days') as n`)
        expect(Number(purged.rows[0].n)).toBe(1)
    })
})

describe('kategori konten', () => {
    it('seed kategori bawaan tersedia & dapat dibaca publik', async () => {
        const res = await asIdentity<{ type: string; n: string }>(db, anon, `select type, count(*) as n from public.content_categories group by type order by type`)
        expect(res.error).toBeNull()
        expect(res.rows.map((r) => [r.type, Number(r.n)])).toEqual([['Agenda', 5], ['Berita', 5]])
    })

    it('hanya admin yang dapat menambah/mengubah/menghapus', async () => {
        const ins = `insert into public.content_categories (name, slug, type) values ('Teknologi', 'teknologi', 'Berita')`
        expect((await asIdentity(db, anon, ins)).error).toMatch(PERMISSION)
        expect((await asIdentity(db, sekum, ins)).error).toMatch(/row-level security/i)
        expect((await asIdentity(db, admin, ins)).error).toBeNull()
        const dup = await asIdentity(db, admin, `insert into public.content_categories (name, slug, type) values ('teknologi baru', 'teknologi', 'Berita')`)
        expect(dup.error).toMatch(/content_categories_type_slug_key/)
    })

    it('validasi slug, tipe & warna ditegakkan database', async () => {
        const bad = await asIdentity(db, admin, `insert into public.content_categories (name, slug, type, color) values ('Ok Nama', 'Bad Slug!', 'Berita', 'blue')`)
        expect(bad.error).toMatch(/content_categories_slug_check/)
        const badType = await asIdentity(db, admin, `insert into public.content_categories (name, slug, type) values ('Ok Nama', 'ok-nama', 'Umum')`)
        expect(badType.error).toMatch(/content_categories_type_check/)
    })

    it('mengganti nama kategori ikut memperbarui berita & agenda yang memakainya', async () => {
        await sql(`update public.agenda set type = 'Program Kerja' where id = $1`, [agenda['Workshop Terbuka']])
        const r1 = await asIdentity(db, admin, `update public.content_categories set name = 'Siaran Pers', slug = 'siaran-pers' where type = 'Berita' and name = 'Rilis Pers'`)
        const r2 = await asIdentity(db, admin, `update public.content_categories set name = 'Proker', slug = 'proker' where type = 'Agenda' and name = 'Program Kerja'`)
        expect(r1.error).toBeNull()
        expect(r2.error).toBeNull()
        const berita = await sql<{ category: string }>(`select distinct category from public.berita`)
        expect(berita.map((b) => b.category)).toEqual(['Siaran Pers'])
        const ag = await sql<{ type: string }>(`select type from public.agenda where id = $1`, [agenda['Workshop Terbuka']])
        expect(ag[0].type).toBe('Proker')
    })
})

describe('profil situs & sakelar fitur', () => {
    it('anon membaca site_profile/site_features tetapi tidak security_config', async () => {
        await sql(`insert into public.site_settings (key, value) values
            ('site_profile', '{"email": "himatifa@um-surabaya.ac.id", "social": {"instagram": "https://instagram.com/himatifa_umsurabaya"}}'),
            ('security_config', '{"requireMfaForStaff": false}')
            on conflict (key) do update set value = excluded.value`)
        const res = await asIdentity<{ key: string }>(db, anon, `select key from public.site_settings order by key`)
        expect(res.rows.map((r) => r.key)).toEqual(['site_features', 'site_profile'])
    })

    it('menolak tautan sosial non-https (cegah javascript: di footer)', async () => {
        for (const link of ['javascript:alert(1)', 'http://contoh.id', 'https://ok.id" onmouseover="x']) {
            const res = await asIdentity(
                db,
                admin,
                `update public.site_settings set value = jsonb_build_object('social', jsonb_build_object('instagram', $1::text)) where key = 'site_profile'`,
                [link]
            )
            expect(res.error).toMatch(/HMT:INVALID_SETTINGS/)
        }
        const ok = await asIdentity(db, admin, `update public.site_settings set value = '{"social": {"instagram": "https://instagram.com/x", "linkedin": ""}}' where key = 'site_profile'`)
        expect(ok.error).toBeNull()
    })

    it('anon & staf non-admin tidak dapat mengubah profil situs', async () => {
        expect((await asIdentity(db, anon, `update public.site_settings set value = '{}' where key = 'site_profile'`)).error).toMatch(PERMISSION)
        const bySekum = await asIdentity(db, sekum, `update public.site_settings set value = '{}' where key = 'site_profile' returning key`)
        expect(bySekum.rows).toHaveLength(0)
    })
})

describe('bucket media', () => {
    it('bucket media publik dengan batas 5 MB & tanpa SVG', async () => {
        const res = await sql<{ public: boolean; file_size_limit: string; allowed_mime_types: string[] }>(
            `select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'media'`
        )
        expect(res[0].public).toBe(true)
        expect(Number(res[0].file_size_limit)).toBe(5 * 1024 * 1024)
        expect(res[0].allowed_mime_types).not.toContain('image/svg+xml')
    })

    it('hanya admin yang dapat mengunggah, melihat daftar & menghapus', async () => {
        const insert = `insert into storage.objects (bucket_id, name) values ('media', 'poster-${Math.random()}.jpg') returning id`
        expect((await asIdentity(db, anon, insert)).error).toMatch(/row-level security/i)
        expect((await asIdentity(db, sekum, insert)).error).toMatch(/row-level security/i)
        expect((await asIdentity(db, admin, insert)).error).toBeNull()
        const listedBySekum = await asIdentity(db, sekum, `select * from storage.objects where bucket_id = 'media'`)
        expect(listedBySekum.rows).toHaveLength(0)
        const deleted = await asIdentity(db, admin, `delete from storage.objects where bucket_id = 'media' returning id`)
        expect(deleted.rows).toHaveLength(1)
    })
})

describe('QRIS: metode pembayaran tersimpan eksplisit', () => {
    it("pesanan 'qris' tercatat sebagai QRIS dengan biaya layanan Rp1.000", async () => {
        await sql(`insert into public.ekraf_products (id, name, category, stock, price) values
            ('30000000-0000-4000-8000-000000000001', 'Canva Pro', 'Desain & Editing', 5, 15000)`)
        const res = await asIdentity<{ r: { order_code: string; total: number } }>(
            db,
            service,
            `select public.create_ekraf_order('Budi', '081234567890', 'budi@contoh.id', 'qris', $1::jsonb) as r`,
            [JSON.stringify([{ product_id: '30000000-0000-4000-8000-000000000001', qty: 1 }])]
        )
        expect(res.error).toBeNull()
        expect(Number(res.rows[0].r.total)).toBe(16000)
        const row = await sql<{ payment_method: string; admin_fee: string; total_price: string }>(
            `select payment_method, admin_fee, total_price from public.ekraf_orders where order_code = $1`,
            [res.rows[0].r.order_code]
        )
        expect(row[0].payment_method).toBe('QRIS')
        expect(Number(row[0].admin_fee)).toBe(1000)
        expect(Number(row[0].total_price)).toBe(16000)
    })
})

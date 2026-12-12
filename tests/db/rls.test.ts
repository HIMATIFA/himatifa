import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { anon, applyMigrations, asIdentity, createDatabase, service, staff, USERS } from './harness'

const PERMISSION = /permission denied/i

let db: PGlite

async function sql<T = Record<string, unknown>>(query: string, params: unknown[] = []) {
    const res = await db.query<T>(query, params)
    return res.rows
}

beforeAll(async () => {
    db = await createDatabase()

    await sql(`insert into public.berita (title, slug, status) values
        ('Rilis publik', 'rilis-publik', 'Published'),
        ('Draf internal', 'draf-internal', 'Draft')`)
    await sql(`insert into public.agenda (title, status) values ('Makrab', 'Akan Datang'), ('Rahasia', 'Draft')`)
    await sql(`insert into public.bph_members (name, nim, status) values
        ('Ketua', '2201001', 'Aktif'), ('Mantan', '1901001', 'Demisioner')`)
    await sql(`insert into public.site_settings (key, value) values
        ('maintenance_config', '{"globalMaintenance": false}'),
        ('internal_secret', '{"token": "x"}')`)
    await sql(`insert into public.kas_transactions (description, type, amount) values ('Iuran', 'income', 50000)`)
    await sql(`insert into public.surat_archives (title, status) values ('SK Pengurus', 'Menunggu')`)
    await sql(`insert into public.ekraf_products (id, name, category, stock, price, cost_price, sales_count) values
        ('10000000-0000-4000-8000-000000000001', 'Canva Pro 1 Bulan', 'Desain & Editing', 5, 15000, 4000, 9),
        ('10000000-0000-4000-8000-000000000002', 'Lanyard', 'Merchandise', 1, 25000, 10000, 0)`)
    await sql(`insert into public.aspirasi (message, sender_name, sender_nim, is_anonymous) values
        ('AC lab rusak sejak minggu lalu', 'Rina', '2201234', false)`)
})

describe('anon (pengunjung publik / pemegang anon key)', () => {
    it.each([
        'aspirasi', 'ekraf_orders', 'kas_transactions', 'profiles', 'contact_messages',
        'audit_log', 'presensi_entries', 'presensi_sessions', 'lpj_submissions',
        'notulensi_rapat', 'surat_archives', 'events', 'page_views',
    ])('tidak dapat membaca tabel %s', async (table) => {
        const res = await asIdentity(db, anon, `select * from public.${table}`)
        expect(res.error).toMatch(PERMISSION)
    })

    it('tidak dapat INSERT langsung ke aspirasi / ekraf_orders (wajib lewat server)', async () => {
        const a = await asIdentity(db, anon, `insert into public.aspirasi (ticket_number, message) values ('X', 'spam spam spam spam')`)
        const o = await asIdentity(db, anon, `insert into public.ekraf_orders (order_code, customer_name, unit_price) values ('ORD-X', 'x', 1)`)
        expect(a.error).toMatch(PERMISSION)
        expect(o.error).toMatch(PERMISSION)
    })

    it('hanya melihat berita Published', async () => {
        const res = await asIdentity<{ slug: string }>(db, anon, `select slug from public.berita order by slug`)
        expect(res.error).toBeNull()
        expect(res.rows.map((r) => r.slug)).toEqual(['rilis-publik'])
    })

    it('hanya melihat agenda non-Draft', async () => {
        const res = await asIdentity<{ title: string }>(db, anon, `select title from public.agenda`)
        expect(res.rows.map((r) => r.title)).toEqual(['Makrab'])
    })

    it('tidak dapat membaca NIM pengurus & tidak melihat demisioner', async () => {
        const nim = await asIdentity(db, anon, `select nim from public.bph_members`)
        expect(nim.error).toMatch(PERMISSION)
        const res = await asIdentity<{ name: string }>(db, anon, `select id, name, role, image from public.bph_members`)
        expect(res.error).toBeNull()
        expect(res.rows.map((r) => r.name)).toEqual(['Ketua'])
    })

    it('katalog tanpa HPP (cost_price) & angka penjualan', async () => {
        expect((await asIdentity(db, anon, `select cost_price from public.ekraf_products`)).error).toMatch(PERMISSION)
        expect((await asIdentity(db, anon, `select sales_count from public.ekraf_products`)).error).toMatch(PERMISSION)
        const res = await asIdentity<{ name: string; is_popular: boolean }>(
            db, anon, `select id, name, price, stock, is_popular from public.ekraf_products order by name`
        )
        expect(res.error).toBeNull()
        expect(res.rows.find((r) => r.name.startsWith('Canva'))?.is_popular).toBe(true)
    })

    it('hanya membaca site_settings maintenance_config', async () => {
        const res = await asIdentity<{ key: string }>(db, anon, `select key, value from public.site_settings`)
        expect(res.rows.map((r) => r.key)).toEqual(['maintenance_config'])
        const write = await asIdentity(db, anon, `update public.site_settings set value = '{}' where key = 'maintenance_config'`)
        expect(write.error).toMatch(PERMISSION)
    })

    it('feed aspirasi publik tidak memuat identitas pengirim', async () => {
        const stats = await asIdentity<{ total: string }>(db, anon, `select * from public.get_aspirasi_public_stats()`)
        expect(stats.error).toBeNull()
        expect(Number(stats.rows[0].total)).toBeGreaterThanOrEqual(1)
        const feed = await asIdentity<Record<string, unknown>>(db, anon, `select * from public.get_aspirasi_public_feed(6)`)
        expect(feed.error).toBeNull()
        const columns = feed.rows.length ? Object.keys(feed.rows[0]) : []
        expect(columns).not.toContain('sender_name')
        expect(columns).not.toContain('sender_nim')
        expect(columns).not.toContain('ticket_number')
    })

    it.each([
        `select public.create_ekraf_order('a','08123456789','a@b.co','qris','[]'::jsonb)`,
        `select * from public.track_aspirasi('ASP-1')`,
        `select public.presensi_checkin('PRES-X','a','123456','x','Hadir',null)`,
        `select * from public.get_presensi_session('PRES-X')`,
        `select * from public.consume_rate_limit('login','k',60,1)`,
        `select public.reset_rate_limit('login','k')`,
        `select public.purge_audit_log()`,
        `select public.staff_security_policy()`,
    ])('tidak dapat memanggil fungsi khusus server: %s', async (query) => {
        const res = await asIdentity(db, anon, query)
        expect(res.error).toMatch(PERMISSION)
    })
})

describe('otorisasi staf berbasis profiles.role', () => {
    it('user login tanpa profil tidak mendapat akses apa pun', async () => {
        const id = staff(USERS.noProfile)
        for (const table of ['kas_transactions', 'berita', 'surat_archives', 'ekraf_orders', 'aspirasi']) {
            const res = await asIdentity(db, id, `select * from public.${table}`)
            expect(res.error).toBeNull()
            expect(res.rows).toHaveLength(0)
        }
    })

    it('role di user_metadata diabaikan (tidak bisa eskalasi lewat updateUser)', async () => {
        const res = await asIdentity(
            db,
            { role: 'authenticated', sub: USERS.noProfile, userMetadata: { role: 'admin' } },
            `select * from public.kas_transactions`
        )
        expect(res.rows).toHaveLength(0)
    })

    it('user tidak dapat mengubah role-nya sendiri', async () => {
        const res = await asIdentity(db, staff(USERS.bendum), `update public.profiles set role = 'admin' where id = $1`, [USERS.bendum])
        expect(res.error).toMatch(PERMISSION)
        const ins = await asIdentity(db, staff(USERS.noProfile), `insert into public.profiles (id, role) values ($1, 'admin')`, [USERS.noProfile])
        expect(ins.error).toMatch(PERMISSION)
    })

    it('user hanya membaca profilnya sendiri; admin membaca semua', async () => {
        const own = await asIdentity<{ id: string }>(db, staff(USERS.sekum), `select id from public.profiles`)
        expect(own.rows.map((r) => r.id)).toEqual([USERS.sekum])
        const all = await asIdentity(db, staff(USERS.admin), `select id from public.profiles`)
        expect(all.rows.length).toBeGreaterThanOrEqual(6)
    })

    it('bendum: kelola kas, tidak bisa akses konten admin / arsip sekum', async () => {
        const id = staff(USERS.bendum)
        expect((await asIdentity(db, id, `select * from public.kas_transactions`)).rows).toHaveLength(1)
        const ins = await asIdentity(db, id,
            `insert into public.kas_transactions (description, type, amount, created_by) values ('Danus', 'income', 1000, $1)`, [USERS.bendum])
        expect(ins.error).toBeNull()
        const spoof = await asIdentity(db, id,
            `insert into public.kas_transactions (description, type, amount, created_by) values ('Palsu', 'income', 1, $1)`, [USERS.admin])
        expect(spoof.error).toMatch(/row-level security/i)
        expect((await asIdentity(db, id, `select * from public.surat_archives`)).rows).toHaveLength(0)
        const berita = await asIdentity(db, id, `update public.berita set title = 'diretas' where slug = 'rilis-publik' returning id`)
        expect(berita.rows).toHaveLength(0)
        const settings = await asIdentity(db, id,
            `insert into public.site_settings (key, value) values ('maintenance_config', '{"globalMaintenance": true}')
             on conflict (key) do update set value = excluded.value`)
        expect(settings.error).toMatch(/row-level security/i)
    })

    it('bendum boleh membaca & memverifikasi LPJ, tetapi tidak membuat/menghapus', async () => {
        await sql(`insert into public.lpj_submissions (title, status) values ('LPJ Makrab', 'Menunggu Verifikasi')`)
        const id = staff(USERS.bendum)
        expect((await asIdentity(db, id, `select * from public.lpj_submissions`)).rows.length).toBeGreaterThan(0)
        const upd = await asIdentity(db, id, `update public.lpj_submissions set status = 'Disetujui' returning id`)
        expect(upd.rows.length).toBeGreaterThan(0)
        const ins = await asIdentity(db, id, `insert into public.lpj_submissions (title) values ('x')`)
        expect(ins.error).toMatch(/row-level security/i)
        const del = await asIdentity(db, id, `delete from public.lpj_submissions returning id`)
        expect(del.rows).toHaveLength(0)
    })

    it('sekum tidak dapat membaca kas', async () => {
        expect((await asIdentity(db, staff(USERS.sekum), `select * from public.kas_transactions`)).rows).toHaveLength(0)
    })

    it('adminekraf hanya boleh mengubah status pesanan, tidak harga, tidak menghapus', async () => {
        await sql(`insert into public.ekraf_orders (order_code, customer_name, product_id, qty, status)
                   values ('ORD-STAFF1', 'Walk-in', '10000000-0000-4000-8000-000000000001', 1, 'Diproses')`)
        const id = staff(USERS.adminekraf)
        const price = await asIdentity(db, id, `update public.ekraf_orders set total_price = 1 where order_code = 'ORD-STAFF1'`)
        expect(price.error).toMatch(PERMISSION)
        const del = await asIdentity(db, id, `delete from public.ekraf_orders where order_code = 'ORD-STAFF1'`)
        expect(del.error).toMatch(PERMISSION)
        const status = await asIdentity(db, id, `update public.ekraf_orders set status = 'Batal' where order_code = 'ORD-STAFF1' returning status`)
        expect(status.error).toBeNull()
        expect(status.rows).toHaveLength(1)
    })

    it("alias role 'ekraf' diperlakukan sama dengan 'adminekraf'", async () => {
        const res = await asIdentity(db, staff(USERS.ekrafAlias), `select * from public.ekraf_products`)
        expect(res.rows.length).toBe(2)
    })

    it('admin memiliki akses penuh ke modul', async () => {
        const id = staff(USERS.admin)
        for (const table of ['kas_transactions', 'surat_archives', 'aspirasi', 'ekraf_products', 'berita']) {
            const res = await asIdentity(db, id, `select * from public.${table}`)
            expect(res.error).toBeNull()
            expect(res.rows.length).toBeGreaterThan(0)
        }
    })
})

describe('MFA / AAL2', () => {
    it('user yang sudah mendaftar MFA ditolak pada sesi AAL1, diterima pada AAL2', async () => {
        const aal1 = await asIdentity(db, staff(USERS.mfaUser, 'aal1'), `select * from public.kas_transactions`)
        expect(aal1.rows).toHaveLength(0)
        const aal2 = await asIdentity(db, staff(USERS.mfaUser, 'aal2'), `select * from public.kas_transactions`)
        expect(aal2.rows.length).toBeGreaterThan(0)
    })

    it('kewajiban MFA hanya bisa diaktifkan dari sesi AAL2', async () => {
        const upsert = `insert into public.site_settings (key, value) values ('security_config', '{"requireMfaForStaff": true}')
                        on conflict (key) do update set value = excluded.value`
        const fromAal1 = await asIdentity(db, staff(USERS.admin, 'aal1'), upsert)
        expect(fromAal1.error).toMatch(/MFA_REQUIRED_TO_ENABLE/)
        const fromAal2 = await asIdentity(db, staff(USERS.mfaUser, 'aal2'), upsert)
        expect(fromAal2.error).toBeNull()

        // Setelah diwajibkan: admin tanpa MFA (AAL1) kehilangan akses data
        const blocked = await asIdentity(db, staff(USERS.admin, 'aal1'), `select * from public.kas_transactions`)
        expect(blocked.rows).toHaveLength(0)
        const policy = await asIdentity<{ p: { requireMfaForStaff: boolean } }>(
            db, staff(USERS.admin, 'aal1'), `select public.staff_security_policy() as p`
        )
        expect(policy.rows[0].p.requireMfaForStaff).toBe(true)

        await sql(`update public.site_settings set value = '{"requireMfaForStaff": false}' where key = 'security_config'`)
        const restored = await asIdentity(db, staff(USERS.admin, 'aal1'), `select * from public.kas_transactions`)
        expect(restored.rows.length).toBeGreaterThan(0)
    })
})

describe('checkout Ekraf (service role)', () => {
    it('harga dihitung dari database, bukan dari klien', async () => {
        const res = await asIdentity<{ r: Record<string, unknown> }>(db, service,
            `select public.create_ekraf_order($1, $2, $3, $4, $5::jsonb) as r`,
            ['Budi Santoso', '0812-3456-7890', 'Budi@Example.com', 'qris',
                JSON.stringify([
                    { product_id: '10000000-0000-4000-8000-000000000001', qty: 2, price: 1 },
                    { product_id: '10000000-0000-4000-8000-000000000001', qty: 1 },
                ])])
        expect(res.error).toBeNull()
        const order = res.rows[0].r as { order_code: string; tracking_token: string; total: number; admin_fee: number }
        expect(order.order_code).toMatch(/^ORD-[0-9A-HJKMNP-TV-Z]{6}$/)
        expect(Number(order.admin_fee)).toBe(1000)
        expect(Number(order.total)).toBe(15000 * 3 + 1000)

        const rows = await sql<{ qty: number; unit_price: string; total_price: string; tracking_token: string; customer_contact: string; customer_email: string }>(
            `select qty, unit_price, total_price, tracking_token, customer_contact, customer_email
             from public.ekraf_orders where order_code like $1`, [`${order.order_code}%`])
        expect(rows).toHaveLength(1) // dua baris produk sama digabung
        expect(rows[0].qty).toBe(3)
        expect(Number(rows[0].unit_price)).toBe(15000)
        expect(Number(rows[0].total_price)).toBe(46000)
        expect(rows[0].tracking_token).toBe(order.tracking_token)
        expect(rows[0].customer_contact).toBe('081234567890')
        expect(rows[0].customer_email).toBe('budi@example.com')
    })

    it.each([
        ['nama terlalu pendek', ['B', '081234567890', 'a@b.co', 'qris', '[{"product_id":"10000000-0000-4000-8000-000000000001","qty":1}]'], /INVALID_NAME/],
        ['nomor WA tidak valid', ['Budi', '12ab', 'a@b.co', 'qris', '[{"product_id":"10000000-0000-4000-8000-000000000001","qty":1}]'], /INVALID_CONTACT/],
        ['email tidak valid', ['Budi', '081234567890', 'bukan-email', 'qris', '[{"product_id":"10000000-0000-4000-8000-000000000001","qty":1}]'], /INVALID_EMAIL/],
        ['metode bayar asing', ['Budi', '081234567890', 'a@b.co', 'bitcoin', '[{"product_id":"10000000-0000-4000-8000-000000000001","qty":1}]'], /INVALID_PAYMENT/],
        ['qty desimal', ['Budi', '081234567890', 'a@b.co', 'qris', '[{"product_id":"10000000-0000-4000-8000-000000000001","qty":1.5}]'], /INVALID_ITEMS/],
        ['qty hilang', ['Budi', '081234567890', 'a@b.co', 'qris', '[{"product_id":"10000000-0000-4000-8000-000000000001"}]'], /INVALID_ITEMS/],
        ['keranjang kosong', ['Budi', '081234567890', 'a@b.co', 'qris', '[]'], /INVALID_ITEMS/],
        ['produk tidak ada', ['Budi', '081234567890', 'a@b.co', 'qris', '[{"product_id":"99999999-0000-4000-8000-000000000001","qty":1}]'], /PRODUCT_NOT_FOUND/],
        ['stok kurang', ['Budi', '081234567890', 'a@b.co', 'qris', '[{"product_id":"10000000-0000-4000-8000-000000000002","qty":2}]'], /OUT_OF_STOCK/],
    ])('menolak input: %s', async (_label, args, pattern) => {
        const res = await asIdentity(db, service, `select public.create_ekraf_order($1, $2, $3, $4, $5::jsonb)`, args)
        expect(res.error).toMatch(pattern)
    })

    it('harga yang dikirim staf untuk pesanan manual juga dikoreksi trigger', async () => {
        const res = await asIdentity<{ unit_price: string; total_price: string }>(db, staff(USERS.adminekraf),
            `insert into public.ekraf_orders (order_code, customer_name, product_id, qty, unit_price, total_price, created_by)
             values ('ORD-MANUAL', 'Pembeli', '10000000-0000-4000-8000-000000000001', 2, 1, 1, $1)
             returning unit_price, total_price`, [USERS.adminekraf])
        expect(res.error).toBeNull()
        expect(Number(res.rows[0].unit_price)).toBe(15000)
        expect(Number(res.rows[0].total_price)).toBe(30000)
    })

    it('stok berkurang saat Selesai dan kembali saat dibatalkan', async () => {
        const stock = async () => (await sql<{ stock: number; sales_count: number }>(
            `select stock, sales_count from public.ekraf_products where id = '10000000-0000-4000-8000-000000000001'`))[0]
        const before = await stock()
        const id = staff(USERS.adminekraf)
        await asIdentity(db, id, `update public.ekraf_orders set status = 'Selesai' where order_code = 'ORD-MANUAL'`)
        const done = await stock()
        expect(done.stock).toBe(before.stock - 2)
        expect(done.sales_count).toBe(before.sales_count + 2)
        await asIdentity(db, id, `update public.ekraf_orders set status = 'Selesai' where order_code = 'ORD-MANUAL'`)
        expect((await stock()).stock).toBe(done.stock) // tidak dobel
        await asIdentity(db, id, `update public.ekraf_orders set status = 'Batal' where order_code = 'ORD-MANUAL'`)
        expect((await stock()).stock).toBe(before.stock)
    })

    it('tidak bisa menyelesaikan pesanan bila stok tidak cukup', async () => {
        await sql(`insert into public.ekraf_orders (order_code, customer_name, product_id, qty)
                   values ('ORD-BIG', 'Borong', '10000000-0000-4000-8000-000000000002', 5)`)
        const res = await asIdentity(db, staff(USERS.adminekraf), `update public.ekraf_orders set status = 'Selesai' where order_code = 'ORD-BIG'`)
        expect(res.error).toMatch(/OUT_OF_STOCK/)
    })
})

describe('aspirasi', () => {
    it('intake memaksa status awal, tiket acak, dan anonimitas', async () => {
        const res = await asIdentity<{ ticket_number: string; status: string; sender_name: string; sender_nim: string | null; admin_response: string | null }>(
            db, service,
            `insert into public.aspirasi (ticket_number, message, is_anonymous, sender_name, sender_nim, status, admin_response)
             values ('ASP-0000', 'Mohon perbaiki proyektor ruang F', true, 'Nama Asli', '2209999', 'Selesai', 'palsu')
             returning ticket_number, status, sender_name, sender_nim, admin_response`)
        expect(res.error).toBeNull()
        const row = res.rows[0]
        expect(row.ticket_number).toMatch(/^ASP-\d{2}-[0-9A-HJKMNP-TV-Z]{6}$/)
        expect(row.status).toBe('Menunggu')
        expect(row.sender_name).toBe('Anonim Mahasiswa')
        expect(row.sender_nim).toBeNull()
        expect(row.admin_response).toBeNull()

        const tracked = await asIdentity<Record<string, unknown>>(db, service, `select * from public.track_aspirasi($1)`, [row.ticket_number.toLowerCase()])
        expect(tracked.rows).toHaveLength(1)
        expect(Object.keys(tracked.rows[0])).not.toContain('sender_nim')
    })
})

describe('presensi', () => {
    it('kode sesi diperkuat dan check-in publik tervalidasi', async () => {
        const created = await asIdentity<{ session_code: string }>(db, staff(USERS.sekum),
            `insert into public.presensi_sessions (session_code, event_name, created_by) values ('PRES-ABCDE', 'Rapat Pleno', $1) returning session_code`,
            [USERS.sekum])
        expect(created.error).toBeNull()
        const code = created.rows[0].session_code
        expect(code).toMatch(/^PRES-[0-9A-HJKMNP-TV-Z]{8}$/)

        const ok = await asIdentity(db, service, `select public.presensi_checkin($1, 'Sari Dewi', '2201 555', 'Kominfo', 'Hadir', null) as r`, [code])
        expect(ok.error).toBeNull()
        const dup = await asIdentity(db, service, `select public.presensi_checkin($1, 'Sari Dewi', '2201555', 'Kominfo', 'Hadir', null)`, [code])
        expect(dup.error).toMatch(/ALREADY_CHECKED_IN/)
        const badStatus = await asIdentity(db, service, `select public.presensi_checkin($1, 'Ari', '2201556', null, 'Bolos', null)`, [code])
        expect(badStatus.error).toMatch(/INVALID_STATUS/)

        await sql(`update public.presensi_sessions set status = 'Selesai' where session_code = $1`, [code])
        const closed = await asIdentity(db, service, `select public.presensi_checkin($1, 'Telat', '2201557', null, 'Hadir', null)`, [code])
        expect(closed.error).toMatch(/SESSION_CLOSED/)
        const unknown = await asIdentity(db, service, `select public.presensi_checkin('PRES-XXXXXXXX', 'A', '2201558', null, 'Hadir', null)`)
        expect(unknown.error).toMatch(/SESSION_NOT_FOUND/)
    })
})

describe('rate limiter terdistribusi', () => {
    it('menghitung hit per window dan dapat direset', async () => {
        const hit = async (cost = 1) => (await asIdentity<{ hits: number }>(db, service,
            `select * from public.consume_rate_limit('test', 'ip:abc', 60, $1)`, [cost])).rows[0].hits
        expect(await hit()).toBe(1)
        expect(await hit()).toBe(2)
        expect(await hit(0)).toBe(2) // peek
        await sql(`update private.rate_limits set window_start = now() - interval '2 minutes' where bucket = 'test'`)
        expect(await hit()).toBe(1) // window baru
        await asIdentity(db, service, `select public.reset_rate_limit('test', 'ip:abc')`)
        expect(await hit(0)).toBe(0)
    })
})

describe('audit log', () => {
    it('mencatat mutasi lengkap dengan pelaku; hanya admin yang dapat membaca', async () => {
        await asIdentity(db, staff(USERS.bendum),
            `update public.kas_transactions set amount = 75000 where description = 'Iuran'`)
        const adminView = await asIdentity<{ actor_id: string; actor_role: string; changed_fields: string[]; api_role: string }>(
            db, staff(USERS.admin),
            `select actor_id, actor_role, changed_fields, api_role from public.audit_log
             where table_name = 'kas_transactions' and action = 'UPDATE' order by id desc limit 1`)
        expect(adminView.rows[0]).toMatchObject({ actor_id: USERS.bendum, actor_role: 'bendum', api_role: 'authenticated' })
        expect(adminView.rows[0].changed_fields).toEqual(['amount'])

        const bendumView = await asIdentity(db, staff(USERS.bendum), `select * from public.audit_log`)
        expect(bendumView.rows).toHaveLength(0)
    })

    it('tidak dapat diubah atau dihapus, bahkan oleh service role', async () => {
        for (const id of [staff(USERS.admin, 'aal2'), service]) {
            expect((await asIdentity(db, id, `delete from public.audit_log`)).error).toMatch(PERMISSION)
            expect((await asIdentity(db, id, `update public.audit_log set actor_role = 'x'`)).error).toMatch(PERMISSION)
        }
    })
})

describe('storage', () => {
    it('bucket arsip & bukti bayar privat, dengan batas ukuran & MIME', async () => {
        const rows = await sql<{ id: string; public: boolean; allowed_mime_types: string[] }>(
            `select id, public, allowed_mime_types from storage.buckets order by id`)
        const byId = Object.fromEntries(rows.map((r) => [r.id, r]))
        expect(byId['sekum-arsip'].public).toBe(false)
        expect(byId['ekraf-bukti'].public).toBe(false)
        expect(byId['pengurus'].public).toBe(true)
        expect(byId['sekum-arsip'].allowed_mime_types).toEqual(['application/pdf'])
    })

    it('hanya role yang berhak dapat menulis/membaca objek', async () => {
        const insert = (bucket: string) =>
            `insert into storage.objects (bucket_id, name) values ('${bucket}', 'test/${Math.random()}.pdf')`
        expect((await asIdentity(db, anon, insert('sekum-arsip'))).error).toMatch(/row-level security/i)
        expect((await asIdentity(db, anon, insert('pengurus'))).error).toMatch(/row-level security/i)
        expect((await asIdentity(db, staff(USERS.bendum), insert('sekum-arsip'))).error).toMatch(/row-level security/i)
        expect((await asIdentity(db, staff(USERS.sekum), insert('sekum-arsip'))).error).toBeNull()
        expect((await asIdentity(db, staff(USERS.adminekraf), insert('ekraf-bukti'))).error).toMatch(/row-level security/i)
        expect((await asIdentity(db, service, insert('ekraf-bukti'))).error).toBeNull()

        const sekumReadsProof = await asIdentity(db, staff(USERS.sekum), `select * from storage.objects where bucket_id = 'ekraf-bukti'`)
        expect(sekumReadsProof.rows).toHaveLength(0)
        const ekrafReadsProof = await asIdentity(db, staff(USERS.adminekraf), `select * from storage.objects where bucket_id = 'ekraf-bukti'`)
        expect(ekrafReadsProof.rows.length).toBeGreaterThan(0)
    })
})

describe('secure by default', () => {
    it('tabel baru di schema public tidak otomatis terbuka untuk anon', async () => {
        await sql(`create table public.tabel_baru_lupa_rls (id int)`)
        const res = await asIdentity(db, anon, `select * from public.tabel_baru_lupa_rls`)
        expect(res.error).toMatch(PERMISSION)
    })
})

describe('migration pada database production lama (legacy)', () => {
    let legacy: PGlite

    beforeAll(async () => {
        legacy = await createDatabase({ legacy: true })
    })

    it('CHECK role lama di profiles dihapus: role Medkominfo dapat dipasang', async () => {
        const checks = (await legacy.query<{ conname: string }>(
            `select conname from pg_constraint where conrelid = 'public.profiles'::regclass and contype = 'c'`)).rows.map((r) => r.conname)
        expect(checks).not.toContain('profiles_role_check')
        expect(checks).toContain('profiles_role_valid')
        await legacy.query(`insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000aa', 'kadep@example.test')`)
        const res = await asIdentity(legacy, service,
            `insert into public.profiles (id, role, full_name) values ('00000000-0000-4000-8000-0000000000aa', 'medkom', 'Kadep') returning id`)
        expect(res.error).toBeNull()
        const bad = await asIdentity(legacy, service, `update public.profiles set role = 'superadmin' where id = '00000000-0000-4000-8000-0000000000aa'`)
        expect(bad.error).toMatch(/check constraint/i)
    })

    it('policy permisif lama terhapus: anon tidak lagi bisa membaca pesanan & aspirasi', async () => {
        expect((await asIdentity(legacy, anon, `select * from public.ekraf_orders`)).error).toMatch(PERMISSION)
        expect((await asIdentity(legacy, anon, `select * from public.aspirasi`)).error).toMatch(PERMISSION)
        const policies = await legacy.query<{ policyname: string }>(
            `select policyname from pg_policies where schemaname = 'public' and tablename in ('ekraf_orders', 'aspirasi')`)
        expect(policies.rows.map((p) => p.policyname)).not.toContain('Enable read access for all users')
    })

    it('token pelacakan di-backfill & dikelompokkan per checkout', async () => {
        const rows = (await legacy.query<{ order_code: string; tracking_token: string }>(
            `select order_code, tracking_token from public.ekraf_orders order by order_code`)).rows
        const token = Object.fromEntries(rows.map((r) => [r.order_code, r.tracking_token]))
        expect(token['ORD-123456']).toBeTruthy()
        expect(token['ORD-123456']).toBe(token['ORD-123456-2'])
        expect(token['ORD-1234']).not.toBe(token['ORD-123456'])
    })

    it('fungsi bisnis bekerja dengan id bigint', async () => {
        const res = await asIdentity<{ r: { total: number } }>(legacy, service,
            `select public.create_ekraf_order('Rudi', '081234567899', 'rudi@x.id', 'seabank', '[{"product_id":"1","qty":1}]'::jsonb) as r`)
        expect(res.error).toBeNull()
        expect(Number(res.rows[0].r.total)).toBe(15000)
    })

    it('objek lama production dibersihkan: trigger stok lama, trigger profil otomatis, helper role lama', async () => {
        const triggers = (await legacy.query<{ tgname: string }>(
            `select tgname from pg_trigger where not tgisinternal and tgname in ('trg_ekraf_order_stock', 'on_auth_user_created')`)).rows
        expect(triggers).toEqual([])
        const fns = (await legacy.query<{ proname: string }>(
            `select proname from pg_proc where pronamespace = 'public'::regnamespace
               and proname in ('handle_ekraf_order_stock', 'handle_new_user', 'get_user_role')`)).rows
        expect(fns).toEqual([])
    })

    it('akun baru (undangan) tidak otomatis mendapat role, termasuk lewat user_metadata', async () => {
        const id = '99999999-0000-4000-8000-000000000001'
        await legacy.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'penyusup@example.test', '{"role":"admin"}')`, [id])
        const profile = await legacy.query(`select role from public.profiles where id = $1`, [id])
        expect(profile.rows).toEqual([])
    })

    it('stok terpotong tepat sekali saat pesanan Selesai (tanpa trigger lama)', async () => {
        const stock = async () => (await legacy.query<{ stock: number; sales_count: number }>(
            `select stock, sales_count from public.ekraf_products where id = 1`)).rows[0]
        const before = await stock()
        const created = await asIdentity<{ r: { order_code: string } }>(legacy, service,
            `select public.create_ekraf_order('Sari', '081234567898', 'sari@x.id', 'qris', '[{"product_id":"1","qty":2}]'::jsonb) as r`)
        expect(created.error).toBeNull()
        const code = created.rows[0].r.order_code
        expect(code).toBeTruthy()
        const done = await asIdentity(legacy, staff(USERS.adminekraf), `update public.ekraf_orders set status = 'Selesai' where order_code = '${code}'`)
        expect(done.error).toBeNull()
        const after = await stock()
        expect(after.stock).toBe(before.stock - 2)
        expect(after.sales_count).toBe(before.sales_count + 2)
    })

    it('pencatat kunjungan bekerja di tabel page_views lama (device Mobile, durasi terisi)', async () => {
        const visitor = '0f8fad5b-d9cb-469f-a165-70867728950e'
        const session = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
        const view = await asIdentity<{ id: string }>(legacy, service,
            `select public.track_page_view('/events', 'Agenda', 'Agenda', '${visitor}', '${session}', null, 'Mobile') as id`)
        expect(view.error).toBeNull()
        const id = view.rows[0].id
        const dur = await asIdentity(legacy, service, `select public.record_page_view_duration('${id}', '${visitor}', 42)`)
        expect(dur.error).toBeNull()
        const row = (await legacy.query<{ device: string; duration_seconds: number | null }>(
            `select device, duration_seconds from public.page_views where id = $1`, [id])).rows[0]
        expect(row).toEqual({ device: 'Mobile', duration_seconds: 42 })
        const old = (await legacy.query<{ device: string; duration_seconds: number | null }>(
            `select device, duration_seconds from public.page_views where visitor_id = 'v-lama'`)).rows[0]
        expect(old).toEqual({ device: 'Mobile', duration_seconds: null })
    })

    it('storage: bucket arsip jadi privat, policy generik terhapus, policy bucket lain tetap', async () => {
        const bucket = (await legacy.query<{ public: boolean }>(`select public from storage.buckets where id = 'sekum-arsip'`)).rows[0]
        expect(bucket.public).toBe(false)
        const names = (await legacy.query<{ policyname: string }>(
            `select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects'`)).rows.map((p) => p.policyname)
        expect(names).not.toContain('Public Access')
        expect(names).not.toContain('allow all uploads')
        expect(names).toContain('avatars read')
    })

    it('index ganda warisan dihapus tanpa menghilangkan jaminan unik presensi', async () => {
        // Simulasi objek lama production (identik dengan index dari migration).
        await legacy.exec(`create index if not exists idx_page_views_created_at on public.page_views (created_at desc)`)
        await legacy.exec(`alter table public.presensi_entries add constraint unique_nim_per_session unique (session_id, nim)`)
        await applyMigrations(legacy)
        const idx = await legacy.query<{ indexname: string }>(
            `select indexname from pg_indexes where schemaname = 'public' and tablename in ('page_views', 'presensi_entries')`
        )
        const names = idx.rows.map((r) => r.indexname)
        expect(names).not.toContain('idx_page_views_created_at')
        expect(names).not.toContain('unique_nim_per_session')
        expect(names).toContain('page_views_created_at_idx')
        expect(names).toContain('presensi_entries_session_nim_key')
        const uniq = await legacy.query<{ indisunique: boolean }>(
            `select i.indisunique from pg_index i join pg_class c on c.oid = i.indexrelid where c.relname = 'presensi_entries_session_nim_key'`
        )
        expect(uniq.rows[0]?.indisunique).toBe(true)
    })

    it('setiap foreign key di schema public memiliki index penutup', async () => {
        const res = await legacy.query<{ fk: string }>(`
            select c.conrelid::regclass || '.' || c.conname as fk
            from pg_constraint c
            where c.contype = 'f' and c.connamespace = 'public'::regnamespace
              and not exists (
                select 1 from pg_index i
                where i.indrelid = c.conrelid and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] = c.conkey
              )`)
        expect(res.rows.map((r) => r.fk)).toEqual([])
    })

    it('migration idempoten: dapat dijalankan ulang tanpa error', async () => {
        await expect(applyMigrations(legacy)).resolves.toBeDefined()
        expect((await asIdentity(legacy, anon, `select * from public.ekraf_orders`)).error).toMatch(PERMISSION)
    })
})

import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { anon, asIdentity, createDatabase, staff, USERS } from './harness'

// Role Departemen MEDKOMINFO: Kepala Departemen (medkom) & staf (medkom_staf).
let db: PGlite
const kadep = staff(USERS.medkom)
const stafMedkom = staff(USERS.medkomStaf)
const RLS = /row-level security/i

beforeAll(async () => {
    db = await createDatabase()
    await db.exec(`
        insert into public.berita (title, slug, status) values
            ('Sudah terbit', 'sudah-terbit', 'Published'),
            ('Naskah staf', 'naskah-staf', 'Draft');
        insert into public.agenda (title, status) values ('Rapat Kerja', 'Akan Datang');
        insert into public.aspirasi (message, sender_name, sender_nim, is_anonymous)
            values ('Wifi lab sering putus saat praktikum', 'Budi', '2201999', false);
        insert into public.kas_transactions (description, type, amount) values ('Iuran', 'income', 50000);
        insert into public.bph_members (name, nim, status) values ('Ketua', '2201001', 'Aktif');
        insert into public.site_settings (key, value) values
            ('site_profile', '{"email": "himatifa@umsurabaya.ac.id", "social": {"instagram": "https://instagram.com/lama"}}'),
            ('security_config', '{"requireMfaForStaff": false}');
    `)
    await db.query(`insert into public.contact_messages (name, email, message) values ('Tamu', 'tamu@example.test', 'Halo, ingin bekerja sama')`)
})

describe('Kepala Departemen MEDKOMINFO', () => {
    it('mengelola konten publik, kanal masuk, dan analitik', async () => {
        for (const table of ['berita', 'agenda', 'aspirasi', 'contact_messages']) {
            const res = await asIdentity(db, kadep, `select * from public.${table}`)
            expect(res.error, table).toBeNull()
            expect(res.rows.length, table).toBeGreaterThan(0)
        }
        const publish = await asIdentity(db, kadep, `update public.berita set status = 'Published' where slug = 'naskah-staf' returning id`)
        expect(publish.rows).toHaveLength(1)
        const agenda = await asIdentity(db, kadep, `insert into public.agenda (title, status) values ('Seminar', 'Draft') returning id`)
        expect(agenda.error).toBeNull()
        const kategori = await asIdentity(db, kadep, `insert into public.content_categories (name, slug, type) values ('Opini', 'opini', 'Berita') returning id`)
        expect(kategori.error).toBeNull()
        const respon = await asIdentity(db, kadep, `update public.aspirasi set status = 'Diproses' returning id`)
        expect(respon.rows).toHaveLength(1)
        const analytics = await asIdentity(db, kadep, `select public.get_site_analytics(7) as a`)
        expect(analytics.error).toBeNull()
        await db.exec(`update public.berita set status = 'Draft' where slug = 'naskah-staf'`)
    })

    it('tidak dapat membuka keuangan, persuratan, struktur BPH, maupun pengaturan situs', async () => {
        for (const table of ['kas_transactions', 'surat_archives', 'notulensi_rapat', 'ekraf_orders']) {
            const res = await asIdentity(db, kadep, `select * from public.${table}`)
            expect(res.rows, table).toHaveLength(0)
        }
        const bph = await asIdentity(db, kadep, `update public.bph_members set name = 'diretas' returning id`)
        expect(bph.rows).toHaveLength(0)
        const settings = await asIdentity(db, kadep,
            `insert into public.site_settings (key, value) values ('maintenance_config', '{"globalMaintenance": true}')
             on conflict (key) do update set value = excluded.value`)
        expect(settings.error).toMatch(RLS)
        const role = await asIdentity(db, kadep, `update public.profiles set role = 'admin' where id = $1`, [USERS.medkom])
        expect(role.error).toMatch(/permission denied/i)
    })

    it('mengubah tautan media sosial saja, tanpa menyentuh profil situs lainnya', async () => {
        const res = await asIdentity<{ s: Record<string, string> }>(db, kadep,
            `select public.update_site_social('{"instagram": "https://instagram.com/himatifa", "tiktok": "", "evil": "x"}') as s`)
        expect(res.error).toBeNull()
        expect(res.rows[0].s.instagram).toBe('https://instagram.com/himatifa')
        const stored = (await db.query<{ value: Record<string, unknown> }>(`select value from public.site_settings where key = 'site_profile'`)).rows[0].value
        expect(stored.email).toBe('himatifa@umsurabaya.ac.id')
        expect(stored.social).toEqual({ instagram: 'https://instagram.com/himatifa', tiktok: '' })

        const unsafe = await asIdentity(db, kadep, `select public.update_site_social('{"instagram": "javascript:alert(1)"}')`)
        expect(unsafe.error).toMatch(/INVALID_SETTINGS/)
        const audit = await db.query(`select 1 from public.audit_log where table_name = 'site_settings' and actor_id = $1`, [USERS.medkom])
        expect(audit.rows.length).toBeGreaterThan(0)
    })

    it('role lain & anon tidak dapat memanggil update_site_social', async () => {
        for (const id of [stafMedkom, staff(USERS.sekum), anon]) {
            const res = await asIdentity(db, id, `select public.update_site_social('{"instagram": "https://x.example"}')`)
            expect(res.error).toMatch(/FORBIDDEN|permission denied/)
        }
    })
})

describe('Staf MEDKOMINFO', () => {
    it('menulis Draft dan mengajukan Review, tetapi tidak bisa menerbitkan', async () => {
        const draft = await asIdentity(db, stafMedkom,
            `insert into public.berita (title, slug, status) values ('Liputan baru', 'liputan-baru', 'Draft') returning id`)
        expect(draft.error).toBeNull()
        const review = await asIdentity(db, stafMedkom, `update public.berita set status = 'Review' where slug = 'liputan-baru' returning id`)
        expect(review.rows).toHaveLength(1)

        const publish = await asIdentity(db, stafMedkom, `update public.berita set status = 'Published' where slug = 'liputan-baru'`)
        expect(publish.error).toMatch(RLS)
        const directPublish = await asIdentity(db, stafMedkom,
            `insert into public.berita (title, slug, status) values ('Langsung tayang', 'langsung-tayang', 'Published')`)
        expect(directPublish.error).toMatch(RLS)
    })

    it('tidak dapat mengubah atau menghapus berita yang sudah terbit', async () => {
        const edit = await asIdentity(db, stafMedkom, `update public.berita set title = 'diubah' where slug = 'sudah-terbit' returning id`)
        expect(edit.rows).toHaveLength(0)
        const unpublish = await asIdentity(db, stafMedkom, `update public.berita set status = 'Draft' where slug = 'sudah-terbit' returning id`)
        expect(unpublish.rows).toHaveLength(0)
        const del = await asIdentity(db, stafMedkom, `delete from public.berita where slug = 'sudah-terbit' returning id`)
        expect(del.rows).toHaveLength(0)
    })

    it('naskah Review disetujui Kepala Departemen lalu tampil ke publik', async () => {
        const before = await asIdentity(db, anon, `select slug from public.berita where slug = 'liputan-baru'`)
        expect(before.rows).toHaveLength(0)
        const approve = await asIdentity(db, kadep, `update public.berita set status = 'Published' where slug = 'liputan-baru' returning id`)
        expect(approve.rows).toHaveLength(1)
        const after = await asIdentity(db, anon, `select slug from public.berita where slug = 'liputan-baru'`)
        expect(after.rows).toHaveLength(1)
    })

    it('tidak membaca aspirasi, pesan kontak, agenda internal, atau analitik', async () => {
        for (const table of ['aspirasi', 'contact_messages', 'agenda', 'page_views', 'event_registrations']) {
            const res = await asIdentity(db, stafMedkom, `select * from public.${table}`)
            expect(res.rows, table).toHaveLength(0)
        }
        const analytics = await asIdentity(db, stafMedkom, `select public.get_site_analytics(7)`)
        expect(analytics.error).toMatch(/FORBIDDEN/)
    })

    it('boleh mengelola pustaka media, tidak bucket lain', async () => {
        const media = await asIdentity(db, stafMedkom, `insert into storage.objects (bucket_id, name) values ('media', 'berita/poster.webp') returning id`)
        expect(media.error).toBeNull()
        const pengurus = await asIdentity(db, stafMedkom, `insert into storage.objects (bucket_id, name) values ('pengurus', 'foto.webp')`)
        expect(pengurus.error).toMatch(RLS)
    })
})

describe('integritas role & status', () => {
    it('status berita di luar daftar ditolak', async () => {
        const res = await asIdentity(db, kadep, `insert into public.berita (title, slug, status) values ('x', 'x', 'Terbit')`)
        expect(res.error).toMatch(/berita_status_valid/)
    })

    it('role tidak dikenal ditolak constraint', async () => {
        await expect(db.query(`update public.profiles set role = 'medkominfo' where id = $1`, [USERS.medkom])).rejects.toThrow(/profiles_role_valid/)
    })
})

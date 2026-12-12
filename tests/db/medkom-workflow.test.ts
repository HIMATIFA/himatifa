import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { anon, asIdentity, createDatabase, service, staff, USERS } from './harness'

// Alur kerja Medkominfo: permintaan publikasi (dari formulir publik via server)
// dan kalender konten.
let db: PGlite
const kadep = staff(USERS.medkom)
const stafMedkom = staff(USERS.medkomStaf)
const bendum = staff(USERS.bendum)
const RLS = /row-level security|permission denied/i

const REQUEST = `insert into public.publication_requests
    (requester_name, requester_division, requester_contact, request_type, title, brief, deadline, reference_url,
     ticket, status, response_note, result_url, handled_by)
    values ('Rina', 'Dept. Pendidikan', '081234567890', 'Poster / Feed', 'Seminar AI', 'Poster untuk seminar nasional AI',
            current_date + 5, 'https://drive.google.com/x', 'PUB-PALSU', 'Selesai', 'disusupkan', 'https://evil.example', $1)
    returning ticket, status, response_note, result_url, handled_by`

let ticket = ''

beforeAll(async () => {
    db = await createDatabase()
})

describe('Permintaan publikasi', () => {
    it('anon & pengguna terautentikasi tidak bisa mengisi tabel langsung (wajib lewat server)', async () => {
        for (const who of [anon, kadep]) {
            const res = await asIdentity(db, who, REQUEST, [USERS.medkom])
            expect(res.error).toMatch(RLS)
        }
    })

    it('server (service role) mengajukan; tiket & kolom tindak lanjut ditetapkan database', async () => {
        const res = await asIdentity<{ ticket: string; status: string; response_note: string | null; result_url: string | null; handled_by: string | null }>(
            db, service, REQUEST, [USERS.medkom])
        expect(res.error).toBeNull()
        const row = res.rows[0]
        expect(row.ticket).toMatch(/^PUB-\d{2}-[0-9A-Z]{6}$/)
        expect(row.status).toBe('Baru')
        expect(row.response_note).toBeNull()
        expect(row.result_url).toBeNull()
        expect(row.handled_by).toBeNull()
        ticket = row.ticket
    })

    it('validasi data: jenis, tautan https, panjang brief', async () => {
        const bad = [
            `('Rina', 'Dept', '0812345678', 'Spanduk', 'Judul', 'Brief yang cukup panjang', current_date + 5, null)`,
            `('Rina', 'Dept', '0812345678', 'Poster / Feed', 'Judul', 'Brief yang cukup panjang', current_date + 5, 'javascript:alert(1)')`,
            `('Rina', 'Dept', '0812345678', 'Poster / Feed', 'Judul', 'pendek', current_date + 5, null)`,
        ]
        for (const values of bad) {
            const res = await asIdentity(db, service, `insert into public.publication_requests
                (requester_name, requester_division, requester_contact, request_type, title, brief, deadline, reference_url) values ${values}`)
            expect(res.error, values).toMatch(/check constraint/i)
        }
    })

    it('pelacakan tiket hanya via server dan tanpa nama/kontak pemohon', async () => {
        const viaAnon = await asIdentity(db, anon, `select * from public.track_publication_request($1)`, [ticket])
        expect(viaAnon.error).toMatch(/permission denied/i)
        const res = await asIdentity<Record<string, unknown>>(db, service, `select * from public.track_publication_request($1)`, [ticket.toLowerCase()])
        expect(res.rows).toHaveLength(1)
        expect(res.rows[0]).not.toHaveProperty('requester_name')
        expect(res.rows[0]).not.toHaveProperty('requester_contact')
        expect(res.rows[0].status).toBe('Baru')
    })

    it('staf menindaklanjuti; isi pengajuan pemohon tidak bisa diubah; penanggung jawab tercatat', async () => {
        const res = await asIdentity<{ status: string; title: string; requester_contact: string; handled_by: string }>(db, stafMedkom,
            `update public.publication_requests
                set status = 'Dikerjakan', assignee = 'Andi', response_note = 'Draft H-2', title = 'diubah', requester_contact = 'x@x.x'
              where ticket = $1 returning status, title, requester_contact, handled_by`, [ticket])
        expect(res.error).toBeNull()
        expect(res.rows[0]).toMatchObject({ status: 'Dikerjakan', title: 'Seminar AI', requester_contact: '081234567890', handled_by: USERS.medkomStaf })
        const audit = await db.query<{ actor_id: string }>(
            `select actor_id from public.audit_log where table_name = 'publication_requests' and action = 'UPDATE' order by id desc limit 1`)
        expect(audit.rows[0]?.actor_id).toBe(USERS.medkomStaf)
    })

    it('hasil publikasi wajib https; hanya Kadep yang bisa menghapus; role lain tidak melihat', async () => {
        const bad = await asIdentity(db, stafMedkom, `update public.publication_requests set result_url = 'http://x.example' where ticket = $1`, [ticket])
        expect(bad.error).toMatch(/check constraint/i)
        const stafDelete = await asIdentity(db, stafMedkom, `delete from public.publication_requests where ticket = $1 returning id`, [ticket])
        expect(stafDelete.rows).toHaveLength(0)
        const other = await asIdentity(db, bendum, `select * from public.publication_requests`)
        expect(other.rows).toHaveLength(0)
        const anonRead = await asIdentity(db, anon, `select * from public.publication_requests`)
        expect(anonRead.error).toMatch(RLS)
    })
})

describe('Kalender konten', () => {
    it('staf & Kadep mengelola rencana; created_by tidak bisa dipalsukan', async () => {
        const ok = await asIdentity<{ created_by: string }>(db, stafMedkom,
            `insert into public.content_plans (title, platform, planned_at) values ('Teaser seminar', 'Instagram Reels', now() + interval '2 days') returning created_by`)
        expect(ok.error).toBeNull()
        expect(ok.rows[0].created_by).toBe(USERS.medkomStaf)
        const forged = await asIdentity(db, stafMedkom,
            `insert into public.content_plans (title, platform, planned_at, created_by) values ('Palsu', 'TikTok', now(), $1)`, [USERS.medkom])
        expect(forged.error).toMatch(RLS)
        const update = await asIdentity(db, kadep, `update public.content_plans set status = 'Tayang', link = 'https://instagram.com/p/abc' returning id`)
        expect(update.rows).toHaveLength(1)
        const badLink = await asIdentity(db, kadep, `update public.content_plans set link = 'javascript:alert(1)'`)
        expect(badLink.error).toMatch(/check constraint/i)
        const badPlatform = await asIdentity(db, kadep, `insert into public.content_plans (title, platform, planned_at) values ('X Y Z', 'Friendster', now())`)
        expect(badPlatform.error).toMatch(/check constraint/i)
    })

    it('role di luar Medkominfo dan anon tidak dapat membaca maupun menulis', async () => {
        const read = await asIdentity(db, bendum, `select * from public.content_plans`)
        expect(read.rows).toHaveLength(0)
        const write = await asIdentity(db, bendum, `insert into public.content_plans (title, platform, planned_at) values ('Iklan', 'TikTok', now())`)
        expect(write.error).toMatch(RLS)
        const anonRead = await asIdentity(db, anon, `select * from public.content_plans`)
        expect(anonRead.error).toMatch(RLS)
    })
})

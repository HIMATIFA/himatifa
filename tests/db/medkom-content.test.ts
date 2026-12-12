import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { anon, asIdentity, createDatabase, staff, USERS } from './harness'

// Konten situs yang dikelola Kadep Medkominfo + dokumentasi agenda.
let db: PGlite
const kadep = staff(USERS.medkom)
const stafMedkom = staff(USERS.medkomStaf)
const sekum = staff(USERS.sekum)
const INVALID = /HMT:INVALID_SETTINGS/
const RLS = /row-level security/i

const upsert = `insert into public.site_settings (key, value) values ($1, $2::jsonb)
    on conflict (key) do update set value = excluded.value returning key`

const announcement = { active: true, message: 'Open recruitment staf dibuka!', linkUrl: '/news', linkLabel: 'Info', tone: 'info', expiresAt: '' }
const faq = { items: [{ question: 'Apa itu HIMATIFA?', answer: 'Himpunan Mahasiswa Informatika.', linkToAspirasi: false }] }
const showcase = { items: [{ title: 'NusAR', developer: 'Divisi RnD', desc: 'Aplikasi AR budaya', tags: ['Unity'], link: '#', repo: 'https://github.com/x/y', image: '/showcase-1.jpg' }] }
const brandKit = {
    published: false,
    colors: [{ name: 'Biru', hex: '#2563EB', usage: 'Utama' }],
    fonts: [{ name: 'Plus Jakarta Sans', usage: 'Semua teks', url: 'https://fonts.google.com/specimen/Plus+Jakarta+Sans' }],
    assets: [{ label: 'Logo', url: '/logo.png', note: '' }],
    guidelines: '',
}

beforeAll(async () => {
    db = await createDatabase()
    await db.exec(`insert into public.agenda (title, status) values ('Seminar AI', 'Selesai')`)
})

describe('Konten situs oleh Kadep Medkominfo', () => {
    it('Kadep menyimpan keempat konten; anon dapat membacanya', async () => {
        for (const [key, value] of [['announcement', announcement], ['home_faq', faq], ['showcase', showcase], ['brand_kit', brandKit]] as const) {
            const res = await asIdentity(db, kadep, upsert, [key, JSON.stringify(value)])
            expect(res.error, key).toBeNull()
        }
        const read = await asIdentity<{ key: string }>(db, anon, `select key from public.site_settings where key in ('announcement','home_faq','showcase','brand_kit')`)
        expect(read.rows.map((r) => r.key).sort()).toEqual(['announcement', 'brand_kit', 'home_faq', 'showcase'])
        const audit = await db.query<{ actor_id: string }>(
            `select actor_id from public.audit_log where table_name = 'site_settings' and record_id = 'announcement' order by id desc limit 1`)
        expect(audit.rows[0]?.actor_id).toBe(USERS.medkom)
    })

    it('tautan berbahaya & isi berlebih ditolak database', async () => {
        const bad: Array<[string, unknown]> = [
            ['announcement', { ...announcement, linkUrl: 'javascript:alert(1)' }],
            ['announcement', { ...announcement, linkUrl: '//evil.example' }],
            ['announcement', { ...announcement, tone: 'danger' }],
            ['announcement', { ...announcement, message: 'x'.repeat(281) }],
            ['home_faq', { items: Array.from({ length: 21 }, () => faq.items[0]) }],
            ['home_faq', { items: [{ question: 'Q?', answer: 'Jawab', linkToAspirasi: 'ya' }] }],
            ['showcase', { items: [{ ...showcase.items[0], repo: 'data:text/html,x' }] }],
            ['showcase', { items: [{ ...showcase.items[0], image: 'http://insecure.example/a.png' }] }],
            ['showcase', { items: [{ ...showcase.items[0], tags: [''] }] }],
            ['brand_kit', { ...brandKit, colors: [{ name: 'X', hex: 'red', usage: '' }] }],
            ['brand_kit', { ...brandKit, assets: [{ label: 'X', url: 'javascript:x', note: '' }] }],
            ['brand_kit', 'bukan objek'],
        ]
        for (const [key, value] of bad) {
            const res = await asIdentity(db, kadep, upsert, [key, JSON.stringify(value)])
            expect(res.error, `${key} ${JSON.stringify(value).slice(0, 60)}`).toMatch(INVALID)
        }
    })

    it('staf Medkom & role lain tidak dapat mengubah konten maupun pengaturan lain', async () => {
        for (const who of [stafMedkom, sekum]) {
            const res = await asIdentity(db, who, upsert, ['announcement', JSON.stringify(announcement)])
            expect(res.error).toMatch(RLS)
        }
        const other = await asIdentity(db, kadep, upsert, ['site_features', JSON.stringify({ allowEventRegistration: false })])
        expect(other.error).toMatch(RLS)
        const anonWrite = await asIdentity(db, anon, upsert, ['announcement', JSON.stringify(announcement)])
        expect(anonWrite.error).toMatch(/row-level security|permission denied/i)
    })
})

describe('Dokumentasi agenda', () => {
    it('Kadep menambahkan album & galeri https; terbaca publik', async () => {
        const res = await asIdentity(db, kadep,
            `update public.agenda set documentation_url = 'https://drive.google.com/x', gallery = array['https://cdn.example/a.webp','https://cdn.example/b.webp'] returning id`)
        expect(res.error).toBeNull()
        const pub = await asIdentity<{ gallery: string[] }>(db, anon, `select gallery from public.agenda where title = 'Seminar AI'`)
        expect(pub.rows[0].gallery).toHaveLength(2)
    })

    it('galeri non-https, berisi spasi, null, atau lebih dari 12 ditolak', async () => {
        const bad = [
            `array['http://cdn.example/a.webp']`,
            `array['javascript:alert(1)']`,
            `array['https://a.example/x https://b.example/y']`,
            `array['https://a.example/x', null]`,
            `array_fill('https://a.example/x'::text, array[13])`,
        ]
        for (const g of bad) {
            const res = await asIdentity(db, kadep, `update public.agenda set gallery = ${g}`)
            expect(res.error, g).toMatch(/check constraint/i)
        }
        const local = await asIdentity(db, kadep, `update public.agenda set gallery = array['http://127.0.0.1:54321/storage/v1/object/public/media/a.webp'] returning id`)
        expect(local.error).toBeNull()
        const fake = await asIdentity(db, kadep, `update public.agenda set gallery = array['http://127.0.0.1.evil.example/a.webp']`)
        expect(fake.error).toMatch(/check constraint/i)
        const badAlbum = await asIdentity(db, kadep, `update public.agenda set documentation_url = 'javascript:alert(1)'`)
        expect(badAlbum.error).toMatch(/check constraint/i)
    })
})

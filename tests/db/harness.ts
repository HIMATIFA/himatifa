import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'

const ROOT = resolve(__dirname, '..', '..')
const MIGRATIONS_DIR = join(ROOT, 'supabase', 'migrations')

export type ApiRole = 'anon' | 'authenticated' | 'service_role'

export interface Identity {
    role: ApiRole
    sub?: string
    aal?: 'aal1' | 'aal2'
    userMetadata?: Record<string, unknown>
}

export interface QueryOutcome<T = Record<string, unknown>> {
    rows: T[]
    error: string | null
}

export const USERS = {
    admin: '00000000-0000-4000-8000-000000000001',
    sekum: '00000000-0000-4000-8000-000000000002',
    bendum: '00000000-0000-4000-8000-000000000003',
    adminekraf: '00000000-0000-4000-8000-000000000004',
    ekrafAlias: '00000000-0000-4000-8000-000000000005',
    noProfile: '00000000-0000-4000-8000-000000000006',
    mfaUser: '00000000-0000-4000-8000-000000000007',
    medkom: '00000000-0000-4000-8000-000000000008',
    medkomStaf: '00000000-0000-4000-8000-000000000009',
} as const

export function migrationFiles(): string[] {
    return readdirSync(MIGRATIONS_DIR)
        .filter((f) => f.endsWith('.sql'))
        .sort()
        .map((f) => join(MIGRATIONS_DIR, f))
}

export async function applyMigrations(db: PGlite): Promise<string[]> {
    const notices: string[] = []
    for (const file of migrationFiles()) {
        const sql = readFileSync(file, 'utf8')
        try {
            await db.exec(sql)
        } catch (err) {
            throw new Error(`Migration gagal: ${file}\n${(err as Error).message}`)
        }
    }
    return notices
}

export async function createDatabase(options: { legacy?: boolean } = {}): Promise<PGlite> {
    const db = new PGlite()
    await db.exec(readFileSync(join(__dirname, 'supabase-stub.sql'), 'utf8'))
    if (options.legacy) {
        await db.exec(readFileSync(join(__dirname, 'legacy-fixture.sql'), 'utf8'))
    }
    await applyMigrations(db)
    await seed(db)
    return db
}

async function seed(db: PGlite) {
    const profiles: Array<[string, string | null, string]> = [
        [USERS.admin, 'admin', 'Admin'],
        [USERS.sekum, 'sekum', 'Sekum'],
        [USERS.bendum, 'bendum', 'Bendum'],
        [USERS.adminekraf, 'adminekraf', 'Admin Ekraf'],
        [USERS.ekrafAlias, 'ekraf', 'Ekraf Alias'],
        [USERS.noProfile, null, 'Tanpa Profil'],
        [USERS.mfaUser, 'admin', 'Admin MFA'],
        [USERS.medkom, 'medkom', 'Kadep Medkom'],
        [USERS.medkomStaf, 'medkom_staf', 'Staf Medkom'],
    ]
    for (const [id, role, name] of profiles) {
        await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${name.replace(/\s/g, '').toLowerCase()}@example.test`])
        if (role) {
            await db.query(`insert into public.profiles (id, role, full_name) values ($1, $2, $3)`, [id, role, name])
        }
    }
    await db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [USERS.mfaUser])
}

/**
 * Menjalankan SQL sebagai role API tertentu, persis seperti PostgREST:
 * `set_config('role', ...)` + `request.jwt.claims` di dalam satu transaksi.
 * Error dikembalikan (bukan dilempar) agar test bisa memeriksa penolakan.
 */
export async function asIdentity<T = Record<string, unknown>>(
    db: PGlite,
    identity: Identity,
    sql: string,
    params: unknown[] = []
): Promise<QueryOutcome<T>> {
    const claims: Record<string, unknown> = { role: identity.role }
    if (identity.sub) claims.sub = identity.sub
    if (identity.aal) claims.aal = identity.aal
    if (identity.userMetadata) claims.user_metadata = identity.userMetadata

    try {
        const rows = await db.transaction(async (tx) => {
            await tx.query(`select set_config('role', $1, true)`, [identity.role])
            await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)])
            const res = await tx.query<T>(sql, params)
            return res.rows
        })
        return { rows, error: null }
    } catch (err) {
        return { rows: [], error: (err as Error).message }
    }
}

export const anon: Identity = { role: 'anon' }
export const service: Identity = { role: 'service_role' }
export function staff(sub: string, aal: 'aal1' | 'aal2' = 'aal1'): Identity {
    return { role: 'authenticated', sub, aal }
}

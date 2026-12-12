// Gateway mirip PostgREST di atas PGlite (migration repo yang sama persis) untuk uji E2E
// lokal & CI tanpa Supabase/Docker. Hanya untuk pengujian — tidak pernah dideploy.
// Hanya mendukung subset query yang dipakai aplikasi. Peran: kunci service → service_role, token sesi
// hasil login emulasi → authenticated (dengan klaim sub/aal), lainnya → anon.
// Juga mengemulasi Supabase Auth (login, refresh, logout, MFA TOTP) & Storage (in-memory).
import crypto from 'node:crypto'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SERVICE_KEY = process.env.E2E_SERVICE_KEY ?? 'e2e-service-key'

// Kolom DATE dikirim apa adanya ('YYYY-MM-DD') seperti PostgREST, bukan Date → timestamp UTC.
const db = new PGlite({ parsers: { 1082: (value) => value } })
await db.exec(fs.readFileSync(REPO + '/tests/db/supabase-stub.sql', 'utf8'))
for (const f of fs.readdirSync(REPO + '/supabase/migrations').filter((f) => f.endsWith('.sql')).sort()) {
  await db.exec(fs.readFileSync(path.join(REPO, 'supabase/migrations', f), 'utf8'))
}
await db.exec(`
insert into public.ekraf_products (id, name, category, stock, price, cost_price, sales_count) values
 ('10000000-0000-4000-8000-000000000001', 'Canva Pro 1 Bulan', 'Desain & Editing', 10, 15000, 4000, 9),
 ('10000000-0000-4000-8000-000000000002', 'Lanyard HIMATIFA', 'Merchandise', 3, 25000, 10000, 0);
insert into public.agenda (title, type, status, date, time, location, division, description, registration_quota) values
 ('Workshop Next.js & Supabase', 'Seminar / Workshop', 'Akan Datang', current_date + 5, '09:00 - 12:00 WIB', 'Lab Informatika', 'Divisi Ristek', 'Belajar membangun web aman.', 2),
 ('Bakti Sosial Ramadhan', 'Pengabdian Masyarakat', 'Akan Datang', current_date + 12, '08:00 - Selesai', 'Panti Asuhan', 'Kepsos', null, null),
 ('Makrab 2026', 'Program Kerja', 'Selesai', current_date - 20, '19:00', 'Pacet', 'PSDM', null, null);
insert into public.berita (title, slug, status, category, author, excerpt, content, published_at) values
 ('Liputan Makrab Informatika 2026', 'liputan-makrab-2026', 'Published', 'Liputan Kegiatan', 'Medkominfo', 'Malam keakraban berlangsung meriah.', 'Isi berita.', current_date - 3);
insert into public.site_settings (key, value) values
 ('maintenance_config', '{"globalMaintenance": false, "maintenancePages": {"/akademik": true}}'),
 ('site_profile', '{"email": "humas@himatifa.test", "phone": "+62 812-0000-1111", "address": "Gedung F Lt. 3 UMSURA\\nJl. Sutorejo No. 59, Surabaya", "officeHours": "Senin – Kamis (10.00 – 15.00 WIB)", "ekrafPhone": "0812-9999-0000", "ekrafAccountNumber": "081299990000", "ekrafAccountHolder": "BENDAHARA EKRAF UJI", "social": {"instagram": "https://instagram.com/himatifa_umsurabaya", "linkedin": "https://www.linkedin.com/company/himatifa", "github": "", "youtube": "", "tiktok": ""}}');
`)

// ---------------------------------------------------------------- Akun uji (Auth emulasi)
export const E2E_PASSWORD = 'Uji-Rahasia-2026!'
export const E2E_TOTP = '123456'
const USERS = [
  { id: 'a0000000-0000-4000-8000-000000000001', email: 'admin@himatifa.test', role: 'admin', name: 'Admin Uji' },
  { id: 'a0000000-0000-4000-8000-000000000002', email: 'sekum@himatifa.test', role: 'sekum', name: 'Sekum Uji' },
  { id: 'a0000000-0000-4000-8000-000000000003', email: 'bendum@himatifa.test', role: 'bendum', name: 'Bendum Uji' },
  { id: 'a0000000-0000-4000-8000-000000000004', email: 'ekraf@himatifa.test', role: 'adminekraf', name: 'Ekraf Uji' },
  { id: 'a0000000-0000-4000-8000-000000000005', email: 'mfa@himatifa.test', role: 'admin', name: 'Admin MFA', factor: 'f0000000-0000-4000-8000-000000000005' },
  { id: 'a0000000-0000-4000-8000-000000000006', email: 'tamu@himatifa.test', role: null, name: 'Bukan Pengurus' },
  { id: 'a0000000-0000-4000-8000-000000000007', email: 'medkom@himatifa.test', role: 'medkom', name: 'Kadep Medkom Uji' },
  { id: 'a0000000-0000-4000-8000-000000000008', email: 'stafmedkom@himatifa.test', role: 'medkom_staf', name: 'Staf Medkom Uji' },
]
for (const u of USERS) {
  await db.query(`insert into auth.users (id, email) values ($1, $2)`, [u.id, u.email])
  if (u.role) await db.query(`insert into public.profiles (id, role, full_name) values ($1, $2, $3)`, [u.id, u.role, u.name])
  if (u.factor) await db.query(`insert into auth.mfa_factors (id, user_id, friendly_name, status) values ($1, $2, 'Authenticator', 'verified')`, [u.factor, u.id])
}
console.log('[gateway] migration + seed OK')

const ident = (s) => '"' + String(s).replace(/"/g, '""') + '"'
const OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }

function buildWhere(params, values) {
  const clauses = []
  for (const [key, raw] of params) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(key)) continue
    const m = raw.match(/^(not\.)?(eq|neq|gt|gte|lt|lte|in|is|like|ilike)\.(.*)$/s)
    if (!m) throw Object.assign(new Error('filter tidak didukung: ' + key + '=' + raw), { status: 400 })
    const [, not, op, val] = m
    let clause
    if (op === 'in') {
      const items = val.replace(/^\(|\)$/g, '').split(',').map((v) => v.replace(/^"|"$/g, ''))
      values.push(items)
      clause = `${ident(key)}::text = any($${values.length}::text[])`
    } else if (op === 'is') {
      clause = `${ident(key)} is ${val === 'null' ? 'null' : val === 'true' ? 'true' : 'false'}`
    } else if (op === 'like' || op === 'ilike') {
      values.push(val.replace(/\*/g, '%'))
      clause = `${ident(key)}::text ${op} $${values.length}`
    } else {
      values.push(val)
      clause = `${ident(key)} ${OPS[op]} $${values.length}`
    }
    clauses.push(not ? `not (${clause})` : clause)
  }
  return clauses.length ? ' where ' + clauses.join(' and ') : ''
}

function orderBy(order) {
  if (!order) return ''
  return ' order by ' + order.split(',').map((part) => {
    const [col, dir, nulls] = part.split('.')
    return `${ident(col)} ${dir === 'desc' ? 'desc' : 'asc'}${nulls === 'nullsfirst' ? ' nulls first' : nulls === 'nullslast' ? ' nulls last' : ''}`
  }).join(', ')
}

async function asRole(role, sql, values, claims = { role }) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('role', $1, true)`, [role])
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)])
    return (await tx.query(sql, values)).rows
  })
}


// ---------------------------------------------------------------- Emulasi Supabase Auth
const sessions = new Map() // access_token → { user, aal, sid }
const refreshTokens = new Map() // refresh_token → { user, aal, sid }
const b64url = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url')
const rand = () => crypto.randomUUID().replace(/-/g, '')
function userJson(u) {
  const now = new Date().toISOString()
  return {
    id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: now,
    app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [],
    factors: u.factor ? [{ id: u.factor, friendly_name: 'Authenticator', factor_type: 'totp', status: 'verified', created_at: now, updated_at: now }] : [],
    created_at: now, updated_at: now,
  }
}
function issueSession(user, aal, sid = crypto.randomUUID()) {
  const iat = Math.floor(Date.now() / 1000), exp = iat + 3600
  const amr = aal === 'aal2' ? [{ method: 'totp', timestamp: iat }, { method: 'password', timestamp: iat }] : [{ method: 'password', timestamp: iat }]
  const claims = { iss: 'http://127.0.0.1:54321/auth/v1', sub: user.id, aud: 'authenticated', exp, iat, email: user.email, role: 'authenticated', aal, amr, session_id: sid }
  const access_token = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(claims)}.${b64url('e2e-' + rand())}`
  const refresh_token = rand()
  const entry = { user, aal, sid, claims }
  sessions.set(access_token, entry); refreshTokens.set(refresh_token, entry)
  return { access_token, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token, user: userJson(user) }
}
function revokeUser(userId) {
  for (const m of [sessions, refreshTokens]) for (const [k, v] of m) if (v.user.id === userId) m.delete(k)
}
const authError = (status, error_code, msg) => [status, { code: status, error_code, msg }]
const challenges = new Map()

async function handleAuth(req, url, bearer) {
  const p = url.pathname.replace('/auth/v1', '')
  const current = sessions.get(bearer)
  if (p === '/token' && req.method === 'POST') {
    const body = await readBody(req)
    if (url.searchParams.get('grant_type') === 'password') {
      const user = USERS.find((u) => u.email === String(body.email ?? '').toLowerCase())
      if (!user || body.password !== E2E_PASSWORD) return authError(400, 'invalid_credentials', 'Invalid login credentials')
      return [200, issueSession(user, 'aal1')]
    }
    if (url.searchParams.get('grant_type') === 'refresh_token') {
      const prev = refreshTokens.get(body.refresh_token)
      if (!prev) return authError(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found')
      refreshTokens.delete(body.refresh_token)
      return [200, issueSession(prev.user, prev.aal, prev.sid)]
    }
    return authError(400, 'unsupported_grant_type', 'unsupported grant type')
  }
  if (p === '/user' && req.method === 'GET') {
    if (!current) return authError(403, 'session_not_found', 'Session from session_id claim in JWT does not exist')
    return [200, userJson(current.user)]
  }
  if (p === '/logout' && req.method === 'POST') {
    if (current) {
      if (url.searchParams.get('scope') === 'local') { for (const m of [sessions, refreshTokens]) for (const [k, v] of m) if (v.sid === current.sid) m.delete(k) }
      else revokeUser(current.user.id)
    }
    return [204, undefined]
  }
  const ch = p.match(/^\/factors\/([0-9a-f-]+)\/(challenge|verify)$/)
  if (ch && req.method === 'POST') {
    if (!current || current.user.factor !== ch[1]) return authError(404, 'mfa_factor_not_found', 'Factor not found')
    if (ch[2] === 'challenge') {
      const id = crypto.randomUUID(); challenges.set(id, ch[1])
      return [200, { id, type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 }]
    }
    const body = await readBody(req)
    if (challenges.get(body.challenge_id) !== ch[1]) return authError(422, 'mfa_challenge_expired', 'Challenge not found')
    challenges.delete(body.challenge_id)
    if (body.code !== E2E_TOTP) return authError(422, 'mfa_verification_failed', 'Invalid TOTP code entered')
    return [200, issueSession(current.user, 'aal2', current.sid)]
  }
  return authError(404, 'not_found', 'tidak didukung oleh gateway E2E: ' + req.method + ' ' + p)
}

// ---------------------------------------------------------------- Emulasi Storage (in-memory)
const objects = new Map() // `${bucket}/${path}` → { bytes, type, created }
async function readRaw(req) { const c = []; for await (const x of req) c.push(x); return Buffer.concat(c) }
async function handleStorage(req, url, role) {
  const p = decodeURIComponent(url.pathname.replace('/storage/v1', ''))
  let m
  if ((m = p.match(/^\/object\/(?:public|sign)\/(.+)$/)) && req.method === 'GET') {
    const o = objects.get(m[1]); return o ? ['raw', o] : [404, { statusCode: '404', error: 'not_found', message: 'Object not found' }]
  }
  if ((m = p.match(/^\/object\/sign\/(.+)$/)) && req.method === 'POST') {
    if (role === 'anon') return [403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' }]
    if (!objects.has(m[1])) return [404, { statusCode: '404', error: 'not_found', message: 'Object not found' }]
    return [200, { signedURL: `/object/sign/${m[1]}?token=e2e` }]
  }
  if ((m = p.match(/^\/object\/list\/([^/]+)$/)) && req.method === 'POST') {
    const body = await readBody(req)
    const prefix = body.prefix ? body.prefix.replace(/\/?$/, '/') : ''
    const items = [...objects].filter(([k]) => k.startsWith(m[1] + '/' + prefix)).map(([k, o]) => ({
      name: k.slice(m[1].length + 1 + prefix.length), id: k, created_at: o.created, updated_at: o.created, last_accessed_at: o.created,
      metadata: { size: o.bytes.length, mimetype: o.type },
    }))
    return [200, items.slice(body.offset ?? 0, (body.offset ?? 0) + (body.limit ?? 100))]
  }
  if ((m = p.match(/^\/object\/([^/]+)$/)) && req.method === 'DELETE') {
    if (role === 'anon') return [403, { statusCode: '403', error: 'Unauthorized', message: 'denied' }]
    const body = await readBody(req)
    const removed = (body.prefixes ?? []).filter((n) => objects.delete(m[1] + '/' + n)).map((name) => ({ name, bucket_id: m[1] }))
    return [200, removed]
  }
  if ((m = p.match(/^\/object\/([^/]+\/.+)$/)) && (req.method === 'POST' || req.method === 'PUT')) {
    if (role === 'anon') return [403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' }]
    if (req.method === 'POST' && objects.has(m[1]) && req.headers['x-upsert'] !== 'true') return [400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' }]
    let bytes = await readRaw(req), type = req.headers['content-type'] || 'application/octet-stream'
    const boundary = type.startsWith('multipart/form-data') ? type.split('boundary=')[1]?.trim() : undefined
    if (boundary) {
      // FormData (browser): ambil bagian berkas (bagian dengan Content-Type) dari multipart.
      const text = bytes.toString('latin1')
      const part = text.split('--' + boundary).find((x) => /content-type:/i.test(x) && /filename=/i.test(x)) ?? ''
      type = part.match(/content-type:\s*([^\r\n]+)/i)?.[1] ?? 'application/octet-stream'
      const start = part.indexOf('\r\n\r\n') + 4
      bytes = Buffer.from(part.slice(start, part.lastIndexOf('\r\n')), 'latin1')
    }
    objects.set(m[1], { bytes, type, created: new Date().toISOString() })
    return [200, { Key: m[1], Id: crypto.randomUUID() }]
  }
  return [404, { statusCode: '404', error: 'not_found', message: 'tidak didukung oleh gateway E2E: ' + req.method + ' ' + p }]
}


// ---------------------------------------------------------------- Emulasi Realtime (Phoenix WS, vsn 2.0.0)
// Cukup untuk realtime-js: join channel (postgres_changes), heartbeat, dan siaran perubahan
// tabel setelah tulis lewat REST. Tanpa dependensi: handshake & frame WebSocket ditulis manual.
const rtSubs = new Set() // { sock, topic, joinRef, bindings: [{ id, table, event }] }
let rtBindingId = 1
function wsSend(sock, msg) {
  const data = Buffer.from(JSON.stringify(msg))
  const head = data.length < 126 ? Buffer.from([0x81, data.length])
    : data.length < 65536 ? Buffer.from([0x81, 126, data.length >> 8, data.length & 255])
    : Buffer.concat([Buffer.from([0x81, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(data.length)); return b })()])
  if (!sock.destroyed) sock.write(Buffer.concat([head, data]))
}
function rtNotify(table, type) {
  for (const sub of rtSubs) {
    const ids = sub.bindings.filter((b) => b.table === table && (b.event === '*' || b.event === type)).map((b) => b.id)
    if (ids.length) wsSend(sub.sock, [null, null, sub.topic, 'postgres_changes', { ids, data: { type, schema: 'public', table, commit_timestamp: new Date().toISOString(), columns: [], record: {}, old_record: {}, errors: null } }])
  }
}
function rtHandle(sock, msg) {
  const [joinRef, ref, topic, event, payload] = msg
  if (topic === 'phoenix' && event === 'heartbeat') return wsSend(sock, [null, ref, 'phoenix', 'phx_reply', { status: 'ok', response: {} }])
  if (event === 'phx_join') {
    const bindings = (payload?.config?.postgres_changes ?? []).map((b) => ({ ...b, id: rtBindingId++ }))
    rtSubs.add({ sock, topic, joinRef, bindings })
    return wsSend(sock, [joinRef, ref, topic, 'phx_reply', { status: 'ok', response: { postgres_changes: bindings } }])
  }
  if (event === 'phx_leave') {
    for (const sub of rtSubs) if (sub.sock === sock && sub.topic === topic) rtSubs.delete(sub)
    return wsSend(sock, [joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }])
  }
  if (ref) wsSend(sock, [joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }])
}
function rtUpgrade(req, sock) {
  if (!req.url.startsWith('/realtime/v1/websocket')) return sock.destroy()
  const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`)
  let buf = Buffer.alloc(0)
  sock.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk])
    while (buf.length >= 2) {
      const opcode = buf[0] & 0x0f, masked = buf[1] & 0x80
      let len = buf[1] & 0x7f, off = 2
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4 }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10 }
      const mask = masked ? buf.subarray(off, off + 4) : null
      if (masked) off += 4
      if (buf.length < off + len) return
      const data = Buffer.from(buf.subarray(off, off + len))
      if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4]
      buf = buf.subarray(off + len)
      if (opcode === 8) { sock.end(Buffer.from([0x88, 0])); break }
      if (opcode === 9) { sock.write(Buffer.concat([Buffer.from([0x8a, data.length]), data])); continue }
      if (opcode === 1) { try { rtHandle(sock, JSON.parse(data.toString('utf8'))) } catch { /* pesan tak dikenal diabaikan */ } }
    }
  })
  const drop = () => { for (const sub of rtSubs) if (sub.sock === sock) rtSubs.delete(sub) }
  sock.on('close', drop); sock.on('error', drop)
}

function pgError(err) {
  const msg = err.message || String(err)
  const code = err.code || (msg.match(/permission denied/i) ? '42501' : 'P0001')
  return { status: err.status || (code === '42501' ? 401 : 400), body: { code, message: msg, details: err.detail ?? null, hint: null } }
}

async function readBody(req) {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const raw = Buffer.concat(chunks).toString('utf8')
  return raw ? JSON.parse(raw) : {}
}

const server = http.createServer(async (req, res) => {
  const cors = {
    'access-control-allow-origin': req.headers.origin || '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS,HEAD',
    'access-control-expose-headers': 'content-range',
  }
  const send = (status, body, extra = {}) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...cors, ...extra })
    res.end(body === undefined ? '' : JSON.stringify(body))
  }
  if (req.method === 'OPTIONS') return send(204)
  const url = new URL(req.url, 'http://x')
  const auth = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const session = sessions.get(auth)
  const role = auth === SERVICE_KEY || req.headers.apikey === SERVICE_KEY ? 'service_role' : session ? 'authenticated' : 'anon'
  const claims = session ? session.claims : { role }
  try {
    if (url.pathname.startsWith('/auth/v1/')) {
      const [status, body] = await handleAuth(req, url, auth)
      return send(status, body)
    }
    if (url.pathname.startsWith('/storage/v1/')) {
      const [status, body] = await handleStorage(req, url, role)
      if (status === 'raw') { res.writeHead(200, { 'content-type': body.type, ...cors }); return res.end(body.bytes) }
      return send(status, body)
    }
    // Token berformat JWT yang tidak dikenal (kedaluwarsa/dicabut) ditolak seperti PostgREST.
    if (!session && role === 'anon' && auth.split('.').length === 3) return send(401, { code: 'PGRST301', message: 'JWT expired', details: null, hint: null })
    const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)
    if (rpc) {
      const fn = rpc[1]
      const args = req.method === 'POST' ? await readBody(req) : Object.fromEntries(url.searchParams)
      const meta = (await db.query(`select p.proretset from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1`, [fn])).rows[0]
      if (!meta) return send(404, { code: 'PGRST202', message: 'function not found: ' + fn })
      const values = []
      const named = Object.entries(args).map(([k, v]) => {
        values.push(v !== null && typeof v === 'object' ? JSON.stringify(v) : v)
        return `${ident(k)} => $${values.length}`
      }).join(', ')
      if (meta.proretset) {
        const rows = await asRole(role, `select * from public.${ident(fn)}(${named})`, values, claims)
        return send(200, rows)
      }
      const rows = await asRole(role, `select public.${ident(fn)}(${named}) as r`, values, claims)
      return send(200, rows[0]?.r ?? null)
    }
    const tbl = url.pathname.match(/^\/rest\/v1\/([a-z_]+)$/)
    if (tbl) {
      const T = `public.${ident(tbl[1])}`
      const prefer = String(req.headers.prefer || '')
      const wantObject = (req.headers.accept || '').includes('vnd.pgrst.object')
      const select = url.searchParams.get('select') || '*'
      const cols = select === '*' ? '*' : select.split(',').map((c) => ident(c.trim())).join(', ')
      const reply = (status, rows, extra = {}) => {
        if (wantObject) {
          if (rows.length !== 1) return send(406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${rows.length} rows`, hint: null })
          return send(status, rows[0], extra)
        }
        return send(status, rows, extra)
      }
      if (req.method === 'GET' || req.method === 'HEAD') {
        const values = []
        const where = buildWhere(url.searchParams, values)
        const limit = url.searchParams.get('limit'), offset = url.searchParams.get('offset')
        const sql = `select ${cols} from ${T}${where}${orderBy(url.searchParams.get('order'))}${limit ? ' limit ' + Number(limit) : ''}${offset ? ' offset ' + Number(offset) : ''}`
        let total = '*'
        if (/count=(exact|planned|estimated)/.test(prefer)) total = (await asRole(role, `select count(*)::int as n from ${T}${where}`, values, claims))[0].n
        if (req.method === 'HEAD') { res.writeHead(200, { ...cors, 'content-range': `*/${total}` }); return res.end() }
        const rows = await asRole(role, sql, values, claims)
        const from = Number(offset || 0)
        return reply(200, rows, { 'content-range': rows.length ? `${from}-${from + rows.length - 1}/${total}` : `*/${total}` })
      }
      const rep = prefer.includes('return=representation')
      const returning = rep ? ` returning ${cols}` : ''
      if (req.method === 'POST') {
        const body = await readBody(req)
        const list = Array.isArray(body) ? body : [body]
        const keys = [...new Set(list.flatMap((r) => Object.keys(r)))]
        const colList = keys.map(ident).join(', ')
        let sql = keys.length
          ? `insert into ${T} (${colList}) select ${colList} from jsonb_populate_recordset(null::${T}, $1::jsonb)`
          : `insert into ${T} default values`
        const onConflict = url.searchParams.get('on_conflict')
        if (onConflict || /resolution=(merge|ignore)-duplicates/.test(prefer)) {
          const target = (onConflict ?? 'id').split(',').map((c) => c.trim())
          const updates = keys.filter((k) => !target.includes(k))
          sql += ` on conflict (${target.map(ident).join(', ')}) ` + (prefer.includes('ignore-duplicates') || !updates.length ? 'do nothing' : 'do update set ' + updates.map((k) => `${ident(k)} = excluded.${ident(k)}`).join(', '))
        }
        const rows = await asRole(role, sql + returning, keys.length ? [JSON.stringify(list)] : [], claims)
        rtNotify(tbl[1], 'INSERT')
        return rep ? reply(201, rows) : send(201)
      }
      if (req.method === 'PATCH') {
        const body = await readBody(req)
        const values = [JSON.stringify(body)]
        const sets = Object.keys(body).map((k) => `${ident(k)} = (select ${ident(k)} from jsonb_populate_record(null::${T}, $1::jsonb))`).join(', ')
        const rows = await asRole(role, `update ${T} set ${sets}${buildWhere(url.searchParams, values)}${returning}`, values, claims)
        rtNotify(tbl[1], 'UPDATE')
        return rep ? reply(200, rows) : send(204)
      }
      if (req.method === 'DELETE') {
        const values = []
        const rows = await asRole(role, `delete from ${T}${buildWhere(url.searchParams, values)}${returning}`, values, claims)
        rtNotify(tbl[1], 'DELETE')
        return rep ? reply(200, rows) : send(204)
      }
    }
    return send(404, { code: 'PGRST000', message: 'tidak didukung oleh gateway E2E: ' + req.method + ' ' + url.pathname })
  } catch (err) {
    const e = pgError(err)
    // Escape JSON: path & pesan galat berasal dari request, jangan sampai menyisipkan baris log.
    console.log('[gateway] error', JSON.stringify({ method: req.method, path: url.pathname + url.search, message: e.body.message }))
    return send(e.status, e.body)
  }
})

// Endpoint inspeksi hanya untuk test runner (bukan bagian aplikasi).
const inspector = http.createServer(async (req, res) => {
  const body = await readBody(req)
  try {
    const rows = (await db.query(body.sql, body.params || [])).rows
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(rows))
  } catch (e) { res.writeHead(400); res.end(JSON.stringify({ error: e.message })) }
})

server.on('upgrade', rtUpgrade)
server.listen(54321, '127.0.0.1', () => console.log('[gateway] PostgREST-lite di http://127.0.0.1:54321'))
inspector.listen(54329, '127.0.0.1', () => console.log('[gateway] inspector di http://127.0.0.1:54329'))

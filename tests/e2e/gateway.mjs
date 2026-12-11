// Gateway mirip PostgREST di atas PGlite (migration repo yang sama persis) untuk uji E2E
// lokal & CI tanpa Supabase/Docker. Hanya untuk pengujian — tidak pernah dideploy.
// Hanya mendukung subset query yang dipakai aplikasi. Peran: kunci service → service_role, lainnya → anon.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SERVICE_KEY = process.env.E2E_SERVICE_KEY ?? 'e2e-service-key'

const db = new PGlite()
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

async function asRole(role, sql, values) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('role', $1, true)`, [role])
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ role })])
    return (await tx.query(sql, values)).rows
  })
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
  const role = auth === SERVICE_KEY || req.headers.apikey === SERVICE_KEY ? 'service_role' : 'anon'
  try {
    if (url.pathname.startsWith('/auth/v1/')) return send(401, { code: 401, msg: 'no session (e2e gateway)' })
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
        const rows = await asRole(role, `select * from public.${ident(fn)}(${named})`, values)
        return send(200, rows)
      }
      const rows = await asRole(role, `select public.${ident(fn)}(${named}) as r`, values)
      return send(200, rows[0]?.r ?? null)
    }
    const tbl = url.pathname.match(/^\/rest\/v1\/([a-z_]+)$/)
    if (tbl && (req.method === 'GET' || req.method === 'HEAD')) {
      const values = []
      const select = url.searchParams.get('select') || '*'
      const cols = select === '*' ? '*' : select.split(',').map((c) => ident(c.trim())).join(', ')
      const limit = url.searchParams.get('limit')
      const sql = `select ${cols} from public.${ident(tbl[1])}${buildWhere(url.searchParams, values)}${orderBy(url.searchParams.get('order'))}${limit ? ' limit ' + Number(limit) : ''}`
      const rows = await asRole(role, sql, values)
      if ((req.headers.accept || '').includes('vnd.pgrst.object')) {
        if (rows.length !== 1) return send(406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${rows.length} rows`, hint: null })
        return send(200, rows[0])
      }
      return send(200, rows, { 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}` })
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

server.listen(54321, '127.0.0.1', () => console.log('[gateway] PostgREST-lite di http://127.0.0.1:54321'))
inspector.listen(54329, '127.0.0.1', () => console.log('[gateway] inspector di http://127.0.0.1:54329'))

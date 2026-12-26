/**
 * A small made-up database server for the page tests.
 *
 * It answers the way Supabase does, from rows.mjs, and lives in memory on this
 * computer. Each test gets its own copy of the rows (a "world", carried in the
 * sign-in token), so tests that change something can run side by side.
 *
 *   POST /__test/world {world, off}   start a world, with these widgets off
 *   GET  /__test/world?world=x        every row in it, to compare
 */
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { DB_PORT } from '../env.mjs'
import { IDS, madeUpRows } from './rows.mjs'
import { filterRows, shape, sortRows } from './select.mjs'
import { sessionFor, readToken } from './session.mjs'

const worlds = new Map()
function worldOf(name = 'shared') {
  if (!worlds.has(name)) worlds.set(name, madeUpRows())
  return worlds.get(name)
}

/** What the site's database functions answer. One not listed answers null. */
const FUNCTIONS = {
  get_class_occurrences: () => [],
  shop_item_sales_counts: () => [],
  bank_used_for_class: () => [],
}

const KEYS = { site_widgets: ['widget_id'], student_wallets: ['user_id'] }

function write(db, table, req, params, body) {
  const rows = (db[table] ??= [])
  if (req.method === 'POST') {
    const merge = /resolution=merge-duplicates/.test(req.headers.prefer ?? '')
    const keys = params.get('on_conflict')?.split(',') ?? KEYS[table] ?? ['id']
    return [body].flat().map(values => {
      const old = merge && rows.find(r => keys.every(k => values[k] !== undefined && r[k] === values[k]))
      if (old) return Object.assign(old, values)
      const row = { ...(KEYS[table] ? {} : { id: randomUUID(), created_at: new Date().toISOString() }), ...values }
      rows.push(row)
      return row
    })
  }
  const hit = filterRows(rows, params)
  if (req.method === 'PATCH') return hit.map(row => Object.assign(row, body))
  db[table] = rows.filter(r => !hit.includes(r))
  return hit
}

function rest(req, url, body, token) {
  const db = worldOf(token?.world)
  const name = url.pathname.slice('/rest/v1/'.length)
  if (name.startsWith('rpc/')) return { status: 200, body: FUNCTIONS[name.slice(4)]?.(body, db) ?? null }

  const params = url.searchParams
  const changed = req.method === 'GET' || req.method === 'HEAD' ? null : write(db, name, req, params, body)
  if (changed && !/return=representation/.test(req.headers.prefer ?? '')) return { status: 204 }

  const nested = [...params].filter(([k]) => k.includes('.'))
  const found = sortRows(changed ?? filterRows(db[name] ?? [], params), params.get('order'))
    .map(row => shape(db, name, row, params.get('select'), nested)).filter(Boolean)
  const from = Number(params.get('offset') ?? 0)
  const page = found.slice(from, from + Number(params.get('limit') ?? 1000))
  const headers = { 'content-range': `${page.length ? `${from}-${from + page.length - 1}` : '*'}/${found.length}` }
  if (!/vnd\.pgrst\.object/.test(req.headers.accept ?? '')) return { status: 200, headers, body: page }
  if (page.length === 1) return { status: 200, headers, body: page[0] }
  return { status: 406, body: { code: 'PGRST116', message: 'not exactly one row', details: `The result contains ${page.length} rows`, hint: null } }
}

function auth(req, url, body, token) {
  const path = url.pathname.slice('/auth/v1/'.length)
  if (path === 'token') {
    const person = worldOf().profiles.find(p => p.email === body?.email)
    if (!person || body.password !== 'made-up-password') return { status: 400, body: { error: 'invalid_grant', error_description: 'Invalid login credentials' } }
    return { status: 200, body: sessionFor(person.id, person.email, 'shared') }
  }
  if (path === 'user') {
    if (!token) return { status: 401, body: { code: 401, msg: 'not signed in' } }
    return { status: 200, body: sessionFor(token.sub, token.email, token.world).user }
  }
  return { status: 200, body: {} }
}

function testControls(req, url, body) {
  if (req.method === 'GET') return { status: 200, body: worldOf(url.searchParams.get('world')) }
  const rows = madeUpRows()
  rows.site_widgets = (body.off ?? []).map(widget_id => ({ widget_id, enabled: false }))
  worlds.set(body.world, rows)
  return { status: 200, body: IDS }
}

function answer(req, url, body) {
  const token = readToken(req.headers.authorization)
  if (url.pathname === '/__test/world') return testControls(req, url, body)
  if (url.pathname.startsWith('/rest/v1/')) return rest(req, url, body, token)
  if (url.pathname.startsWith('/auth/v1/')) return auth(req, url, body, token)
  if (url.pathname.startsWith('/storage/v1/object/list/')) return { status: 200, body: [] }
  return { status: 404, body: { message: 'not in the made-up database' } }
}

export function start(port = DB_PORT) {
  const server = createServer(async (req, res) => {
    const cors = {
      'access-control-allow-origin': req.headers.origin ?? '*',
      'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': 'GET,HEAD,POST,PATCH,PUT,DELETE',
      'access-control-expose-headers': 'content-range',
    }
    if (req.method === 'OPTIONS') { res.writeHead(204, cors).end(); return }
    let text = ''
    for await (const chunk of req) text += chunk
    let out
    try {
      const body = /json/.test(req.headers['content-type'] ?? '') && text ? JSON.parse(text) : text
      out = answer(req, new URL(req.url, 'http://localhost'), body)
    } catch (err) {
      console.error('[made-up database]', req.method, req.url, err)
      out = { status: 500, body: { message: String(err?.message ?? err) } }
    }
    res.writeHead(out.status, { 'content-type': 'application/json', ...cors, ...out.headers })
    res.end(out.status === 204 || req.method === 'HEAD' ? undefined : JSON.stringify(out.body ?? null))
  })
  // This computer only: nothing outside it can reach the made-up database.
  return new Promise(done => server.listen(port, '127.0.0.1', () => done(server)))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await start()
  console.log(`made-up database on ${DB_PORT}`)
}

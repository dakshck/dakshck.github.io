import {createHash, randomBytes, timingSafeEqual} from 'node:crypto'
import {digest, render, pathFor} from './writing.mjs'

const hash = s => createHash('sha256').update(s).digest()
const safeEqual = (a,b) => timingSafeEqual(hash(a),hash(b))
const nonce = () => randomBytes(32).toString('hex')
const lifetime = 8 * 3600
const sessionName = '__Host-dakshck'
const cookie = token => sessionName+'='+token+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(token?lifetime:0)
const metadata = 'slug,kind,title,excerpt,minutes,category,published,updated'
export const defaultSetup = {
  software:'Helium\nBrave\nGyotaku\nHandy\nWSL\nVS Code',
  gear:'HP Pavilion Gaming 15\nIntel Core i5-9300H · GTX 1050 · 8 GB RAM',
  updated:0
}

function lines(text) {
  if (typeof text!=='string' || text.length>3000) throw new Problem(400,'Keep each list under 3,000 characters.')
  const items=text.split('\n').map(line=>line.trim()).filter(Boolean)
  if (items.length>24 || items.some(line=>line.length>120)) {
    throw new Problem(400,'Use up to 24 lines per list and 120 characters per line.')
  }
  return items.join('\n')
}

export class Problem extends Error {
  constructor(code,message) { super(message); this.code=code }
}

export function storage(db) {
  const run = (sql,...args) => db.execute({sql,args})
  const first = async (...args) => (await run(...args)).rows[0]
  let initialization
  async function init() {
    initialization ??= db.batch([
      `CREATE TABLE IF NOT EXISTS portfolio_entries (
        slug TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
        excerpt TEXT NOT NULL, minutes INTEGER NOT NULL, category TEXT NOT NULL,
        published INTEGER, updated INTEGER NOT NULL)`,
      'CREATE TABLE IF NOT EXISTS portfolio_setup (id INTEGER PRIMARY KEY CHECK(id=1), software TEXT NOT NULL, gear TEXT NOT NULL, updated INTEGER NOT NULL)',
      'CREATE TABLE IF NOT EXISTS portfolio_sessions (id TEXT PRIMARY KEY, expires INTEGER NOT NULL)',
      'CREATE TABLE IF NOT EXISTS portfolio_limit (id TEXT PRIMARY KEY, expires INTEGER NOT NULL, attempts INTEGER NOT NULL)'
    ],'write').catch(error=>{initialization=null; throw error})
    await initialization
  }

  async function setup() {
    await init()
    return await first('SELECT software,gear,updated FROM portfolio_setup WHERE id=1') ?? defaultSetup
  }

  async function list(kind) {
    await init()
    const result = await run(`SELECT ${metadata} FROM portfolio_entries
      WHERE published IS NOT NULL AND kind=? ORDER BY published DESC`,kind)
    return result.rows.map(row=>({...row,href:pathFor(row)}))
  }
  async function entry(kind,slug) {
    await init()
    return first('SELECT * FROM portfolio_entries WHERE kind=? AND slug=? AND published IS NOT NULL',kind,slug)
  }

  async function admin(input,request,env,ip) {
    const user = env.ADMIN_USERNAME, pass = env.ADMIN_PASSWORD
    if (!user || !pass) throw new Problem(503,'Set the admin credentials in Vercel first.')
    const {action} = input
    const now = Date.now()
    const token = request.headers.get('cookie')?.split(/; */).find(s=>s.startsWith(sessionName+'='))?.split('=')[1]
    const sessionId = token => hash(JSON.stringify([token,user,pass])).toString('hex')
    if (action==='login') {
      await init()
      const client = hash(ip).toString('hex')
      const {attempts} = await first(`INSERT INTO portfolio_limit VALUES(?,?,1)
        ON CONFLICT(id) DO UPDATE SET
        attempts=CASE WHEN expires<=? THEN 1 ELSE attempts+1 END,
        expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING attempts`,
        client,now+300000,now,now)
      if (attempts>6) throw new Problem(429,'Try again in five minutes.')
      const matchUser = safeEqual(String(input.username),user)
      const matchPass = safeEqual(String(input.password),pass)
      if (!matchUser || !matchPass || typeof input.password!=='string' || typeof input.username!=='string') {
        throw new Problem(401,'Check your username and password.')
      }
      const fresh = nonce()
      await db.batch([
        {sql:'DELETE FROM portfolio_limit WHERE id=? OR expires<=?',args:[client,now]},
        {sql:'DELETE FROM portfolio_sessions WHERE expires<=?',args:[now]},
        {sql:'INSERT INTO portfolio_sessions VALUES(?,?)',args:[sessionId(fresh),now+lifetime*1000]}
      ],'write')
      return {cookie:cookie(fresh)}
    }
    if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new Problem(401,'Sign in to continue.')
    await init()
    const id = sessionId(token)
    if (action==='logout') {
      await run('DELETE FROM portfolio_sessions WHERE id=?',id)
      return {cookie:cookie('')}
    }
    if (!await first('SELECT 1 FROM portfolio_sessions WHERE id=? AND expires>?',id,now)) {
      throw new Problem(401,'Your session expired. Please sign in again.')
    }
    if (action==='save-setup') {
      const software=lines(input.software), gear=lines(input.gear)
      if (!Number.isSafeInteger(input.updated)) throw new Problem(400,'Missing version.')
      const result=await run(`INSERT INTO portfolio_setup VALUES(1,?,?,?)
        ON CONFLICT(id) DO UPDATE SET software=excluded.software,gear=excluded.gear,updated=excluded.updated
        WHERE portfolio_setup.updated=?`,software,gear,now,input.updated)
      if (!result.rowsAffected) throw new Problem(409,'Your setup changed in another tab. Reload before saving.')
      return {setup:{software,gear,updated:now}}
    }
    if (action==='library') {
      return {setup:await setup(),entries:(await run(`SELECT ${metadata} FROM portfolio_entries ORDER BY updated DESC`)).rows}
    }
    if (action==='get') {
      const row = await first('SELECT * FROM portfolio_entries WHERE slug=?',input.slug)
      if (!row) throw new Problem(404,'Entry not found.')
      return {entry:row}
    }
    if (!['publish','unpublish'].includes(action)) throw new Problem(400,'Unknown action.')
    const {kind,category,slug,updated} = input
    if (slug && (typeof slug!=='string' || !Number.isSafeInteger(updated))) throw new Problem(400,'Missing version.')
    const conflict = new Problem(409,'This entry changed in another tab. Reopen it before saving.')
    if (action==='unpublish') {
      if (!slug) throw new Problem(400,'Select an entry first.')
      const changed = await run('UPDATE portfolio_entries SET published=NULL,updated=? WHERE slug=? AND updated=?',now,slug,updated)
      if (!changed.rowsAffected) throw conflict
      return {}
    }
    const title = typeof input.title==='string'?input.title.replace(/\s+/g,' ').trim():''
    const body = typeof input.body==='string'?input.body.trim():''
    if (!title || !body || title.length>140 || body.length>60000 || !['read','project'].includes(kind)) {
      throw new Problem(400,'Enter a title and some text.')
    }
    const tag = kind==='read'?'':['CLI & systems','Web','Other'].includes(category)?category:'Other'
    const {minutes,excerpt} = digest(render(body))
    const values = [title,body,excerpt,minutes,tag,now,now]
    let key = slug
    if (slug) {
      const changed = await run(`UPDATE portfolio_entries SET title=?,body=?,excerpt=?,minutes=?,category=?,
        published=COALESCE(published,?),updated=? WHERE slug=? AND kind=? AND updated=?`,...values,slug,kind,updated)
      if (!changed.rowsAffected) throw conflict
    } else {
      const prefix = title.normalize('NFKD').toLowerCase().slice(0,70).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
      key = (prefix || kind)+'-'+nonce().slice(0,8)
      await run('INSERT INTO portfolio_entries (slug,kind,title,body,excerpt,minutes,category,published,updated) VALUES (?,?,?,?,?,?,?,?,?)',
        key,kind,...values)
    }
    return {slug:key,href:pathFor({slug:key,kind}),updated:now}
  }
  return {list,entry,admin,setup}
}

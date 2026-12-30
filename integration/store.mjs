import {createHash, randomBytes, timingSafeEqual} from 'node:crypto'
import {digest, render, pathFor} from './writing.mjs'
import {originalProjects} from './projects.mjs'

const hash = s => createHash('sha256').update(s).digest()
const safeEqual = (a,b) => timingSafeEqual(hash(a),hash(b))
const nonce = () => randomBytes(32).toString('hex')
const lifetime = 8 * 3600
const sessionName = '__Host-dakshck'
const cookie = token => sessionName+'='+token+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(token?lifetime:0)
const metadata = 'slug,kind,title,excerpt,minutes,category,published,updated'
import defaultSetup from '../content/setup.json' with {type:'json'}
import defaultGames from '../content/games.json' with {type:'json'}
export {defaultSetup,defaultGames}

function gameList(items) {
  if (!Array.isArray(items) || items.length>80) throw new Problem(400,'Use up to 80 games.')
  return items.map(item=>{
    if (!item || !['Playing','Finished','Paused'].includes(item.status)) throw new Problem(400,'Choose a game status.')
    const game={status:item.status}
    for (const [field,limit] of Object.entries({title:140,studio:120,genre:120,short:140,description:600,url:2048,cover:2048})) {
      const value=item[field] ?? ''
      if (typeof value!=='string' || value.length>limit) throw new Problem(400,'Check the '+field+' for this game.')
      game[field]=value.trim()
    }
    if (!game.title) throw new Problem(400,'Give each game a title.')
    for (const value of [game.url,game.cover].filter(Boolean)) {
      if (URL.parse(value)?.protocol!=='https:') throw new Problem(400,'Use a full HTTPS link for the website and cover.')
    }
    return game
  })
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
  async function initialize() {
    const projects=await originalProjects()
    // Insert the originals and record the import in one transaction. A deleted
    // or unpublished project must stay that way across cold starts and deploys.
    await db.batch([
      `CREATE TABLE IF NOT EXISTS portfolio_entries (
        slug TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
        excerpt TEXT NOT NULL, minutes INTEGER NOT NULL, category TEXT NOT NULL,
        published INTEGER, updated INTEGER NOT NULL)`,
      'CREATE TABLE IF NOT EXISTS portfolio_setup (id INTEGER PRIMARY KEY CHECK(id=1), software TEXT NOT NULL, gear TEXT NOT NULL, updated INTEGER NOT NULL)',
      'CREATE TABLE IF NOT EXISTS portfolio_games (id INTEGER PRIMARY KEY CHECK(id=1), items TEXT NOT NULL, updated INTEGER NOT NULL)',
      'CREATE TABLE IF NOT EXISTS portfolio_sessions (id TEXT PRIMARY KEY, expires INTEGER NOT NULL)',
      'CREATE TABLE IF NOT EXISTS portfolio_limit (id TEXT PRIMARY KEY, expires INTEGER NOT NULL, attempts INTEGER NOT NULL)',
      'CREATE TABLE IF NOT EXISTS portfolio_migrations (name TEXT PRIMARY KEY)',
      ...projects.map(p=>({
        sql:`INSERT OR IGNORE INTO portfolio_entries (slug,kind,title,body,excerpt,minutes,category,published,updated)
             SELECT ?,?,?,?,?,?,?,?,? WHERE NOT EXISTS
             (SELECT 1 FROM portfolio_migrations WHERE name='markdown-projects-v1')`,
        args:[p.slug,p.kind,p.title,p.body,p.excerpt,p.minutes,p.category,p.published,p.updated]
      })),
      "INSERT OR IGNORE INTO portfolio_migrations VALUES ('markdown-projects-v1')",
      // Refresh only originals that still carry their import timestamp.
      ...projects.map(p=>({
        sql:`UPDATE portfolio_entries SET body=?,excerpt=?,minutes=?,updated=?
             WHERE slug=? AND kind='project' AND updated=? AND NOT EXISTS
             (SELECT 1 FROM portfolio_migrations WHERE name='project-reading-v2')`,
        args:[p.body,p.excerpt,p.minutes,Date.now(),p.slug,p.updated]
      })),
      "INSERT OR IGNORE INTO portfolio_migrations VALUES ('project-reading-v2')"
    ],'write')
    // Only derived preview text changes; published Markdown and edit versions stay intact.
    if (!await first("SELECT name FROM portfolio_migrations WHERE name='project-excerpts-v3'")) {
      const {rows}=await run("SELECT slug,body,excerpt FROM portfolio_entries WHERE kind='project'")
      await db.batch([
        ...rows.map(row=>({
          sql:'UPDATE portfolio_entries SET excerpt=? WHERE slug=? AND body=? AND excerpt=?',
          args:[digest(render(row.body)).excerpt,row.slug,row.body,row.excerpt]
        })),
        "INSERT OR IGNORE INTO portfolio_migrations VALUES ('project-excerpts-v3')"
      ],'write')
    }
  }
  function init() {
    initialization ??= initialize().catch(error=>{initialization=null;throw error})
    return initialization
  }

  async function setup() {
    await init()
    return await first('SELECT software,gear,updated FROM portfolio_setup WHERE id=1') ?? defaultSetup
  }

  async function list(kind) {
    await init()
    const result = await run(`SELECT ${metadata} FROM portfolio_entries
      WHERE published IS NOT NULL AND kind=? ORDER BY published DESC, rowid`,kind)
    return result.rows.map(row=>({...row,href:pathFor(row)}))
  }
  async function games() {
    await init()
    const row=await first('SELECT items,updated FROM portfolio_games WHERE id=1')
    return row?{items:JSON.parse(row.items),updated:row.updated}:defaultGames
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
      const [personal,collection,entries]=await Promise.all([setup(),games(),run(`SELECT ${metadata} FROM portfolio_entries ORDER BY updated DESC`)])
      return {setup:personal,games:collection,entries:entries.rows}
    }
    if (action==='save-games') {
      if (!Number.isSafeInteger(input.updated)) throw new Problem(400,'Missing game library version.')
      const items=gameList(input.items),updated=Math.max(now,input.updated+1)
      const result=await run(`INSERT INTO portfolio_games VALUES (1,?,?)
        ON CONFLICT(id) DO UPDATE SET items=excluded.items,updated=excluded.updated WHERE portfolio_games.updated=?`,
        JSON.stringify(items),updated,input.updated)
      if (!result.rowsAffected) throw new Problem(409,'Games changed in another tab. Reload before saving.')
      return {games:{items,updated}}
    }
    if (action==='get') {
      const row = await first('SELECT * FROM portfolio_entries WHERE slug=?',input.slug)
      if (!row) throw new Problem(404,'Entry not found.')
      return {entry:row}
    }
    if (!['publish','unpublish','delete'].includes(action)) throw new Problem(400,'Unknown action.')
    const {kind,category,slug,updated} = input
    if (slug && (typeof slug!=='string' || !Number.isSafeInteger(updated))) throw new Problem(400,'Missing version.')
    const conflict = new Problem(409,'This entry changed in another tab. Reopen it before saving.')
    if (action==='delete' || action==='unpublish') {
      if (!slug) throw new Problem(400,'Select an entry first.')
      const changed = action==='delete'
        ? await run('DELETE FROM portfolio_entries WHERE slug=? AND updated=?',slug,updated)
        : await run('UPDATE portfolio_entries SET published=NULL,updated=? WHERE slug=? AND updated=?',Math.max(now,updated+1),slug,updated)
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
    const version=slug?Math.max(now,updated+1):now
    const values = [title,body,excerpt,minutes,tag,now,version]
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
    return {slug:key,href:pathFor({slug:key,kind}),updated:version}
  }
  return {list,entry,admin,setup,games}
}

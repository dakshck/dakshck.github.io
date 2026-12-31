import {ipAddress} from '@vercel/functions'
import {createClient} from '@libsql/client/web'
import {storage,Problem,defaultSetup,defaultGames} from './store.mjs'
import {origin,page} from './writing.mjs'
import {originalProjects,projectIndex,projectSummaries} from './projects.mjs'
import {homePage,readsIndex} from './collections.mjs'

const privateHeaders = {'Cache-Control':'private, no-store','X-Robots-Tag':'noindex'}
const json = (body,status=200,headers={}) => Response.json(body,{status,headers:{...privateHeaders,...headers}})
let database
function remoteStore() {
  const {TURSO_DATABASE_URL:url,TURSO_AUTH_TOKEN:authToken} = process.env
  if (!url || !authToken) return null
  database ??= storage(createClient({url,authToken}))
  return database
}

async function readInput(request,url) {
  if (request.headers.get('origin')!==url.origin ||
      request.headers.get('content-type')?.split(';')[0]!=='application/json') {
    throw new Problem(403,'Use the sign-in page on this site.')
  }
  let size=0
  const parts=[]
  for await (const chunk of request.body || []) {
    size+=chunk.byteLength
    if (size>400000) throw new Problem(413,'Text is too long.')
    parts.push(chunk)
  }
  try {
    const data=JSON.parse(Buffer.concat(parts).toString('utf8'))
    if (data && typeof data.action==='string') return data
  } catch {}
  throw new Problem(400,'Check the form and try again.')
}

async function publicPage(url,getStore,env) {
  // Support both the public pathname and the query string supplied by rewrites.
  const match=/^\/(reads|projects)\/([a-z0-9-]+)\/?$/.exec(url.pathname)
  const kind=match ? (match[1]==='reads'?'read':'project') :
    url.pathname==='/'?'home':/^\/reads\/?$/.test(url.pathname)?'read-index':
    url.pathname==='/entries.xml'?'sitemap':/^\/projects\/?$/.test(url.pathname)?'project-index':url.searchParams.get('kind')
  const slug=match?.[2] || url.searchParams.get('slug')
  const htmlHeaders={
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache',
    'X-Content-Type-Options':'nosniff',...(env.VERCEL_ENV==='preview'?{'X-Robots-Tag':'noindex'}:{})
  }
  if (kind==='home' || kind==='read-index') {
    const store=getStore()
    const [reads,projects]=await Promise.all([store?.list('read') ?? [],kind==='home'?projectSummaries(store):[]])
    const html=kind==='home'?await homePage(projects,reads):await readsIndex(reads)
    return new Response(html,{headers:htmlHeaders})
  }
  if (kind==='project-index') {
    return new Response(await projectIndex(await projectSummaries(getStore())),{headers:htmlHeaders})
  }
  if (kind==='sitemap') {
    const store=getStore()
    const items=(await Promise.all([store?.list('read') ?? [],projectSummaries(store)])).flat()
    const urls=items.map(e=>'<url><loc>'+origin()+e.href+'</loc><lastmod>'+new Date(e.updated).toISOString()+'</lastmod></url>')
    return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.join('')+'</urlset>',
      {headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'no-cache'}})
  }
  if (kind==='setup') return json(await getStore()?.setup() ?? defaultSetup)
  if (kind==='games') return json(await getStore()?.games() ?? defaultGames)
  // Older clients may still request this collection after the feed is removed.
  if (kind==='medium') return json({items:[]})
  if (!['project','read'].includes(kind)) return json({error:'Unknown collection.'},404)
  const store=getStore()
  if (!slug) return json({items:kind==='project'?await projectSummaries(store):await store?.list(kind) ?? []})
  const row=/^[a-z0-9-]{1,100}$/.test(slug) && (store?await store.entry(kind,slug):
    kind==='project' && (await originalProjects()).find(project=>project.slug===slug))
  const mediumId=kind==='read' && /^[a-z0-9-]{1,70}-([a-f0-9]{12})$/.exec(slug)?.[1]
  if (!row && mediumId) return Response.redirect('https://medium.com/p/'+mediumId,302)
  if (!row) return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found</title><link rel="icon" href="/images/daksh.png"><link rel="apple-touch-icon" href="/images/daksh.png"><script src="/preferences.js"></script><link rel="stylesheet" href="/site.css"><main class="site-shell"><div class="studio-bar"><a class="wordmark" href="/">dakshck</a><button class="icon-button theme-button" aria-label="Switch color theme"><span class="theme-disc" aria-hidden="true"></span></button></div><h1>Page not found.</h1><a href="/reads/">Back to Reads</a></main></html>'
    .replace('<a href="/reads/">Back to Reads</a>',kind==='project'?'<a href="/projects/">Back to Projects</a>':'<a href="/reads/">Back to Reads</a>'),
    {status:404,headers:{...privateHeaders,'Content-Type':'text/html; charset=utf-8'}})
  return new Response(await page(row),{headers:htmlHeaders})
}

export async function handle(request,store=remoteStore,env=process.env) {
  try {
    const getStore=typeof store==='function'?store:()=>store
    const url=new URL(request.url)
    if (request.method==='GET' || request.method==='HEAD') return await publicPage(url,getStore,env)
    if (request.method!=='POST') return json({error:'Unsupported method.'},405)
    const input=await readInput(request,url)
    const database=getStore()
    if (!database) throw new Problem(503,'Connect Turso to this deployment to enable publishing.')
    const {cookie,...result}=await database.admin(input,request,env,ipAddress(request) || 'local')
    return json(result,200,cookie?{'Set-Cookie':cookie}:{})
  } catch(error) {
    if (error instanceof Problem) return json({error:error.message},error.code)
    return json({error:'Could not reach the journal. Try again shortly.'},503)
  }
}

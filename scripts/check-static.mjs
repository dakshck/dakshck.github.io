import {readFile,readdir,stat} from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import {projectIndex,projectSummaries} from '../integration/projects.mjs'
const files=await readdir('dist',{recursive:true})
const pages=new Map()
for (const rel of files.filter(f=>f.endsWith('.html'))) {
 const route='/'+rel.replaceAll('\\','/').replace(/index\.html$/,'')
 const doc = new JSDOM(await readFile(path.join('dist',rel),'utf8')).window.document
 assert.notEqual(route,'/admin/')
 assert.equal(doc.querySelector('body [title]'),null,'Native hover label in '+route)
 assert.doesNotMatch(doc.body.textContent,/\bstudent\b/i)
 if (route==='/personal/') assert.match(doc.getElementById('my-setup').textContent,/HP Pavilion Gaming 15/)
 if(route==='/write/') {
  assert.match(doc.querySelector('meta[name=robots]').content,/noindex/)
  assert.ok(doc.getElementById('sign-in'))
  assert.ok(doc.getElementById('setup-form'))
  assert.equal(doc.querySelector('.write-footer a').textContent,'© '+new Date().getUTCFullYear()+' dakshck')
  assert.ok(doc.querySelector('footer').textContent.includes('Built in Rust'))
  assert.ok(files.some(file=>file.replaceAll('\\','/')==='write/publish.js'))
  continue
 }
 pages.set(route,doc)
}
const originals=await projectSummaries(null)
const projectUrls=new Set(originals.map(item=>item.href))
pages.set('/projects/', new JSDOM(await projectIndex(originals)).window.document)
const base = new URL(pages.get('/').querySelector('link[rel=canonical]').href).origin
const sitemap = new JSDOM(await readFile('dist/sitemap.xml','utf8'),{contentType:'text/xml'}).window.document
const locations = [...sitemap.querySelectorAll('loc')].map(el=>el.textContent)
assert.deepEqual(locations.sort(),[...pages.keys()].filter(route=>route!='/404.html').map(route=>base+route).sort())
assert.ok((await readFile('dist/robots.txt','utf8')).includes('Sitemap: '+base+'/sitemap.xml'))
let checked=0
for (const [route,doc] of pages) {
 const canonical=doc.querySelector('link[rel=canonical]')
 const schema=doc.querySelector('script[type="application/ld+json"]')
 if (route==='/404.html') {
   assert.ok(!canonical && !schema)
   assert.ok(doc.querySelector('meta[name=robots][content=noindex]'))
 } else {
   assert.equal(canonical?.href,base+route)
   assert.equal(doc.querySelector('meta[property="og:url"]')?.content,base+route)
   const graph=JSON.parse(schema.textContent)['@graph']
   const person=graph.find(item=>item['@type']==='Person')
   const page=graph.find(item=>item.url===base+route && item.author)
   assert.equal(person.name,'Daksh Chordiya')
   assert.equal(page.author['@id'],person['@id'])
   assert.equal(page.name,doc.title)
   if (route==='/about/') assert.equal(page['@type'],'ProfilePage')
   if(process.env.VERCEL_ENV==='production')assert.ok(!doc.querySelector('meta[name=robots][content=noindex]'))
 }
 assert.equal(doc.querySelectorAll('h1').length,1,route)
 assert.ok(doc.querySelector('main').textContent.trim().length>(route==='/404.html'?15:75),route)
 assert.ok(doc.querySelector('meta[name=description]')?.content)
 assert.ok(doc.querySelector('footer').textContent.includes('Built in Rust'))
 assert.deepEqual([...doc.querySelectorAll('.footer-fineprint p')].map(el=>el.textContent),['© '+new Date().getUTCFullYear()+' dakshck','Built in Rust'])
 assert.ok(!doc.querySelector('header a[href*="glintstudio.org"],footer a[href*="glintstudio.org"]'))
 for(const el of doc.querySelectorAll('a[href],img[src],script[src],link[href]')){
  const raw=el.getAttribute('href')||el.getAttribute('src')
  if(!raw||/^(https?:|mailto:|data:)/.test(raw))continue
  const u=new URL(raw,'https://example.invalid'+route)
  if(pages.has(u.pathname)){if (u.hash) assert.ok(pages.get(u.pathname).getElementById(decodeURIComponent(u.hash.slice(1))),route+' '+raw)}
  else if (!projectUrls.has(u.pathname)) assert.ok((await stat(path.join('dist',u.pathname))).isFile(),route+' '+raw)
  checked++
 }
}
const home=pages.get('/')
assert.equal(home.querySelectorAll('.activity-ring circle').length,30)
assert.ok(home.querySelector('.kicker-location summary'))
assert.ok(home.querySelector('.local-place time'))
assert.match(home.querySelector('.contact-window').textContent, /5–9 pm IST/)
assert.ok(home.title.startsWith('Daksh Chordiya'))
assert.ok(home.querySelector('meta[name=google-site-verification]')?.content)
assert.ok(['on','off'].includes(home.querySelector('#spotify-app')?.dataset.webhook))
assert.ok(!home.querySelector('.byte-bloom'))
const projects = pages.get('/projects/')
assert.ok(projects.querySelector('[data-category="Web"] a[href="/projects/glint-studio/"]'))
assert.equal(projects.querySelectorAll('#project-results article').length, originals.length)
const archive = pages.get('/projects/repos/')
const names = page => Array.from(page.querySelectorAll('.activity-name'),e=>e.textContent)
assert.deepEqual(names(home), names(archive).slice(0,3))
assert.ok(archive.querySelectorAll('.activity-row').length >= 3)
assert.ok(home.querySelector('.calendar-strip .heat-cell:last-child'))
assert.ok(home.querySelector('a[href="/projects/repos/"]'))
assert.equal(home.querySelector('#byte-decimal').value,'12')
assert.ok(home.querySelector('.journal-shelf a[href="/reads/"]'))
assert.doesNotMatch(home.body.textContent,/metadata\.st_mode|Try a Filepeek permission mask|One task in memory/)
assert.ok(home.querySelector('#calendar-app').compareDocumentPosition(home.querySelector('#byte-app'))&4)
assert.ok(home.querySelectorAll('.heat-cell').length>=1)
assert.equal(home.querySelectorAll('.game-card').length,2)
assert.equal(new URL(home.querySelector('link[rel=icon]').href, base).pathname,'/favicon.png')
assert.ok(files.some(f=>f.endsWith('.wasm')))
for (const file of files.filter(f=>/\.(?:html|js|wasm|css|json|txt)$/.test(f))){
 const bytes=await readFile(path.join('dist',file))
 for(const forbidden of ['ADMIN_PASSWORD','ADMIN_USERNAME','TURSO_DATABASE_URL','TURSO_AUTH_TOKEN','SPOTIFY_CLIENT_SECRET','SPOTIFY_REFRESH_TOKEN','GITHUB_TOKEN','SCROBBLER_WEBHOOK_SECRET','VITE_','github_pat_']) assert.ok(!bytes.includes(forbidden),file+' contains '+forbidden)
 for(const secret of [process.env.ADMIN_PASSWORD,process.env.TURSO_AUTH_TOKEN]) {
  if(secret?.length>=12)assert.ok(!bytes.includes(secret),file+' leaked publishing credentials')
 }
 const secret=process.env.SCROBBLER_WEBHOOK_SECRET
 if(secret?.length>=32)assert.ok(!bytes.includes(secret),file+' leaked webhook credentials')
}
console.log(pages.size+' prerendered pages, '+checked+' internal references, calendar, initial byte, favicon, footer and public bundle checks passed.')

assert.equal(home.querySelector('header .wordmark').textContent,'dakshck')
assert.ok(home.querySelector('#hero-socials a[href="https://dakshck.medium.com/"]'))
assert.equal(home.querySelectorAll('#hero-socials svg,.local-links svg').length,0)
assert.ok(home.querySelector('.local-links a[href="https://dakshck.medium.com/"]'))
assert.ok([...home.querySelectorAll('.desktop-nav a')].every(a=>a.textContent===a.textContent.toLowerCase()))
assert.ok(home.querySelector('#snake-stage[hidden] .snake-credit a[href="https://xevrion.dev/"]'))
for(const route of ['/', '/about/']) {
 const handle=pages.get(route).querySelector('.contact-discord')
 assert.equal(handle?.textContent,'dakshck')
 assert.equal(handle?.getAttribute('aria-label'),'dakshck on Discord')
}
for(const doc of pages.values())assert.equal(doc.querySelector('footer a[href="mailto:dakshck12@gmail.com"]')?.textContent,'Alt email')

const sayHello=pages.get('/about/').querySelector('.about-contact-links')
assert.deepEqual([...sayHello.querySelectorAll('a')].map(a=>a.getAttribute('href')),['mailto:dakshck@proton.me','https://discord.com/users/1421807554081591296'])
assert.ok(sayHello.querySelector('button[aria-label="Copy email address"]'))

import {readFile,readdir,stat} from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
const files=await readdir('dist',{recursive:true})
const pages=new Map()
for (const rel of files.filter(f=>f.endsWith('.html'))) {
 const route='/'+rel.replaceAll('\\','/').replace(/index\.html$/,'')
 pages.set(route,new JSDOM(await readFile(path.join('dist',rel),'utf8')).window.document)
}
let checked=0
for (const [route,doc] of pages) {
 assert.equal(doc.querySelectorAll('h1').length,1,route)
 assert.ok(doc.querySelector('main').textContent.trim().length>75,route)
 assert.ok(doc.querySelector('meta[name=description]')?.content)
 assert.ok(doc.querySelector('footer').textContent.includes('Built in Rust'))
 assert.deepEqual([...doc.querySelectorAll('.footer-fineprint p')].map(el=>el.textContent),['© '+new Date().getUTCFullYear()+' dakshck','Built in Rust'])
 assert.ok(!doc.querySelector('a[href*="glintstudio.org"]'))
 for(const el of doc.querySelectorAll('a[href],img[src],script[src],link[href]')){
  const raw=el.getAttribute('href')||el.getAttribute('src')
  if(!raw||/^(https?:|mailto:|data:)/.test(raw))continue
  const u=new URL(raw,'https://example.invalid'+route)
  if(pages.has(u.pathname)){if (u.hash) assert.ok(pages.get(u.pathname).getElementById(decodeURIComponent(u.hash.slice(1))),route+' '+raw)}
  else assert.ok((await stat(path.join('dist',u.pathname))).isFile(),route+' '+raw)
  checked++
 }
}
const home=pages.get('/')
assert.equal(home.querySelector('#byte-decimal').value,'12')
assert.ok(home.querySelector('.source-note').compareDocumentPosition(home.querySelector('#calendar-app'))&4)
assert.ok(home.querySelector('#calendar-app').compareDocumentPosition(home.querySelector('#byte-app'))&4)
assert.ok(home.querySelectorAll('.heat-cell').length>=1)
assert.equal(home.querySelectorAll('.game-card').length,2)
assert.equal(home.querySelector('link[rel=icon]').getAttribute('href'),'/favicon.png')
assert.ok(files.some(f=>f.endsWith('.wasm')))
for (const file of files.filter(f=>/\.(?:html|js|wasm|css|json|txt)$/.test(f))){
 const bytes=await readFile(path.join('dist',file))
 for(const forbidden of ['SPOTIFY_CLIENT_SECRET','SPOTIFY_REFRESH_TOKEN','GITHUB_TOKEN','VITE_','github_pat_']) assert.ok(!bytes.includes(forbidden),file+' contains '+forbidden)
}
console.log(pages.size+' prerendered pages, '+checked+' internal references, calendar, initial byte, favicon, footer and public bundle checks passed.')

assert.equal(home.querySelector('header .wordmark').textContent,'dakshck')
assert.equal(home.querySelectorAll('.hero-links nav a').length,4)
for(const route of ['/', '/about/']) {
 const handle=pages.get(route).querySelector('.primary-contact a[href^="mailto:"] + .contact-discord')
 assert.equal(handle?.textContent,'dakshck')
 assert.equal(handle?.getAttribute('aria-label'),'dakshck on Discord')
}
for(const doc of pages.values())assert.equal(doc.querySelector('footer a[href="mailto:dakshck12@gmail.com"]')?.textContent,'Alt email')

const sayHello=pages.get('/about/').querySelector('.about-contact-links')
assert.deepEqual([...sayHello.querySelectorAll('a')].map(a=>a.getAttribute('href')),['mailto:dakshck@proton.me','https://discord.com/users/1421807554081591296'])
assert.ok(sayHello.querySelector('button[aria-label="Copy email address"]'))

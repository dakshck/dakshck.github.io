import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {JSDOM} from 'jsdom'
import {createClient} from '@libsql/client'
import {handle} from '../integration/content.mjs'
import {storage} from '../integration/store.mjs'
import {render,digest} from '../integration/writing.mjs'

const url='https://test.invalid'

test('reads and sitemap avoid Medium requests and former imported links redirect',async t=>{
  let requests=0
  t.mock.method(globalThis,'fetch',async()=>{requests++;throw Error('Unexpected network request')})
  const get=path=>handle(new Request(url+path),null,{})
  for (const kind of ['read','medium']) {
    const response=await get('/api/content/?kind='+kind)
    assert.equal(response.status,200)
    assert.deepEqual((await response.json()).items,[])
  }
  assert.doesNotMatch(await (await get('/entries.xml')).text(),/medium|\/reads\//)
  const former=await get('/reads/26-in-retrospect-e7e8ed35d8d6/')
  assert.equal(former.status,302)
  assert.equal(former.headers.get('location'),'https://medium.com/p/e7e8ed35d8d6')
  assert.equal((await get('/reads/an-unknown-post/')).status,404)
  assert.equal(requests,0)
})

test('reading time uses rendered words',()=>{
  assert.equal(digest(render('word '.repeat(2600))).minutes,12)
})

test('project preview repair preserves Markdown, edit versions and deleted projects',async t=>{
  const client=createClient({url:'file::memory:'})
  t.after(()=>client.close())
  await storage(client).list('project')
  const body='My own project description, including the details I want someone to read before opening it.\n\n## Notes\n\nKeep my notes exactly as written.'
  await client.batch([
    {sql:'UPDATE portfolio_entries SET body=?,excerpt=?,updated=? WHERE slug=?',args:[body,'My own project…',123456,'filepeek']},
    "DELETE FROM portfolio_entries WHERE slug='glint-studio'",
    "DELETE FROM portfolio_migrations WHERE name='project-excerpts-v3'"
  ],'write')
  const db=storage(client)
  const entry=await db.entry('project','filepeek')
  assert.equal(entry.excerpt,body.split('\n')[0])
  assert.equal(entry.body,body)
  assert.equal(entry.updated,123456)
  assert.equal(await db.entry('project','glint-studio'),undefined)
  assert.equal((await storage(client).entry('project','filepeek')).excerpt,entry.excerpt)
})

test('project copy updates untouched imports once and preserves edits and deletions',async t=>{
  const client=createClient({url:'file::memory:'})
  t.after(()=>client.close())
  await storage(client).list('project')
  await client.batch([
    {sql:'UPDATE portfolio_entries SET body=?,updated=? WHERE slug=?',args:['Old default',Date.UTC(2026,11,24),'taskman']},
    {sql:'UPDATE portfolio_entries SET body=? WHERE slug=?',args:['My edited Filepeek notes','filepeek']},
    "DELETE FROM portfolio_entries WHERE slug='glint-studio'",
    "DELETE FROM portfolio_migrations WHERE name='project-reading-v2'"
  ],'write')
  const restarted=storage(client)
  const taskman=await restarted.entry('project','taskman')
  assert.match(taskman.body,/## Keeping tasks between sessions/)
  assert.equal((await restarted.entry('project','filepeek')).body,'My edited Filepeek notes')
  assert.equal(await restarted.entry('project','glint-studio'),undefined)
  assert.equal((await storage(client).entry('project','taskman')).updated,taskman.updated)
})

function app(t) {
  const client=createClient({url:'file::memory:'})
  t.after(()=>client.close())
  let db=storage(client)
  const env={ADMIN_USERNAME:'writer',ADMIN_PASSWORD:randomUUID()}
  let cookie=''
  const post=async(action,data={},origin=url)=>{
    const request=new Request(url+'/api/content/',{method:'POST',
      headers:{origin,cookie,'Content-Type':'application/json'},body:JSON.stringify({...data,action})})
    return handle(request,db,env)
  }
  const login=async()=>{
    const result=await post('login',{username:env.ADMIN_USERNAME,password:env.ADMIN_PASSWORD})
    assert.equal(result.status,200)
    assert.match(result.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Strict/)
    cookie=result.headers.get('set-cookie').split(';')[0]
  }
  const get=path=>handle(new Request(url+path),db,env)
  return {login,post,get,env,restart:()=>{db=storage(client)}}
}

test('no login, wrong origin, missing configuration or repeated failures block writes',async t=>{
  const {post,login,env}=app(t)
  assert.equal((await post('publish')).status,401)
  await login()
  assert.equal((await post('publish',{},'https://other.invalid')).status,403)
  env.ADMIN_PASSWORD=randomUUID()
  assert.equal((await post('library')).status,401)
  for (let i=0;i<6;i++) assert.equal((await post('login',{})).status,401)
  assert.equal((await post('login',{})).status,429)
  delete env.ADMIN_PASSWORD
  assert.equal((await post('login',{})).status,503)
})
for(const kind of ['read','project']) test(kind+' lifecycle, canonical HTML and sitemap',async t=>{
  const {login,post,get}=app(t)
  await login()
  const entry={kind,title:'A <small> test',body:'## A heading\n\n**One**\n\n<script>alert(1)</script>'}
  const saved=await (await post('publish',entry)).json()
  assert.ok(saved.href)
  const result=await get(saved.href)
  assert.equal(result.status,200)
  const html=await result.text()
  assert.match(html,/<strong>One<\/strong>/)
  assert.match(html,/1 min read/)
  assert.doesNotMatch(html,/<script>alert/)
  assert.ok(html.includes('rel="canonical"'))
  assert.ok((await (await get('/entries.xml')).text()).includes(saved.href))
  const listing=await (await get('/api/content/?kind='+kind)).json()
  assert.equal(listing.items.filter(item=>item.href===saved.href).length,1)
  assert.equal(listing.items[0].body,undefined)
  assert.equal((await post('publish',{...entry,...saved,updated:1})).status,409)
  const edited=await (await post('publish',{...entry,...saved,body:'Updated'})).json()
  assert.equal(edited.href,saved.href)
  assert.match(await (await get(edited.href)).text(),/Updated/)
  assert.equal((await post('unpublish',edited)).status,200)
  assert.equal((await get(edited.href)).status,404)
  assert.ok(!(await (await get('/api/content/?kind='+kind)).json()).items.some(item=>item.href===saved.href))
  assert.ok(!(await (await get('/entries.xml')).text()).includes(edited.href))
  assert.equal((await (await post('get',edited)).json()).entry.body,'Updated')
  await post('logout')
  assert.equal((await post('library')).status,401)
})
test('no store is required for a public empty collection',async()=>{
  const response=await handle(new Request(url+'/api/content/?kind=read'),null,{})
  assert.deepEqual(await response.json(),{items:[]})
})

test('home and Reads expose published links without JavaScript and reflect edits and deletions',async t=>{
  const {login,post,get,restart}=app(t)
  await login()
  const title='A </script> & "small" read'
  const saved=await (await post('publish',{kind:'read',title,body:'An original introduction.\n\n## Notes\n\nMore details.'})).json()
  for (const path of ['/', '/reads/', '/api/content/?kind=home', '/api/content/?kind=read-index']) {
    const response=await get(path)
    assert.equal(response.status,200)
    const html=await response.text()
    const doc=new JSDOM(html).window.document
    const link=doc.querySelector('a[href="'+saved.href+'"]')
    assert.equal(link?.textContent,title)
    const initial=JSON.parse(doc.getElementById('public-entries').textContent)
    assert.equal(initial.read[0].title,title)
    assert.equal(initial.read[0].body,undefined)
    assert.equal(doc.querySelectorAll('h1').length,1)
    assert.doesNotMatch(html,/\{\{(?:HOME_|READ_ROWS)|Loading (?:articles|posts)/)
  }
  const html=await (await get(saved.href)).text()
  const doc=new JSDOM(html).window.document
  const graph=JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent)['@graph']
  const article=graph.find(item=>item['@type']==='BlogPosting')
  assert.equal(article.headline,title)
  assert.equal(article.url,doc.querySelector('link[rel=canonical]').href)
  assert.equal(graph.find(item=>item['@id']===article.author['@id']).name,'Daksh Chordiya')
  assert.equal(graph.find(item=>item['@type']==='BreadcrumbList').itemListElement.at(-1).item,article.url)
  assert.equal(doc.querySelector('meta[property="article:published_time"]').content,article.datePublished)
  assert.equal(doc.querySelector('meta[name="twitter:card"]').content,'summary_large_image')
  const edited=await (await post('publish',{...saved,kind:'read',title:'Edited title',body:'Updated text.'})).json()
  assert.match(await (await get('/reads/')).text(),/Edited title/)
  assert.equal((await post('delete',edited)).status,200)
  const {entry:project}=await (await post('get',{slug:'taskman'})).json()
  assert.equal((await post('delete',project)).status,200)
  restart()
  for (const path of ['/', '/reads/', '/entries.xml']) {
    const publicHtml=await (await get(path)).text()
    assert.ok(!publicHtml.includes(saved.href))
    assert.ok(!publicHtml.includes('/projects/taskman/'))
  }
})

test('preview collections are not indexable and database outages are not cached as empty collections',async()=>{
  for (const path of ['/', '/reads/', '/projects/', '/projects/taskman/']) {
    const response=await handle(new Request(url+path),null,{VERCEL_ENV:'preview'})
    assert.equal(response.status,200)
    assert.equal(response.headers.get('X-Robots-Tag'),'noindex')
  }
  const offline={list:async()=>{throw Error('offline')}}
  const response=await handle(new Request(url+'/'),offline,{})
  assert.equal(response.status,503)
  assert.match(response.headers.get('Cache-Control'),/no-store/)
})

test('the game library can be added to, edited and cleared across restarts',async t=>{
  const {post,get,login,restart}=app(t)
  const endpoint='/api/content/?kind=games'
  const original=await (await get(endpoint)).json()
  assert.equal(original.items.length,5)
  assert.equal((await post('save-games',original)).status,401)
  await login()
  const update={items:[{title:'A new game',status:'Playing',url:'https://example.com/'}],updated:original.updated}
  const saved=await (await post('save-games',update)).json()
  restart()
  assert.deepEqual(await (await get(endpoint)).json(),saved.games)
  assert.equal((await post('save-games',update)).status,409)
  assert.equal((await post('save-games',{...saved.games,items:[{title:'Invalid link',status:'Paused',cover:'invalid'}]})).status,400)
  assert.equal((await post('save-games',{...saved.games,items:[]})).status,200)
  assert.deepEqual((await (await get(endpoint)).json()).items,[])
})
test('setup is public, editable only after login, versioned and clearable',async t=>{
  const {login,post,get}=app(t)
  const path='/api/content/?kind=setup'
  const initial=await (await get(path)).json()
  assert.deepEqual(initial,await (await handle(new Request(url+path),null,{})).json())
  assert.match(initial.gear,/Pavilion/)
  assert.match(initial.software,/Gyotaku/)
  const update={software:'  Helium \n\n Brave ',gear:'',updated:initial.updated}
  assert.equal((await post('save-setup',update)).status,401)
  await login()
  assert.equal((await post('save-setup',{...update,software:'x'.repeat(121)})).status,400)
  const {setup}=await (await post('save-setup',update)).json()
  assert.equal(setup.software,'Helium\nBrave')
  assert.equal(setup.gear,'')
  assert.deepEqual(await (await get(path)).json(),setup)
  assert.deepEqual((await (await post('library')).json()).setup,setup)
  assert.equal((await post('save-setup',update)).status,409)
  assert.equal((await post('save-setup',{...setup,software:''})).status,200)
  assert.equal((await (await get(path)).json()).software,'')
})

test('original projects use editable Markdown and stay deleted after a cold start',async t=>{
  const {login,post,get,restart}=app(t)
  await login()
  const library=await (await post('library')).json()
  assert.equal(library.entries.filter(item=>item.kind==='project').length,4)
  const {entry}=await (await post('get',{slug:'taskman'})).json()
  assert.match(entry.body,/^## How it works$/m)
  assert.equal((await get('/projects/taskman/')).status,200)
  const update=await (await post('publish',{...entry,title:'Taskman notes',body:'## Files\n\n[Source](https://github.com/dakshck/taskman)'})).json()
  assert.equal(update.href,'/projects/taskman/')
  assert.equal((await post('delete',entry)).status,409)
  assert.equal((await post('delete',update)).status,200)
  restart()
  assert.equal((await get(update.href)).status,404)
  assert.equal((await post('get',update)).status,404)
  assert.ok(!(await (await get('/api/content/?kind=project')).json()).items.some(item=>item.slug===entry.slug))
  assert.doesNotMatch(await (await get('/entries.xml')).text(),/\/projects\/taskman\//)
  const publicCopy=await handle(new Request(url+update.href),null,{})
  assert.equal(publicCopy.status,200)
  assert.match(await publicCopy.text(),/src="\/images\/taskman.webp"/)
})

test('article lead and section links work without client scripting',async t=>{
  const {login,post,get}=app(t)
  await login()
  const article=await (await post('publish',{kind:'read',title:'Notes on files',
    body:'First paragraph.\n\n## A heading\n\nOne.\n\n### More detail\n\nTwo.\n\n## A heading\n\nThree.'})).json()
  const doc=JSDOM.fragment(await (await get(article.href)).text())
  assert.equal(doc.querySelector('.article-path [aria-current]').textContent,'Notes on files')
  assert.deepEqual([...doc.querySelectorAll('.article-path a')].map(a=>a.getAttribute('href')),['/reads/'])
  assert.equal(doc.querySelectorAll('.reading-progress').length,1)
  assert.equal(doc.querySelector('.story-lead').textContent,'First paragraph.')
  assert.doesNotMatch(doc.querySelector('.story-text').textContent,/First paragraph/)
  const ids=[...doc.querySelectorAll('.article-contents a')].map(a=>a.getAttribute('href').slice(1))
  assert.equal(new Set(ids).size,3)
  assert.deepEqual(ids.map(id=>doc.getElementById(id)?.tagName),['H2','H3','H2'])
  assert.ok(doc.querySelector('.article-contents .subsection a'))
  assert.equal(doc.querySelector('.reader-accents input[aria-label="Mono: read without color accents"]').checked,false)
  assert.equal(doc.querySelector('.article-contents').open,false)
  assert.equal(doc.querySelector('.after-reading').dataset.currentRead,article.href)
})

test('reader renders note formatting without exposing comment text or changing source examples',()=>{
  const source='Visible %%private note%% <!-- private HTML -->\n\n<kbd>Ctrl</kbd> + H<sub>2</sub>O and ==marked==\n\n'+
    '> [!tip]- More\n> > [!note] A **label**\n> > Hello\n\n- [x] Finished\n- [ ] Next\n\n'+
    '\x60\x60\x60html\n<kbd>Ctrl</kbd> %%literal%%\n\x60\x60\x60\n\n'+
    '<script>bad()</script><kbd onclick="bad()">K</kbd>'
  const doc=JSDOM.fragment(render(source))
  assert.equal(doc.querySelector('details.story-callout summary').textContent,'More')
  assert.equal(doc.querySelector('details').open,false)
  assert.ok(doc.querySelector('details aside.story-callout'))
  assert.equal(doc.querySelectorAll('.task-list-item input:disabled').length,2)
  assert.ok(doc.querySelector('.task-list-item input').checked)
  assert.equal(doc.querySelector('mark').textContent,'marked')
  const ink=JSDOM.fragment(render('==red: missed==, ==green: **found**== and \x60==red: literal==\x60.\n\n---\n\n> Quoted.'))
  assert.equal(ink.querySelector('.ink-red').textContent,'missed')
  assert.equal(ink.querySelector('.ink-green strong').textContent,'found')
  assert.equal(ink.querySelector('code').textContent,'==red: literal==')
  assert.ok(ink.querySelector('hr'))
  assert.ok(ink.querySelector('blockquote'))
  assert.equal(doc.querySelector('details.story-callout').dataset.kind,'tip')
  assert.equal(doc.querySelector('sub').textContent,'2')
  assert.equal(doc.querySelector('kbd').textContent,'Ctrl')
  assert.equal(doc.querySelector('[onclick],script'),null)
  assert.doesNotMatch(doc.textContent,/private (?:note|HTML)|bad\(\)/)
  assert.match(doc.querySelector('pre').textContent,/<kbd>Ctrl<\/kbd> %%literal%%/)
})

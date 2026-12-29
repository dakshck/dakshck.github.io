import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {JSDOM} from 'jsdom'
import {createClient} from '@libsql/client'
import {handle} from '../integration/content.mjs'
import {storage} from '../integration/store.mjs'
import {parseMedium,render,digest} from '../integration/writing.mjs'

const url='https://test.invalid'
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
  const get=path=>handle(new Request(url+path),db,env,async()=>[])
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
test('Medium parses RSS safely and estimates minutes from visible words',()=>{
  const rss=(link)=>'<rss><channel><item><title>Notes &amp; code</title><pubDate>11 Dec 2026 00:00:00 GMT</pubDate><link>'+link+'</link><content:encoded><![CDATA[<p>'+'test '.repeat(640)+'</p>]]></content:encoded></item></channel></rss>'
  assert.deepEqual(parseMedium('<rss><channel/></rss>'),[])
  assert.deepEqual(parseMedium(rss('javascript:alert(1)')),[])
  const [s]=parseMedium(rss('https://medium.com/@dakshck/test-1234abcd5678?source=rss'))
  assert.equal(s.title,'Notes & code')
  assert.equal(s.minutes,3)
  assert.equal(s.href,'/reads/notes-code-1234abcd5678/')
  assert.equal(digest(render('word '.repeat(2600))).minutes,12)
  assert.doesNotMatch(render('[hello](javascript:alert(1))'),/href=/)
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

test('Medium articles open locally without a database and render only safe formatting',async()=>{
  const posts=parseMedium(`<rss><channel><item><title><![CDATA[A small story]]></title>
    <pubDate>11 Dec 2026 00:00:00 GMT</pubDate>
    <link>https://dakshck.medium.com/test-acbc64381001?source=rss</link>
    <content:encoded><![CDATA[<h3>Part one</h3><p>My <strong>first</strong> note.</p>
    <pre>int a;<br>int b;</pre><script>bad()</script><a href="javascript:bad()">text</a>
    <img src="https://medium.com/_/stat?event=trigger"/><figure><img src="https://miro.medium.com/test" onerror="bad()"/></figure>]]></content:encoded>
    </item></channel></rss>`)
  const get=path=>handle(new Request(url+path),null,{},async()=>posts)
  const {items:[item]}=await (await get('/api/content/?kind=medium')).json()
  assert.equal(item.body,undefined)
  assert.equal(item.excerpt,'My first note.')
  assert.equal(item.href,'/reads/a-small-story-acbc64381001/')
  assert.ok((await (await get('/entries.xml')).text()).includes(item.href))
  for (const path of [item.href,'/api/content/?kind=read&slug=a-small-story-acbc64381001']) {
    const page=await get(path)
    assert.equal(page.status,200)
    const html=await page.text()
    assert.equal(JSDOM.fragment(html).querySelector('h2#section-part-one')?.textContent,'Part one')
    assert.ok(html.includes('<strong>first</strong>'))
    assert.ok(html.includes('<pre><code>int a;\nint b;</code></pre>'))
    assert.match(html,/miro\.medium\.com\/test/)
    assert.doesNotMatch(html,/bad\(\)|onerror|_\/stat|javascript:/)
    assert.ok(html.includes(item.href))
  }
})

test('Medium rechecks the feed, shares concurrent requests and retains posts during an outage',async t=>{
  const {medium}=await import('../integration/writing.mjs?feed-test')
  let requests=0, state='fresh'
  let changed=false
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    requests++
    assert.match(url,/medium\.com\/feed/)
    if (state==='outage') throw Error('offline')
    if (state==='same') {
      assert.equal(options.headers['If-None-Match'],'"first"')
      return new Response(null,{status:304})
    }
    return new Response('<rss><channel><item><title>'+(changed?'New title':'Original')+
      '</title><pubDate>11 Dec 2026 00:00:00 GMT</pubDate><link>https://dakshck.medium.com/post-acbc64381001</link>'+
      '<description>A paragraph</description></item></channel></rss>',{headers:{etag:'"first"'}})
  })
  const [a,b]=await Promise.all([medium(),medium()])
  assert.equal(requests,1)
  assert.equal(a,b)
  state='same'
  assert.equal((await medium())[0].title,'Original')
  assert.equal(requests,2)
  state='fresh'
  changed=true
  assert.equal((await medium())[0].title,'New title')
  state='outage'
  assert.equal((await medium())[0].title,'New title')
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
  assert.equal(doc.querySelector('.reader-accents input[aria-label="mono"]').checked,false)
  assert.equal(doc.querySelector('.after-reading').dataset.currentRead,article.href)
})

test('pasted Markdown from Medium renders block structure and leaves metadata out of previews',()=>{
  const body='<p>— -<br />title: Test<br /> — -</p><p># Testing</p><p>Some **bold** text.</p>'+
    '<p>## Values</p><p>| a | b |<br />| : — — | — -: |<br />| 1 | 2 |</p>'+
    '<p>\x60\x60\x60c<br />#include &lt;stdio.h&gt;<br />\x60\x60\x60</p>'
  const [story]=parseMedium('<rss><channel><item><title>Test</title><link>https://dakshck.medium.com/test-1234abcd5678</link>'+
    '<pubDate>11 Dec 2026 00:00:00 GMT</pubDate><content:encoded><![CDATA['+body+']]></content:encoded></item></channel></rss>')
  assert.equal(story.excerpt,'Some bold text.')
  assert.match(story.body,/<h2>Values<\/h2>/)
  assert.match(story.body,/<table>/)
  const code=JSDOM.fragment(story.body).querySelector('pre[data-language=c] code.language-c')
  assert.equal(code.textContent.trim(),'#include <stdio.h>')
  assert.ok(code.querySelector('.hljs-keyword'))
  assert.doesNotMatch(story.body,/title: Test/)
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

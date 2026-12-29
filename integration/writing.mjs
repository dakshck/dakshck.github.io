import {getCache} from '@vercel/functions'
import sanitizeHtml from 'sanitize-html'
import {md,render} from './markdown.mjs'
export {render} from './markdown.mjs'
import {compile} from 'html-to-text'
import {XMLParser} from 'fast-xml-parser'
import {readFile} from 'node:fs/promises'

const escape = md.utils.escapeHtml
const text = compile({wordwrap:false, selectors:[
  {selector:'img',format:'skip'}, {selector:'a',options:{ignoreHref:true}},
  {selector:'h1',options:{uppercase:false}}, {selector:'h2',options:{uppercase:false}}
]})
export function digest(html) {
  const plain = text(html).replace(/\s+/g,' ').trim()
  const minutes = Math.max(1,Math.ceil(plain.split(' ').length / 220))
  // Index previews use prose so a heading or a code sample can't swallow the row.
  const lead=html.match(/<p>([\s\S]*?)<\/p>/i)?.[1]
  const summary=lead?text(lead).replace(/\s+/g,' ').trim():plain
  const excerpt=summary.length<=135?summary:summary.slice(0,132).replace(/\s+\S*$/,'')+'…'
  return {minutes,excerpt}
}

// Keep the same semantic tags as the site's Markdown renderer. Medium sends HTML
// and may include tracking pixels, embeds, and editor-specific attributes.
// Medium's editor can wrap a pasted Markdown document in paragraphs and turn
// its ASCII separators into typographic dashes. Native rich-text posts stay HTML.
function pastedMarkdown(html) {
  if (/<(?:h[2-6]|pre|blockquote|table|ul|ol|figure|img)\b/i.test(html)) return null
  const paragraphs=[...html.matchAll(/<p>([\s\S]*?)<\/p>/gi)]
  const source=paragraphs.map(([,p])=>p
    .replace(/<br\s*\/?>/gi,'\n')
    .replace(/<a href="([^"]*)">([^<]*)<\/a>/gi,(_,href,label)=>href===label?label:'['+label+']('+href+')')
    .replace(/<\/?(?:strong|b)>/gi,'**').replace(/<\/?(?:em|i)>/gi,'*')
    .replace(/<\/?code>/gi,String.fromCharCode(96)).replace(/<[^>]+>/g,'')
    .replace(/&(?:#\d+|#x[\da-f]+|\w+);/gi,entity=>md.utils.unescapeAll(entity))
    .replaceAll('\u00a0',' ')).join('\n\n')
  const divider=/^\s*(?:(?:—|–|-)\s*){2,}\s*$/
  const lines=source.split('\n')
  const end=lines.findIndex((line,i)=>i>1 && divider.test(line))
  const hasHeader=divider.test(lines[0] || '') && /^[\w-]+:\s/m.test(lines.slice(1,end).join('\n')) && end>1
  if (!hasHeader && (source.match(/^#{1,6} +\S/gm)||[]).length<2) return null
  let fence=''
  const normalized=lines.slice(hasHeader?end+1:0).map(line=>{
    const marker=/^\s*(~{3,}|\x60{3,})/.exec(line)?.[1]
    if (marker && !fence) { fence=marker; return line }
    if (fence) {
      if (marker?.startsWith(fence) && line.trim()===marker) fence=''
      return line
    }
    if (divider.test(line) && /[—–]/.test(line)) return '---'
    if (/^\s*\|(?:\s*:?[\s—–-]+:?\s*\|)+\s*$/.test(line))
      return line.split('|').map(cell=>cell.replace(/\s/g,'').replace(/[—–-]+/g,'---')).join('|')
    if (/^\s*<!\s*[—–]/.test(line) && /→\s*$/.test(line)) return ''
    return line.replace(/^(>\s*)— (?=\[[ xX]\])/,'$1- ')
      .replace(/^(\s+)— /,'$1 - ')
      .replace(/^ (\d+[.)] )/,'   $1')
  })
  return render(normalized.join('\n').trim())
}

function mediumBody(html) {
  const clean=sanitizeHtml(html.replaceAll('\u200a—\u200a',' — '),{
    allowedTags:['p','h2','h3','h4','h5','h6','strong','b','em','i','u','s','del','sup','sub',
      'br','hr','a','code','pre','ul','ol','li','blockquote','figure','figcaption','img','table','thead','tbody','tr','td','th'],
    allowedAttributes:{a:['href'],img:['src','alt','loading','referrerpolicy'],ol:['start']},
    allowedSchemes:['https','http','mailto'],allowProtocolRelative:false,
    allowedSchemesByTag:{img:['https']},
    transformTags:{
      h1:'h2', h3:'h2', h4:'h3',
      img:(_tag,{src,alt})=>({
        tagName:'img',attribs:{src:src||'',alt:alt||'',loading:'lazy',referrerpolicy:'no-referrer'}
      })
    },
    exclusiveFilter:frame=>frame.tag==='img' &&
      !/^https:\/\/(?:cdn-images-\d+\.medium\.com|miro\.medium\.com)\//i.test(frame.attribs.src||'')
  })
  // Medium uses breaks for newlines in code blocks.
  return pastedMarkdown(clean) ?? clean.replace(/<pre>([\s\S]*?)<\/pre>/g,(_,code)=>'<pre><code>'+code.replace(/<br\s*\/?>/g,'\n')+'</code></pre>')
}

export function parseMedium(xml) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return []
  const feed = new XMLParser({processEntities:false,parseTagValue:false}).parse(xml)
  const raw = feed?.rss?.channel?.item
  if (!raw) return []
  return [raw].flat().slice(0,20).flatMap(entry => {
    try {
      const url = new URL(entry.link)
      const published = Date.parse(entry.pubDate)
      if (url.protocol !== 'https:' || !Number.isFinite(published) || typeof entry.title !== 'string') return []
      const id=url.pathname.match(/(?:-|\/)([0-9a-f]{12})\/?$/i)?.[1]
      if (!id) return []
      const title=text(entry.title).trim()
      const prefix=title.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,70).replace(/^-|-$/g,'')
      const slug=(prefix || 'story')+'-'+id.toLowerCase()
      const body=mediumBody(String(entry['content:encoded'] || entry.description || ''))
      const {minutes,excerpt}=digest(body)
      const updated=Date.parse(entry['atom:updated']) || published
      const tags=[...new Set([entry.category].flat().filter(tag=>typeof tag==='string').map(tag=>text(tag).trim()).filter(Boolean))].slice(0,8)
      return [{kind:'read',title,slug,href:pathFor({kind:'read',slug}),published,updated,minutes,excerpt,tags,medium:true,body}]
    } catch { return [] }
  })
}
// Each visit checks the public feed. Reuse parsed posts when Medium confirms
// its feed is unchanged. Keep a last successful copy for upstream outages.
const feedCacheKey='dakshck-medium-rss-v3'
function runtimeCache() {
  try { return process.env.VERCEL==='1'?getCache():null } catch { return null }
}
let cached, pending
async function fetchMedium() {
  const backup=runtimeCache()
  for (const url of ['https://dakshck.medium.com/feed','https://medium.com/feed/@dakshck']) {
    try {
      const headers={Accept:'application/rss+xml, application/xml','Cache-Control':'no-cache'}
      if (cached?.url===url) {
        if (cached.etag) headers['If-None-Match']=cached.etag
        if (cached.modified) headers['If-Modified-Since']=cached.modified
      }
      const response=await fetch(url,{headers,signal:AbortSignal.timeout(3800),cache:'no-store'})
      if (response.status===304 && cached?.url===url) {
        cached.checked=Date.now()
        return cached.items
      }
      if (!response.ok) continue
      const xml=await response.text()
      if (xml.length>4_000_000 || !xml.includes('<rss') || !xml.includes('</channel>')) continue
      const items=parseMedium(xml)
      if (/<item(?:\s|>)/i.test(xml) && !items.length) continue
      const modified=response.headers.get('last-modified')
      const stamp=JSON.stringify(items.map(item=>[item.slug,item.updated,item.body]))
      const saveCopy=backup && (stamp!==cached?.stamp || Date.now()-cached.saved>3600000)
      cached={items,url,stamp,etag:response.headers.get('etag'),modified,checked:Date.now(),saved:cached?.saved||0}
      if (saveCopy) {
        try {
          await backup.set(feedCacheKey,items,{ttl:86400})
          cached.saved=Date.now()
        } catch { /* A storage outage must not discard a successful feed response. */ }
      }
      return items
    } catch { /* Try the other public profile feed. */ }
  }
  if (cached && Date.now()-cached.checked<86400000) return cached.items
  const saved=await backup?.get(feedCacheKey).catch(()=>null)
  if (Array.isArray(saved)) return saved
  throw Error('Medium feed unavailable')
}
export function medium() {
  pending ??= fetchMedium().finally(()=>{pending=null})
  return pending
}

export const pathFor = ({kind,slug}) => (kind==='project'?'/projects/':'/reads/')+slug+'/'
export function origin() {
  return (process.env.SITE_URL || 'https://'+(process.env.VERCEL_PROJECT_PRODUCTION_URL || 'dakshck.vercel.app')).replace(/\/$/,'')
}
let layout
function articleLayout(body) {
  // Input has already passed through the Markdown or Medium HTML sanitizer.
  const lead=/^\s*<p>([\s\S]*?)<\/p>/.exec(body)
  let introduction=''
  if (lead && text(lead[1]).trim() && !/<(?:img|br|code)\b/i.test(lead[1]) && text(lead[1]).length<=420) {
    introduction='<p class="story-lead">'+lead[1]+'</p>'
    body=body.slice(lead[0].length)
  }
  const links=[], used=new Set()
  body=body.replace(/<(h[23])>([\s\S]*?)<\/\1>/g,(heading,tag,inline)=>{
    const label=text(inline).trim()
    if (!label) return heading
    const base=label.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'') || 'section'
    let id='section-'+base, n=1
    while (used.has(id)) id='section-'+base+'-'+(++n)
    used.add(id)
    links.push('<li'+(tag==='h3'?' class="subsection"':'')+'><a href="#'+id+'">'+escape(label)+'</a></li>')
    return '<'+tag+' id="'+id+'">'+inline+'</'+tag+'>'
  })
  const contents=links.length?'<details open class="article-contents"><summary>Sections <span class="section-position">'+links.length+'</span></summary><nav aria-label="Article sections"><ol>'+links.join('')+'</ol></nav></details>':''
  return {introduction,body:'<div class="article-body">'+contents+'<div class="story-text">'+body+'</div></div>'}
}
export async function page(entry) {
  layout ??= Promise.all([
    readFile('content/header.html','utf8'),
    readFile('content/footer.html','utf8'),
    readFile('content/music.html','utf8'),
    readFile('content/boot.html','utf8')
  ])
  const [header,footer,music,boot] = await layout
  const home = origin()
  const url = home + pathFor(entry)
  const read = entry.kind==='read'
  const title = escape(entry.title)
  const articleHeader = read ? header.replace('<template id="article-path-slot"></template>',
    '<nav class="article-path" aria-label="Breadcrumb">' +
    '<span aria-hidden="true">/</span><a href="/reads/">reads</a><span aria-hidden="true">/</span>' +
    '<span aria-current="page" title="' + title + '">' + title + '</span></nav>') : header
  const description = escape(entry.excerpt)
  const time = new Date(entry.published)
  const date = time.toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric',timeZone:'Asia/Kolkata'})
  const content=entry.medium?entry.body:render(entry.body)
  const article=read?articleLayout(content):{introduction:'',body:'<div class="story-text">'+content+'</div>'}
  const data = JSON.stringify({
    '@context':'https://schema.org', '@type':read?'BlogPosting':'Article',
    headline:entry.title, description:entry.excerpt, mainEntityOfPage:url,
    datePublished:time.toISOString(),dateModified:new Date(entry.updated).toISOString(),
    author:{'@type':'Person',name:'Daksh Chordiya',url:home+'/about/'},image:home+'/og.png'
  }).replaceAll('<','\\u003c')
  return `<!doctype html><html lang="en"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title} — Daksh Chordiya</title>
    <meta name="description" content="${description}"><meta name="author" content="Daksh Chordiya">
    <link rel="canonical" href="${escape(url)}"><meta property="og:url" content="${escape(url)}">
    <meta property="og:type" content="article"><meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}"><meta property="og:image" content="${escape(home)}/og.png">
    <script type="application/ld+json">${data}</script>
    <link rel="icon" href="/favicon.png?v=portrait-2"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="stylesheet" href="/site.css">
    <script src="/preferences.js"></script><script src="/shell.js" type="module"></script>
    </head><body>${boot}<a class="skip-link" href="#main">Skip to content</a>${articleHeader}
    <div class="site-shell"><main id="main" tabindex="-1"><article class="story${read?' journal-article':''}">
      ${read?'<div class="reading-progress" aria-hidden="true"></div>':'<a class="back-index" href="/projects/">All projects</a>'}
      <h1>${title}</h1>
      ${article.introduction}
      ${read && entry.tags?.length ? '<p class="story-topics">'+entry.tags.map(escape).join(' · ')+'</p>' : ''}
      <div class="story-credit"><a href="/about/">${read?'':'<img src="/images/daksh.webp" alt="" width="32" height="32">'}Daksh Chordiya</a>
        <span>${entry.medium?'Medium · ':''}${entry.minutes} min read · <time datetime="${time.toISOString()}">${date}</time></span>
        ${read?'<label class="reader-accents"><span>mono</span><input type="checkbox" aria-label="mono"></label>':''}</div>
      ${article.body}
    </article>
    ${read?'<div class="after-reading" data-current-read="'+escape(pathFor(entry))+'"><div class="after-heading"><h2 hidden>More to read</h2><a class="back-index" href="/reads/">All reads</a></div><ul class="other-reads" aria-label="Suggested articles" hidden></ul></div>':''}
    </main>${footer.replace('{{YEAR}}',String(new Date().getFullYear()))}</div>
    ${music}<div id="announcement" aria-live="polite" class="sr-only"></div></body></html>`
}

import MarkdownIt from 'markdown-it'
import {compile} from 'html-to-text'
import {XMLParser} from 'fast-xml-parser'
import {readFile} from 'node:fs/promises'

const md = new MarkdownIt({html:false, breaks:true}).disable('image')
md.validateLink = link => /^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(link)
const escape = md.utils.escapeHtml
const text = compile({wordwrap:false, selectors:[
  {selector:'img',format:'skip'}, {selector:'a',options:{ignoreHref:true}},
  {selector:'h1',options:{uppercase:false}}, {selector:'h2',options:{uppercase:false}}
]})
export function digest(html) {
  const plain = text(html).replace(/\s+/g,' ').trim()
  const minutes = Math.max(1,Math.ceil(plain.split(' ').length / 220))
  const excerpt = plain.length <= 155 ? plain : plain.slice(0,152).replace(/\s+\S*$/,'')+'…'
  return {minutes,excerpt}
}
export function render(body) {
  return md.render(body).replace(/<(\/?)h1>/g,'<$1h2>')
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
      url.searchParams.delete('source')
      const {minutes,excerpt} = digest(String(entry['content:encoded'] || entry.description || ''))
      return [{title:text(entry.title), href:url.href, published, minutes, excerpt, medium:true}]
    } catch { return [] }
  })
}
let cached, pending
export async function medium() {
  if (cached?.until>Date.now()) return cached.items
  if (!pending) pending = (async()=>{
    try {
      const response = await fetch('https://medium.com/feed/@dakshck',{
        signal:AbortSignal.timeout(4000), headers:{Accept:'application/rss+xml, application/xml'}
      })
      if (!response.ok) throw Error()
      const xml = await response.text()
      if (xml.length>4_000_000 || !xml.includes('<rss')) throw Error()
      cached = {items:parseMedium(xml),until:Date.now()+300000}
    } catch {
      cached = {items:cached?.items || [],until:Date.now()+30000}
    }
    return cached.items
  })().finally(()=>{pending=null})
  return pending
}

export const pathFor = ({kind,slug}) => (kind==='project'?'/projects/notes/':'/reads/')+slug+'/'
export function origin() {
  return (process.env.SITE_URL || 'https://'+(process.env.VERCEL_PROJECT_PRODUCTION_URL || 'dakshck.vercel.app')).replace(/\/$/,'')
}
let layout
export async function page(entry) {
  layout ??= Promise.all([
    readFile('content/header.html','utf8'),
    readFile('content/footer.html','utf8'),
    readFile('content/music.html','utf8')
  ])
  const [header,footer,music] = await layout
  const home = origin()
  const url = home + pathFor(entry)
  const read = entry.kind==='read'
  const title = escape(entry.title)
  const description = escape(entry.excerpt)
  const time = new Date(entry.published)
  const date = time.toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric',timeZone:'Asia/Kolkata'})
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
    <link rel="icon" href="/favicon.png"><link rel="stylesheet" href="/site.css">
    <script src="/preferences.js"></script><script src="/shell.js" type="module"></script>
    </head><body><a class="skip-link" href="#main">Skip to content</a>${header}
    <div class="site-shell"><main id="main" tabindex="-1"><article class="story">
      <a class="back-index" href="${read?'/reads/':'/projects/'}">← ${read?'Reads':'Projects'}</a>
      <h1>${title}</h1>
      <div class="story-credit"><a href="/about/"><img src="/favicon.png" alt="" width="32" height="32">Daksh Chordiya</a>
        <span>${entry.minutes} min read · <time datetime="${time.toISOString()}">${date}</time></span></div>
      <div class="story-text">${render(entry.body)}</div>
    </article></main>${footer.replace('{{YEAR}}',String(new Date().getFullYear()))}</div>
    ${music}<div id="announcement" aria-live="polite" class="sr-only"></div></body></html>`
}

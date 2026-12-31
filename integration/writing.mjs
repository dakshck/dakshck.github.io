import {md,render} from './markdown.mjs'
export {render} from './markdown.mjs'
import {compile} from 'html-to-text'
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
  const sentences=summary.match(/^.{40,240}[.!?](?=\s|$)/)?.[0]
  const excerpt=summary.length<=280?summary:sentences || summary.slice(0,277).replace(/\s+\S*$/,'')+'…'
  return {minutes,excerpt}
}

export const pathFor = ({kind,slug}) => (kind==='project'?'/projects/':'/reads/')+slug+'/'
export function origin() {
  return (process.env.SITE_URL || 'https://'+(process.env.VERCEL_PROJECT_PRODUCTION_URL || 'dakshck.vercel.app')).replace(/\/$/,'')
}
let layout
function articleLayout(body) {
  // Input has already passed through the Markdown sanitizer.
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
  // Start collapsed so a mobile reader never moves when enhancement arrives.
  // Desktop opens this independent sidebar without moving the article column.
  const contents=links.length?'<details class="article-contents"><summary>Sections <span class="section-position">1 / '+links.length+'</span><span class="contents-action"><span class="contents-show">Show</span><span class="contents-hide">Hide</span></span></summary><nav aria-label="Article sections"><ol>'+links.join('')+'</ol></nav></details>':''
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
  const collection=read?'reads':'projects'
  const articleHeader = header.replace('<template id="article-path-slot"></template>',
    '<nav class="article-path" aria-label="Breadcrumb">' +
    '<span aria-hidden="true">/</span><a href="/'+collection+'/">'+collection+'</a><span aria-hidden="true">/</span>' +
    '<span aria-current="page" title="' + title + '">' + title + '</span></nav>')
  const description = escape(entry.excerpt)
  const time = new Date(entry.published)
  const date = time.toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric',timeZone:'Asia/Kolkata'})
  const content=render(entry.body)
  const article=articleLayout(content)
  const published=time.toISOString(), modified=new Date(entry.updated).toISOString()
  const data = JSON.stringify({
    '@context':'https://schema.org','@graph':[
      {'@type':read?'BlogPosting':'Article','@id':url+'#article',url,
        headline:entry.title,description:entry.excerpt,mainEntityOfPage:{'@id':url+'#page'},
        datePublished:published,dateModified:modified,inLanguage:'en',
        author:{'@id':home+'/#daksh'},publisher:{'@id':home+'/#daksh'},image:home+'/og.png',
        ...(entry.tags?.length?{keywords:entry.tags}:{} )},
      {'@type':'Person','@id':home+'/#daksh',name:'Daksh Chordiya',alternateName:'dakshck',
        url:home+'/about/',image:home+'/images/daksh.png',
        sameAs:['https://github.com/dakshck','https://dakshck.medium.com/']},
      {'@type':'WebPage','@id':url+'#page',url,name:entry.title,
        breadcrumb:{'@id':url+'#breadcrumb'},mainEntity:{'@id':url+'#article'}},
      {'@type':'BreadcrumbList','@id':url+'#breadcrumb',itemListElement:[
        {'@type':'ListItem',position:1,name:'dakshck',item:home+'/'},
        {'@type':'ListItem',position:2,name:read?'Reads':'Projects',item:home+'/'+collection+'/'},
        {'@type':'ListItem',position:3,name:entry.title,item:url}
      ]}
    ]
  }).replaceAll('<','\\u003c')
  return `<!doctype html><html lang="en"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title} — Daksh Chordiya</title>
    <meta name="description" content="${description}"><meta name="author" content="Daksh Chordiya">
    <link rel="canonical" href="${escape(url)}"><meta property="og:url" content="${escape(url)}">
    <meta property="og:type" content="article"><meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}"><meta property="og:image" content="${escape(home)}/og.png">
    <meta property="og:site_name" content="dakshck"><meta property="og:locale" content="en_IN">
    <meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
    <meta property="og:image:alt" content="Daksh Chordiya — personal engineering journal">
    <meta property="article:published_time" content="${published}"><meta property="article:modified_time" content="${modified}">
    <meta property="article:author" content="${escape(home)}/about/">
    <meta name="twitter:card" content="summary_large_image"><meta name="twitter:creator" content="@dakshck_">
    <script type="application/ld+json">${data}</script>
    <link rel="icon" href="/images/daksh.png"><link rel="apple-touch-icon" href="/images/daksh.png"><link rel="stylesheet" href="/site.css">
    <script src="/preferences.js"></script><script src="/shell.js" type="module"></script>
    </head><body>${boot}<a class="skip-link" href="#main">Skip to content</a>${articleHeader}
    <div class="site-shell"><main id="main" tabindex="-1"><article class="story journal-article">
      <div class="reading-progress" aria-hidden="true"></div>
      <h1>${title}</h1>
      ${article.introduction}
      ${read && entry.tags?.length ? '<p class="story-topics">'+entry.tags.map(escape).join(' · ')+'</p>' : ''}
      <div class="story-credit"><a href="/about/">Daksh Chordiya</a>
        <span>${entry.minutes} min read · <time datetime="${time.toISOString()}">${date}</time></span>
        <label class="reader-accents" data-tip="Read without color accents"><span>mono</span><input type="checkbox" aria-label="Mono: read without color accents"></label></div>
      ${article.body}
    </article>
    ${read?'<div class="after-reading" data-current-read="'+escape(pathFor(entry))+'"><div class="after-heading"><h2 hidden>More to read</h2><a class="back-index" href="/reads/">All reads</a></div><ul class="other-reads" aria-label="Suggested articles" hidden></ul></div>':'<div class="after-reading"><a class="back-index" href="/projects/">All projects</a></div>'}
    </main>${footer.replace('{{YEAR}}',String(new Date().getFullYear())).replace('{{MUSIC}}',music)}</div>
    <div id="announcement" aria-live="polite" class="sr-only"></div></body></html>`
}

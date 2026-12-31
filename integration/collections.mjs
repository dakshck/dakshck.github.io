import {readFile} from 'node:fs/promises'
import {md} from './markdown.mjs'

const escape=md.utils.escapeHtml
const templates=new Map()
async function template(name) {
  if (!templates.has(name)) templates.set(name,readFile('.build/'+name+'.html','utf8').catch(error=>{
    templates.delete(name)
    throw error
  }))
  return templates.get(name)
}
const date=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'Asia/Kolkata'})
const month=new Intl.DateTimeFormat('en-US',{month:'short',year:'2-digit',timeZone:'Asia/Kolkata'})
const latest=items=>[...items].sort((a,b)=>b.published-a.published)
function seed(html,items) {
  // Public summaries only. Keep author text from terminating the JSON script.
  const data=JSON.stringify(items).replaceAll('<','\\u003c')
  return html.replace('</main>',()=>'<script id="public-entries" type="application/json">'+data+'</script></main>')
}
function fill(html,values) {
  return html.replace(/\{\{(HOME_PROJECTS|HOME_PROJECT_COUNT|HOME_READS|HOME_READ_COUNT|HOME_READS_STATUS|READ_ROWS)\}\}/g,(_,key)=>values[key] ?? '')
}
export async function homePage(projects,reads) {
  const articles=latest(reads)
  const rows=projects.slice(0,2).map(item=>`<article class="project-row"><div class="project-row-body">
    <div class="project-row-top"><h3><a href="${escape(item.href)}">${escape(item.title)}</a></h3></div>
    <p>${escape(item.excerpt)}</p><div class="project-row-meta">${escape(item.category)}</div></div></article>`).join('')
  const writing=articles.slice(0,4).map(item=>`<li><time datetime="${new Date(item.published).toISOString()}">${month.format(item.published)}</time><a href="${escape(item.href)}">${escape(item.title)}</a></li>`).join('')
  return seed(fill(await template('home'),{
    HOME_PROJECTS:rows || '<p class="shelf-note">No projects published yet.</p>',
    HOME_PROJECT_COUNT:String(projects.length), HOME_READS:writing, HOME_READ_COUNT:String(reads.length),
    HOME_READS_STATUS:articles.length?'':'New writing will appear here.'
  }),{project:projects,read:articles})
}
export async function readsIndex(reads) {
  const articles=latest(reads)
  const rows=articles.map(item=>`<article class="read-row">
    <time class="read-date" datetime="${new Date(item.published).toISOString()}">${date.format(item.published)}</time>
    <div class="read-copy"><h2><a href="${escape(item.href)}">${escape(item.title)}</a></h2>
    <p>${escape(item.excerpt)}</p><span class="read-length">${escape([item.minutes+' min read',...(item.tags?.slice(0,2) || [])].join(' · '))}</span></div></article>`).join('')
  return seed(fill(await template('read-index'),{READ_ROWS:rows || '<p class="shelf-note">No articles published yet.</p>'}),{read:articles})
}

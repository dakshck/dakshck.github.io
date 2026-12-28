import {readFile} from 'node:fs/promises'
import {digest,render,pathFor} from './writing.mjs'
import {md} from './markdown.mjs'

// The original archive was imported together. Edits and later publications live in Turso.
const originals=[
  ['taskman','CLI & systems'], ['filepeek','CLI & systems'],
  ['portfolio','Web'], ['glint-studio','Web']
]
const imported=Date.UTC(2026,11,24)
let files
export function originalProjects() {
  files ??= Promise.all(originals.map(async ([slug,category])=>{
    const markdown=(await readFile('content/projects/'+slug+'.md','utf8')).replaceAll('\r\n','\n')
    const split=markdown.indexOf('\n')
    const title=markdown.slice(2,split).trim()
    const body=markdown.slice(split+1).trim()
    return {slug,kind:'project',category,title,body,...digest(render(body)),published:imported,updated:imported}
  })).catch(error=>{files=null;throw error})
  return files
}

export async function projectSummaries(store) {
  if (store) return store.list('project')
  return (await originalProjects()).map(({body,...item})=>({...item,href:pathFor(item)}))
}

let indexTemplate
export async function projectIndex(items) {
  const escape=md.utils.escapeHtml
  indexTemplate ??= await readFile('.build/project-index.html','utf8')
  const rows=items.map(item=>`<article class="project-row" data-category="${escape(item.category)}">
    <div class="project-row-body"><div class="project-row-top"><h3><a href="${escape(item.href)}">${escape(item.title)}</a></h3></div>
    <p>${escape(item.excerpt)}</p><div class="project-row-meta"><span>${escape(item.category)}</span></div></div>
    <span class="project-open" aria-hidden="true">↗</span></article>`).join('')
  return indexTemplate.replace('{{PROJECT_ROWS}}',()=>rows || '<p class="shelf-note">No projects published yet.</p>')
}

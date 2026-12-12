const date = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'Asia/Kolkata'})
function node(tag,style,text) {
  const el=document.createElement(tag)
  if (style) el.className=style
  if (text) el.textContent=text
  return el
}

function reading(item) {
  const row=node('a','read-row')
  row.href=item.href
  const caption=node('div','read-meta')
  const time=node('time','',date.format(item.published))
  time.dateTime=new Date(item.published).toISOString()
  caption.append(time,node('span','',item.minutes+' min read'))
  if (item.medium) caption.append(node('span','','Medium ↗'))
  row.append(caption,node('h2','',item.title),node('p','',item.excerpt))
  return row
}

function project(item,example) {
  const row=example.cloneNode(true)
  row.dataset.category=item.category
  const link=row.querySelector('a')
  link.href=item.href
  link.textContent=item.title
  row.querySelector('p').textContent=item.excerpt
  row.querySelector('.project-status').textContent=item.category==='Other'?'Project':item.category
  row.querySelector('.project-row-meta span').textContent=date.format(item.published)
  return row
}

async function fetchItems(kind) {
  const response=await fetch('/api/content/?kind='+kind,{signal:AbortSignal.timeout(9000)})
  if (!response.ok) throw Error()
  return (await response.json()).items
}

export async function loadEntries(main) {
  const reads=main.querySelector('#reads-list')
  if (reads) {
    const entries=[]
    let failed=false
    const load=async kind=>{
      try {
        entries.push(...await fetchItems(kind))
        if (!main.isConnected || !entries.length) return
        const sorted=entries.sort((a,b)=>b.published-a.published)
        reads.replaceChildren(...sorted.map(reading))
      } catch { failed=true }
    }
    reads.setAttribute('aria-busy','true')
    await Promise.all([load('read'),load('medium')])
    reads.removeAttribute('aria-busy')
    if (failed && !entries.length) reads.textContent='Couldn’t load articles. Please try again later.'
    return
  }
  const list=main.querySelector('#project-results,#projects .project-list')
  if (!list) return
  const rows=await fetchItems('project')
  if (!rows.length || !main.isConnected) return
  const count=main.querySelector('#projects .count')
  if (count) count.textContent=String(Number(count.textContent)+rows.length)
  const added=(count?rows.slice(0,3):rows).map(item=>project(item,list.querySelector('article')))
  list.prepend(...added)
  Array.from(list.children).forEach((row,i)=>{
    if (count && i>=3) row.remove()
    else row.querySelector('.project-row-index').textContent=String(i+1).padStart(2,'0')
  })
  window.dispatchEvent(new Event('projects-ready'))
}

const date = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'Asia/Kolkata'})
function node(tag,style,text) {
  const el=document.createElement(tag)
  if (style) el.className=style
  if (text) el.textContent=text
  return el
}

function reading(item) {
  const row=node('article','read-row')
  const time=node('time','read-date',date.format(item.published))
  time.dateTime=new Date(item.published).toISOString()
  const copy=node('div','read-copy')
  const title=node('h2'), link=node('a','',item.title)
  link.href=item.href
  title.append(link)
  copy.append(title)
  if (item.excerpt) copy.append(node('p','',item.excerpt))
  const meta=[item.minutes+' min read',...(item.tags?.slice(0,2) || [])]
  copy.append(node('span','read-length',meta.join(' · ')))
  row.append(time,copy)
  return row
}

function project(item) {
  const row=node('article','project-row')
  const body=node('div','project-row-body'), top=node('div','project-row-top')
  const title=node('h3'), link=node('a','',item.title)
  link.href=item.href
  title.append(link)
  top.append(title)
  const meta=node('div','project-row-meta',item.category)
  body.append(top,node('p','',item.excerpt),meta)
  row.append(body)
  return row
}

const pendingItems=new Map()
function fetchItems(kind) {
  if (!pendingItems.has(kind)) {
    const request=fetch('/api/content/?kind='+kind,{signal:AbortSignal.timeout(9000)})
      .then(response=>{
        if (!response.ok) throw Error('Could not load '+kind)
        return response.json()
      })
      .then(data=>data.items)
      .finally(()=>pendingItems.delete(kind))
    pendingItems.set(kind,request)
  }
  return pendingItems.get(kind)
}

async function homeReads(list,initial) {
  const section=list.closest('.home-reads')
  const count=section.querySelector('.home-read-count')
  const status=section.querySelector('.home-reads-status')
  const month=new Intl.DateTimeFormat('en-US',{month:'short',year:'2-digit',timeZone:'Asia/Kolkata'})
  try {
    const items=initial ?? await fetchItems('read')
    if (!list.isConnected) return
    const latest=items.sort((a,b)=>b.published-a.published)
    list.replaceChildren(...latest.slice(0,4).map(item=>{
      const li=node('li'), link=node('a')
      const time=node('time','',month.format(item.published))
      time.dateTime=new Date(item.published).toISOString()
      link.href=item.href
      link.textContent=item.title
      li.append(time,link)
      return li
    }))
    count.textContent=String(latest.length)
    count.setAttribute('aria-label',latest.length+' articles')
    count.hidden=false
    status.hidden=latest.length>0
    status.textContent='New writing will appear here.'
  } catch {
    status.textContent='Articles couldn’t load. Open All reads to try again.'
  } finally {
    list.removeAttribute('aria-busy')
  }
}

async function loadSetup(container) {
  const response=await fetch('/api/content/?kind=setup',{signal:AbortSignal.timeout(9000)})
  if (!response.ok || !container.isConnected) return
  const data=await response.json()
  const groups=[]
  for (const key of ['gear','software']) {
    if (!data[key]) continue
    let label=key
    let list
    for (const line of data[key].split('\n')) {
      if (key==='software' && line.startsWith('# ') && line.slice(2).trim()) {
        label=line.slice(2).trim()
        list=null
        continue
      }
      if (!line.trim()) continue
      if (!list) {
        const group=node('div','setup-'+key)
        const details=node('dd')
        list=node('ul')
        details.append(list)
        group.append(node('dt','',label),details)
        groups.push(group)
      }
      const [name,...detail]=line.split(' · ')
      const item=node('li','',name)
      if (detail.length) item.append(node('small','',detail.join(' · ')))
      list.append(item)
    }
  }
  container.replaceChildren(...groups)
  container.hidden=!groups.length
}

function watchReads(reads,initial) {
  const controls=reads.parentElement
  const search=controls.querySelector('#read-search')
  const tools=search.closest('.reads-tools')
  const topics=controls.querySelector('#read-topics')
  const count=controls.querySelector('#read-count')
  let selected='', items=initial ?? [], failed=false
  function display() {
    tools.hidden=count.hidden=items.length===0
    const query=search.value.trim().toLowerCase()
    const visible=items.filter(item=>
      (!selected || item.tags?.includes(selected)) &&
      [item.title,item.excerpt,...(item.tags || [])].join(' ').toLowerCase().includes(query))
    count.textContent=items.length ? visible.length+' '+(visible.length===1?'article':'articles') : ''
    if (visible.length) reads.replaceChildren(...visible.map(reading))
    else {
      const message=items.length?'No articles match your search.':failed?'Couldn’t load articles. Trying again shortly.':'No articles published yet.'
      const note=node('p','shelf-note',message)
      if (items.length) {
        const clear=node('button','clear-reads','Clear filters')
        clear.onclick=()=>{search.value='';selected='';updateTopics();display();search.focus()}
        note.append(' ',clear)
      }
      reads.replaceChildren(note)
    }
  }
  function updateTopics() {
    const tags=[...new Set(items.flatMap(item=>item.tags || []))].sort()
    if (!tags.includes(selected)) selected=''
    topics.hidden=!tags.length
    topics.replaceChildren(...['',...tags].map(tag=>{
      const button=node('button','',tag || 'All')
      button.type='button'
      button.dataset.tag=tag
      button.setAttribute('aria-pressed',String(tag===selected))
      return button
    }))
  }
  search.addEventListener('input',display)
  topics.addEventListener('click',event=>{
    const button=event.target.closest('button')
    if (!button) return
    selected=button.dataset.tag
    for(const chip of topics.children) chip.setAttribute('aria-pressed',String(chip===button))
    display()
  })
  let busy=false, previous, last=initial?Date.now():0
  if (initial) { updateTopics(); display() }
  async function refresh() {
    if (busy || document.hidden || Date.now()-last<10000 || !reads.isConnected) return
    busy=true
    last=Date.now()
    try {
      items=(await fetchItems('read')).sort((a,b)=>b.published-a.published)
      failed=false
    } catch { failed=true }
    busy=false
    if (!reads.isConnected) return
    const key=JSON.stringify(items.length?items:failed)
    if (key!==previous) {
      previous=key
      updateTopics()
      display()
    }
    reads.removeAttribute('aria-busy')
  }
  if (!initial) reads.setAttribute('aria-busy','true')
  const timer=setInterval(refresh,30000)
  document.addEventListener('visibilitychange',refresh)
  document.addEventListener('portfolio-leave',()=>{
    clearInterval(timer)
    document.removeEventListener('visibilitychange',refresh)
  },{once:true})
  void refresh()
}

async function suggestReads(container) {
  const list=container.querySelector('.other-reads')
  const heading=container.querySelector('h2')
  try {
    const items=await fetchItems('read')
    if (!container.isConnected) return
    const latest=items.filter(item=>item.href!==container.dataset.currentRead)
      .sort((a,b)=>b.published-a.published).slice(0,3)
    list.replaceChildren(...latest.map(item=>{
      const li=node('li'), link=node('a')
      link.href=item.href
      link.textContent=item.title
      li.append(link,node('small','',item.minutes+' min read'))
      return li
    }))
    heading.hidden=list.hidden=!latest.length
  } catch { /* The All reads link remains available. */ }
}

export async function loadEntries(main) {
  if (!main.isConnected) return
  let initial={}
  try { initial=JSON.parse(main.querySelector('#public-entries')?.textContent || '{}') } catch {}
  const home=main.querySelector('#home-reads-list')
  if (home) void homeReads(home,initial.read)
  const after=main.querySelector('.after-reading[data-current-read]')
  if (after) return suggestReads(after)
  const setup=main.querySelector('#my-setup')
  if (setup) loadSetup(setup).catch(()=>{})
  const games=main.querySelector('[data-games]')
  if (games) Promise.all([fetchItems('games'),import('./games.js')]).then(([items,{gameShelf}])=>{
    if (!games.isConnected) return
    const compact=games.dataset.games==='compact'
    const html=gameShelf(items,compact)
    games.innerHTML=html
    games.closest(compact?'.personal-row':'.personal-games').hidden=!html
  }).catch(()=>{})
  const reads=main.querySelector('#reads-list')
  if (reads) return watchReads(reads,initial.read)
  const list=main.querySelector('#projects .project-list')
  if (!list) return
  try {
    const rows=initial.project ?? await fetchItems('project')
    if (!main.isConnected) return
    const count=main.querySelector('#projects .count')
    count.textContent=String(rows.length)
    count.hidden=false
    list.replaceChildren(...rows.slice(0,2).map(project))
  } finally { list.removeAttribute('aria-busy') }
}

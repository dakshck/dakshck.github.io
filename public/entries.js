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
  const time=node('time','read-date',date.format(item.published))
  time.dateTime=new Date(item.published).toISOString()
  const copy=node('div','read-copy')
  copy.append(node('h2','',item.title))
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

async function fetchItems(kind) {
  const response=await fetch('/api/content/?kind='+kind,{signal:AbortSignal.timeout(9000)})
  if (!response.ok) throw Error()
  return (await response.json()).items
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

function watchReads(reads) {
  const sources={read:[],medium:[]}
  const controls=reads.parentElement
  const search=controls.querySelector('#read-search')
  const tools=search.closest('.reads-tools')
  const topics=controls.querySelector('#read-topics')
  const count=controls.querySelector('#read-count')
  let selected='', items=[], failed=false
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
  // Only public Medium summaries are stored in this browser tab.
  const cacheKey='dakshck:reads:medium:v1'
  try {
    const saved=JSON.parse(sessionStorage.getItem(cacheKey))
    if (Array.isArray(saved?.items) && Date.now()-saved.at<86400000) {
      sources.medium=saved.items.filter(item=>typeof item.title==='string' &&
        /^\/reads\/[a-z0-9-]+\/$/.test(item.href) && Number.isFinite(item.published))
      if (sources.medium.length) {items=sources.medium;updateTopics();display()}
    }
  } catch { /* Storage may be disabled. */ }
  let busy=false, previous, last=0
  async function refresh() {
    if (busy || document.hidden || Date.now()-last<10000 || !reads.isConnected) return
    busy=true
    last=Date.now()
    const result=await Promise.allSettled(Object.keys(sources).map(async key=>{
      sources[key]=await fetchItems(key)
      if (key==='medium') {
        try {sessionStorage.setItem(cacheKey,JSON.stringify({at:Date.now(),items:sources.medium}))} catch {}
      }
    }))
    busy=false
    if (!reads.isConnected) return
    const sorted=[...sources.read,...sources.medium].sort((a,b)=>b.published-a.published)
    failed=result.some(r=>r.status==='rejected')
    const key=JSON.stringify(sorted.length?sorted:failed)
    if (key!==previous) {
      previous=key
      items=sorted
      updateTopics()
      display()
    }
    reads.removeAttribute('aria-busy')
  }
  reads.setAttribute('aria-busy','true')
  const timer=setInterval(refresh,30000)
  document.addEventListener('visibilitychange',refresh)
  document.addEventListener('portfolio-leave',()=>{
    clearInterval(timer)
    document.removeEventListener('visibilitychange',refresh)
  },{once:true})
  void refresh()
}

function suggestReads(container) {
  const list=container.querySelector('.other-reads')
  const heading=container.querySelector('h2')
  const collected=new Map()
  async function addSource(kind) {
    const items=await fetchItems(kind)
    if (!container.isConnected) return
    for (const item of items) {
      if (item.href !== container.dataset.currentRead && /^\/reads\/[a-z0-9-]+\/$/.test(item.href)) collected.set(item.href,item)
    }
    const latest=[...collected.values()].sort((a,b)=>b.published-a.published).slice(0,3)
    list.replaceChildren(...latest.map(item=>{
      const li=node('li'), link=node('a')
      link.href=item.href
      link.append(node('span','',item.title),node('small','',item.minutes+' min read'))
      li.append(link)
      return li
    }))
    heading.hidden=list.hidden=!latest.length
  }
  return Promise.allSettled(['read','medium'].map(addSource))
}

export async function loadEntries(main) {
  if (!main.isConnected) return
  const after=main.querySelector('.after-reading')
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
  if (reads) return watchReads(reads)
  const list=main.querySelector('#projects .project-list')
  if (!list) return
  try {
    const rows=await fetchItems('project')
    if (!main.isConnected) return
    const count=main.querySelector('#projects .count')
    count.textContent=String(rows.length)
    count.hidden=false
    list.replaceChildren(...rows.slice(0,2).map(project))
  } finally { list.removeAttribute('aria-busy') }
}

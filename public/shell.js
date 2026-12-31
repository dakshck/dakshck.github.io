import '/scroll.js'
import '/tips.js'
import {createAmbientPlayer} from '/ambient.js'
const $ = (selector, scope = document) => scope.querySelector(selector)
const all = (selector, scope = document) => Array.from(scope.querySelectorAll(selector))
const root = document.documentElement
const nav = $('.desktop-nav')
const menu = $('.mobile-menu-trigger')
const status = $('#announcement')
nav.id = 'navigation'
menu.setAttribute('aria-controls', nav.id)
let stopSnake, stopPresence, stopHero, entrance, islands, bootObserver, boot, navigation = 0

function closeSocial(focus = false) {
  const disclosure = $('.hero-links[open]')
  if (!disclosure) return
  disclosure.open = false
  if (focus) $('summary',disclosure).focus()
}
function showMenu(open) {
  nav.classList.toggle('is-open', open)
  menu.setAttribute('aria-expanded', String(open))
  menu.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation')
  if (open) closeSocial()
}
showMenu(false)
const toggle = $('.motion-toggle input')
function motion() {
  const reduced = root.dataset.motion === 'reduced'
  toggle.checked = reduced
  $('.motion-toggle > span:last-child').textContent = reduced ? 'motion off' : 'motion on'
  entrance?.disconnect()
  document.getAnimations().filter(a => a.id === 'section-entry').forEach(a => a.cancel())
  if (reduced || !window.IntersectionObserver) return
  entrance = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (!isIntersecting) continue
      entrance.unobserve(target)
      if (target.dataset.entered) continue
      target.dataset.entered = 'true'
      target.animate([{opacity: .48, transform: 'translateY(11px)'}, {opacity: 1, transform:'none'}],
        {id:'section-entry',duration:430,easing:'cubic-bezier(.2,.7,.3,1)'})
    }
  })
  all('main .section,main .source-note,.byte-explorer,.page-intro,.contribution').forEach(el => entrance.observe(el))
}
document.addEventListener('preferences-change', motion)
toggle.addEventListener('change', () => window.portfolioPreference('motion', toggle.checked ? 'reduced' : 'full'))

function enhance() {
  if (root.dataset.wasm !== 'ready') return
  islands?.disconnect()
  function mount(el) {
    if (el.dataset.mounted) return
    el.dataset.mounted = 'true'
    el.dispatchEvent(new Event('portfolio-mount', {bubbles:true}))
  }
  if (window.IntersectionObserver) {
    islands = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) {islands.unobserve(e.target); mount(e.target)}
    }, {rootMargin:'200px'})
  }
  all('#byte-app,#spotify-app,#archive-app,#calendar-app,#repos-app').forEach(el => islands ? islands.observe(el) : mount(el))
}
document.addEventListener('portfolio-ready', enhance)

function refreshRepositories(){
  const list = $('#repos-app[data-mounted]')
  if (!list || document.hidden) return
  const bounds = list.getBoundingClientRect()
  if (bounds.top < innerHeight && bounds.bottom > 0) {
    list.dispatchEvent(new Event('portfolio-mount',{bubbles:true}))
  }
}
setInterval(refreshRepositories, 300000)
document.addEventListener('visibilitychange', refreshRepositories)

function currentPage(){
  const main=$('#main')
  const story=main.querySelector('.journal-article')
  if (story) import('/reader.js').then(({setupReader})=>{if (story.isConnected) setupReader(story)})
  if ($('#reads-list,#home-reads-list,#projects .project-list,#my-setup,.after-reading')) {
    import('/entries.js').then(m=>m.loadEntries(main)).catch(()=>{})
  }
  stopPresence?.()
  stopHero?.()
  stopSnake?.()
  stopSnake=stopHero=stopPresence=null
  if ($('#calendar-app')) import('/snake.js').then(m=>{if (main.isConnected) stopSnake=m.setupSnake()})
  const listening=main.querySelector('.personal-listening')
  if (listening) import('/personal-listening.js').then(m=>{if (listening.isConnected) m.setupListening(listening)})
  if ($('.introduction')) import('/hero.js').then(m=>{if (main.isConnected) stopHero=m.setupHero()})
  const presence=$('#spotify-app')
  if (presence) import('/presence.js').then(m=>{if (main.isConnected) stopPresence=m.observePresence(presence)})
  showMenu(false); closeSocial()
  for (const link of all('a',nav)) {
    const selected = link.hash ? link.pathname===location.pathname && link.hash===location.hash :
      location.pathname.startsWith(link.pathname)
    if (selected) link.setAttribute('aria-current','page')
    else link.removeAttribute('aria-current')
  }
  bootObserver?.disconnect()
  const hosts=all('#byte-app,#spotify-app,#archive-app,#calendar-app,#repos-app')
  function loadRust(){
    bootObserver?.disconnect()
    if(!boot) boot=import('/islands.js').catch(()=>{boot=null;status.textContent='Interactive controls could not load. Refresh to retry.'})
  }
  if(root.dataset.wasm==='ready') enhance()
  else if(hosts.length && window.IntersectionObserver){
    bootObserver=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))loadRust()},{rootMargin:'200px'})
    document.fonts.ready.then(()=>{if(main.isConnected) hosts.forEach(el=>bootObserver.observe(el))})
  }else if(hosts.length) loadRust()
  motion()
}
async function go(url,pop = false) {
  const turn = ++navigation
  if (url.pathname === location.pathname && !pop) {
    if (url.hash !== location.hash) history.pushState(null,'',url)
    const anchor = document.getElementById(decodeURIComponent(url.hash.slice(1)))
    if (anchor) anchor.scrollIntoView(); else if (!url.hash) window.scrollTo(0,0)
    showMenu(false); closeSocial();return
  }
  try {
    const res = await fetch(url.pathname + url.search, {headers:{Accept:'text/html'}})
    if (!res.ok || !res.headers.get('content-type')?.includes('text/html')) throw Error()
    const doc = new DOMParser().parseFromString(await res.text(),'text/html')
    const main = $('#main',doc)
    if (!main) throw Error()
    if (turn !== navigation) return
    const oldPath = $('.article-path')
    const path = $('.article-path',doc)
    const headerChanges = Boolean(oldPath || path)
    const motionAllowed = () => root.dataset.motion === 'full' && !matchMedia('(prefers-reduced-motion:reduce)').matches
    const outgoing = oldPath || nav
    if (headerChanges && motionAllowed() && outgoing.getClientRects().length) {
      const fade = outgoing.animate([{opacity:1},{opacity:0}],{duration:190,easing:'ease-in'})
      await fade.finished.catch(()=>{})
      if (turn !== navigation) return
    }
    document.dispatchEvent(new Event('portfolio-leave'))
    islands?.disconnect(); entrance?.disconnect()
    oldPath?.remove()
    if (path) $('.header-identity').append(path)
    $('#main').replaceWith(main)
    document.title = doc.title
    for (const selector of ['meta[name=description]','meta[name=robots]','meta[property="og:type"]','meta[property="og:title"]','meta[property="og:description"]','meta[property="og:url"]','link[rel=canonical]','script[type="application/ld+json"]']) {
      $(selector)?.remove()
      const el = $(selector,doc)
      if (el) document.head.append(el)
    }
    if (!pop) history.pushState(null,'',url)
    currentPage()
    const incoming = path || nav
    if (headerChanges && motionAllowed() && incoming.getClientRects().length) {
      incoming.animate([{opacity:0},{opacity:1}],{duration:280,easing:'ease-out'})
    }
    main.focus({preventScroll:true})
    const anchor = document.getElementById(decodeURIComponent(url.hash.slice(1)))
    if (anchor) anchor.scrollIntoView(); else window.scrollTo({top:0,behavior:'instant'})
  } catch { if (turn === navigation) location.assign(url.href) }
}
window.addEventListener('popstate', () => go(new URL(location.href),true))

async function copyEmail(button) {
  let message
  try {await navigator.clipboard.writeText('dakshck@proton.me');message='Email address copied.'}
  catch {message='Copy unavailable. dakshck@proton.me'}
  status.textContent=message
  if (button) {
    const original = button.innerHTML;button.textContent=button.closest('.about-contact')?(message.startsWith('Email')?'✓':'!'):message
    setTimeout(()=>{button.innerHTML=original},1450)
  }
}
function setupSound(button) {
  if (!button) return
  let player, playing=false, enabled=false, attempt=0
  try { enabled=localStorage.getItem('dakshck-music')==='on' } catch {}
  const gestures=new AbortController()
  const bars=all('.music-wave i',button)
  let meter
  function animate() {
    clearInterval(meter)
    if (playing && !document.hidden && root.dataset.motion!=='reduced') {
      meter=setInterval(()=>player.draw(bars),60)
    } else {
      for (const bar of bars) bar.style.removeProperty('height')
    }
  }
  document.addEventListener('preferences-change',animate)
  document.addEventListener('visibilitychange',animate)
  function display() {
    animate()
    button.classList.toggle('is-playing',playing)
    button.setAttribute('aria-pressed',String(playing))
    button.setAttribute('aria-label',playing?'Pause ambient music':'Play ambient music')
    button.dataset.tip=playing?'Pause After Rain':'Play After Rain'
    $('.music-label',button).textContent=playing?'sound on':'sound off'
  }
  async function start() {
    const id=++attempt
    try {
      player ??= createAmbientPlayer()
      await player.play()
      if (id!==attempt) return
      playing=true
      gestures.abort()
      display()
    } catch {
      if (id===attempt) status.textContent='Ambient audio is unavailable in this browser.'
    }
  }
  button.onclick=async()=>{
    gestures.abort()
    enabled=!playing
    try {localStorage.setItem('dakshck-music',enabled?'on':'off')} catch {}
    button.disabled=true
    try {
      if (enabled) await start()
      else {
        ++attempt
        playing=false
        display()
        await player.pause()
      }
    } finally {button.disabled=false}
  }
  if (!enabled) return
  // Browsers may leave resume() pending until the first user activation.
  function activate(event) {
    if (event.target.closest('.music-button') || event.repeat || event.key==='Escape') return
    gestures.abort()
    void start()
  }
  for (const type of ['click','keydown']) document.addEventListener(type,activate,{capture:true,signal:gestures.signal})
  void start()
}
setupSound($('.music-button'))
const dialog = document.createElement('dialog')
dialog.className = 'command-dialog'
dialog.setAttribute('aria-label','Search the portfolio')
dialog.innerHTML = `
  <div class="command-search">
    <svg viewBox="0 0 24 24" width="19" height="19" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></svg>
    <input type="text" autocomplete="off" spellcheck="false" autofocus role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="command-list" aria-label="Search pages, projects and actions" placeholder="Search pages, projects and actions…">
    <button aria-label="Close search">Esc</button>
  </div>
  <div id="command-list" role="listbox" aria-label="Search results" class="command-results"></div>
  <div class="key-guide"><span><kbd>↑</kbd><kbd>↓</kbd> Move</span><span><kbd>↵</kbd> Open</span><span class="result-count"></span></div>`
document.body.append(dialog)
const field=$('input',dialog), results=$('.command-results',dialog)
const sections=[
 ['Pages', [['Home','/'],['Projects','/projects/'],['Repositories','/projects/repos/'],['Learning journey','/learning/'],['Reads','/reads/'],['About Daksh','/about/'],['My setup · software and gear','/personal/']]],
 ['On this site', [['Say hello','/#contact'],['Selected projects','/#projects'],['GitHub activity','/#github'],['Contributions & Snake','/#calendar-title'],['Off the clock · music','/#off-clock'],['Explore a byte','/learning/#byte-lab']]],
 ['Projects', []],
 ['Actions', [['Copy email address','copy'],['Light theme','light'],['Dark theme','dark'],['Use system theme','system']]]
]
if ($('a[href="/notes/"]',nav)) sections[0][1].push(['Notes','/notes/'])
let choices=[], active=-1
function runCommand(value) {
  dialog.close()
  if (value === 'copy') return copyEmail()
  if (['light','dark','system'].includes(value)) return window.portfolioPreference('theme',value)
  const url=new URL(value,location.href)
  if (url.origin === location.origin) go(url); else location.assign(url.href)
}
function highlight(index, scroll=true) {
  if (!choices.length) return
  choices[active]?.setAttribute('aria-selected','false')
  active = (index + choices.length) % choices.length
  const row = choices[active]
  row.setAttribute('aria-selected','true')
  field.setAttribute('aria-activedescendant',row.id)
  if (scroll) row.scrollIntoView({block:'nearest',behavior:'instant'})
}
function findCommands() {
  results.replaceChildren()
  field.removeAttribute('aria-activedescendant')
  const query=field.value.trim().toLowerCase()
  choices=[]
  active=-1
  for (const [label,items] of sections) {
    const matches=items.filter(item=>item.join(' ').toLowerCase().includes(query))
    if (!matches.length) continue
    const group=document.createElement('div')
    group.setAttribute('role','group')
    group.setAttribute('aria-label',label)
    const title=document.createElement('div')
    title.className='command-label'
    title.textContent=label
    title.setAttribute('aria-hidden','true')
    group.append(title)
    for (const [name,value] of matches) {
      const i=choices.length
      const option=document.createElement('div')
      option.id='result-'+i
      option.setAttribute('role','option')
      option.setAttribute('aria-selected','false')
      option.textContent=name
      option.onpointermove=()=>highlight(i,false)
      option.onmousedown=e=>e.preventDefault()
      option.onclick=()=>runCommand(value)
      choices.push(option)
      group.append(option)
    }
    results.append(group)
  }
  if(!choices.length) {
    const empty=document.createElement('p')
    empty.textContent='No matches. Try “projects” or “theme”.'
    results.append(empty)
  }
  $('.result-count',dialog).textContent=choices.length+' result'+(choices.length===1?'':'s')
  results.scrollTop=0
  highlight(0,false)
}
function search() {
  if(dialog.open) return dialog.close()
  closeSocial()
  showMenu(false)
  field.value=''
  dialog.showModal()
  fetch('/api/content/?kind=project').then(response=>response.ok?response.json():null).then(data=>{
    if (!Array.isArray(data?.items)) return
    sections.find(([name])=>name==='Projects')[1]=data.items.map(item=>[item.title,item.href])
    if (dialog.open) findCommands()
  }).catch(()=>{})
  findCommands()
  field.focus()
}
field.oninput=findCommands
dialog.addEventListener('click',e=>{
  if(e.target===dialog || e.target.closest('[aria-label="Close search"]'))dialog.close()
})
field.addEventListener('keydown',e=>{
  if (e.isComposing) return
  if (e.key==='Enter') { e.preventDefault(); choices[active]?.click() }
  if (e.key==='ArrowDown'||e.key==='ArrowUp') {
    e.preventDefault()
    highlight(active+(e.key==='ArrowDown'?1:-1))
  }
})
const dayFormat=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})
let tooltipTimer, detailTimer
function hideDay() {
  clearTimeout(tooltipTimer)
  clearTimeout(detailTimer)
  const tip=$('.calendar-tooltip')
  if(tip) tip.hidden=true
}
function selectDay(el, hover=false) {
  const board=el.closest('#calendar-app')
  if(!board || board.classList.contains('playing-snake')) return
  clearTimeout(tooltipTimer)
  clearTimeout(detailTimer)
  const tip=$('.calendar-tooltip',board)
  const smooth=hover && root.dataset.motion==='full'
  const position=()=>{
    const cell=el.getBoundingClientRect(), bounds=board.getBoundingClientRect()
    const center=cell.left+cell.width/2-bounds.left
    const left=Math.max(0,Math.min(center-tip.offsetWidth/2,bounds.width-tip.offsetWidth))
    const above=cell.top>=tip.offsetHeight+10
    const top=above ? cell.top-bounds.top-tip.offsetHeight-7 : cell.bottom-bounds.top+7
    tip.style.transform='translate3d('+left+'px,'+top+'px,0)'
    tip.style.setProperty('--tip-anchor',(center-left)+'px')
    tip.dataset.side=above?'above':'below'
  }
  const describe=()=>{
    if(!el.isConnected || board.classList.contains('playing-snake')) return
    const old=$('.heat-cell[tabindex="0"]',board)
    if(old) old.tabIndex=-1
    el.tabIndex=0
    $('.calendar-hint',board).textContent=el.getAttribute('aria-label')
    const time=$('time',tip)
    time.dateTime=el.dataset.date
    time.textContent=dayFormat.format(new Date(el.dataset.date+'T00:00:00Z'))
    const count=Number(el.dataset.count)
    $('strong',tip).textContent=count===1?'1 contribution':count+' contributions'
    tip.hidden=false
    position()
  }
  // Follow the pointer immediately. Skip text swaps for days crossed in passing.
  tip.classList.toggle('gliding',smooth && !tip.hidden)
  if (smooth && !tip.hidden) {
    position()
    detailTimer=setTimeout(describe,65)
  } else describe()
}
document.addEventListener('preferences-change',hideDay)
document.addEventListener('portfolio-leave',hideDay)
for(const type of ['pointerover','focusin']) document.addEventListener(type,e=>{
  if(e.target.matches?.('.heat-cell')) selectDay(e.target,type==='pointerover'&&e.pointerType==='mouse')
  else if(e.target.closest?.('.calendar-tooltip')) clearTimeout(tooltipTimer)
})
document.addEventListener('pointerout',e=>{
  if(e.pointerType==='touch' || !e.target.closest?.('.heat-cell,.calendar-tooltip')) return
  if(!e.relatedTarget?.closest?.('.heat-cell,.calendar-tooltip')) {
    clearTimeout(tooltipTimer)
    tooltipTimer=setTimeout(hideDay,120)
  }
})
document.addEventListener('focusout',e=>{if(e.target.matches?.('.heat-cell')&&!e.relatedTarget?.matches?.('.heat-cell'))hideDay()})
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.heat-cell,.calendar-tooltip'))hideDay()})
document.addEventListener('scroll',e=>{if(e.target.matches?.('.calendar-scroll'))hideDay()},true)
window.addEventListener('resize',hideDay)
document.addEventListener('keydown',e=>{
 if(e.key==='Escape')hideDay()
 if(e.key==='/'&&!e.metaKey&&!e.altKey&&!e.ctrlKey&&!dialog.open&&!e.target.closest('input,textarea,select,[contenteditable=true]')){e.preventDefault();search();return}
 if(e.target.matches('.archive-tabs [role=tab]') && ['ArrowRight','ArrowLeft','Home','End'].includes(e.key)){
  e.preventDefault();const tabs=all('[role=tab]',e.target.parentElement);const current=tabs.indexOf(e.target)
  const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(current+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length
  tabs[next].click();tabs[next].focus();return
 }
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();search();return}
 if(e.key==='Escape'&&!dialog.open){if($('.hero-links[open]')) closeSocial(true);else if(nav.classList.contains('is-open')){showMenu(false);menu.focus()}}
 const by={ArrowRight:7,ArrowLeft:-7,ArrowDown:1,ArrowUp:-1}
 if(e.target.matches('.heat-cell') && (Object.hasOwn(by,e.key)||e.key==='Home'||e.key==='End')){
  e.preventDefault();const days=all('.heat-cell',e.target.parentElement)
  const next=e.key==='Home'?0:e.key==='End'?days.length-1:days.indexOf(e.target)+by[e.key]
  days[Math.min(days.length-1,Math.max(0,next))].focus()
 }
})
document.addEventListener('click',e=>{
 const el=e.target

 if(!el.closest('.hero-links')) closeSocial()
 if(el.closest('.mobile-menu-trigger')){showMenu(!nav.classList.contains('is-open'));return}
 if(!el.closest('.desktop-nav')) showMenu(false)
 const copy=el.closest('[aria-label="Copy email address"]');if(copy)return copyEmail(copy)
 const day=el.closest('.heat-cell');if(day)return selectDay(day)
 const a=el.closest('a[href]');if(!a||a.target||a.hasAttribute('download')||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return
 const url=new URL(a.href);if(url.origin!==location.origin||!url.pathname.endsWith('/')||url.search)return
 e.preventDefault();go(url)
})
currentPage()

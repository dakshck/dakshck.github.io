const puneTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
})
const puneDate = new Intl.DateTimeFormat('en-GB', {
  timeZone:'Asia/Kolkata', weekday:'short', day:'numeric', month:'short'
})
const visitorRange = new Intl.DateTimeFormat(undefined, {
  weekday:'short', hour:'numeric', minute:'2-digit', timeZoneName:'short'
})

function updateRing(avatar) {
  const days = Array.from(document.querySelectorAll('.heat-cell')).slice(-30)
  if (!days.length) return
  const ring = avatar.querySelector('.activity-ring')
  const total = days.reduce((sum, day) => sum + Number(day.dataset.count), 0)
  const peak = Math.max(1, ...days.map(day => Number(day.dataset.count)))
  const segments = days.map((day, i) => {
    const segment = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
    segment.setAttribute('cx', '42')
    segment.setAttribute('cy', '42')
    segment.setAttribute('r', '40')
    segment.setAttribute('transform', 'rotate(' + (i * 12 - 89) + ' 42 42)')
    const count = Number(day.dataset.count)
    if (count > 0) {
      segment.style.stroke = 'var(--foreground)'
      segment.style.opacity = .42 + .58 * count / peak
    }
    return segment
  })
  ring.replaceChildren(...segments)
  const date = day => new Date(day.dataset.date + 'T00:00:00Z').toLocaleDateString('en-US', {
    month:'short',day:'numeric',timeZone:'UTC'
  })
  const tip = avatar.querySelector('#activity-tip')
  tip.querySelector('strong').textContent = total + (total === 1?' contribution':' contributions') + ' in 30 days'
  tip.querySelector('.activity-period span').textContent = date(days[0])+' – '+date(days.at(-1))
  tip.querySelector('.activity-days').replaceChildren(...days.map(day=>{
    const bar=document.createElement('i')
    const count=Number(day.dataset.count)
    if(count) bar.style.height=Math.round(5+22*count/peak)+'px'
    return bar
  }))
}

export function setupHero() {
  const location = document.querySelector('.kicker-location')
  if (!location) return
  const avatar = document.querySelector('.activity-avatar')
  const portrait = avatar.querySelector('button')
  const tip = avatar.querySelector('#activity-tip')
  const clock = location.querySelector('time')
  const dial = location.querySelector('.local-dial')
  const date = location.querySelector('.local-date')
  const visitor = location.querySelector('.visitor-hours')
  const controller = new AbortController()
  const options = {signal: controller.signal}
  const summary=location.querySelector('summary')
  const panel=location.querySelector('.local-panel')
  let panelAnimation
  function showLocation(open) {
    const animate=document.documentElement.dataset.motion==='full' && !matchMedia('(prefers-reduced-motion:reduce)').matches
    const height=location.open?panel.getBoundingClientRect().height:0
    const opacity=location.open?getComputedStyle(panel).opacity:0
    panelAnimation?.cancel()
    delete location.dataset.closing
    if (!animate) { location.open=open; return }
    location.open=true
    const full=panel.getBoundingClientRect().height
    const styles=getComputedStyle(panel)
    const expanded={height:full+'px',opacity:1,marginTop:styles.marginTop,paddingTop:styles.paddingTop,paddingBottom:styles.paddingBottom}
    const collapsed={height:'0px',opacity:0,marginTop:'0px',paddingTop:'0px',paddingBottom:'0px'}
    if (!open) location.dataset.closing='true'
    panel.style.overflow='hidden'
    panelAnimation=panel.animate([
      {...(height?expanded:collapsed),height:height+'px',opacity},
      open?expanded:collapsed
    ],{duration:open?340:260,easing:'cubic-bezier(.2,.75,.25,1)'})
    panelAnimation.onfinish=()=>{
      location.open=open
      panel.style.removeProperty('overflow')
      delete location.dataset.closing
      panelAnimation=null
    }
  }
  summary.addEventListener('click',event=>{
    event.preventDefault()
    showLocation(!location.open || location.hasAttribute('data-closing'))
  },options)

  function tick() {
    const now = new Date()
    const [hour, minute] = puneTime.format(now).split(':').map(Number)
    location.classList.toggle('in-hours', hour >= 17 && hour < 21)
    clock.dateTime = now.toISOString()
    clock.textContent = (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' am' : ' pm')
    date.textContent = puneDate.format(now) + ' · UTC+05:30'
    dial.style.setProperty('--hour-angle', ((hour % 12) * 30 + minute / 2) + 'deg')
    dial.style.setProperty('--minute-angle', (minute * 6) + 'deg')
    dial.hidden = false
    // Both endpoints use the current calendar date in Pune, even across midnight in the visitor's zone.
    const puneDay = new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10)
    const start = new Date(puneDay + 'T17:00:00+05:30')
    const end = new Date(puneDay + 'T21:00:00+05:30')
    visitor.hidden = start.getTimezoneOffset() === -330 && end.getTimezoneOffset() === -330
    if (!visitor.hidden) visitor.textContent = visitorRange.formatRange(start, end) + ' for you'
  }
  tick()
  const timer = setInterval(tick, 15000)
  location.addEventListener('toggle', tick, options)
  document.addEventListener('visibilitychange', tick, options)
  let labels
  function syncCalendar() {
    updateRing(avatar)
    labels?.disconnect()
    const strip=document.querySelector('.calendar-scroll')
    if (!strip || !window.IntersectionObserver) return
    // Keep partial month names out of the right-aligned viewport.
    labels = new IntersectionObserver(entries=>{
      for(const e of entries) e.target.style.visibility=e.intersectionRatio<.98?'hidden':''
    },{root:strip,threshold:.98})
    strip.querySelectorAll('.calendar-months span').forEach(el=>labels.observe(el))
  }
  syncCalendar()
  document.querySelector('#calendar-app')?.addEventListener('calendar-ready',syncCalendar,options)

  function showTip(show) {
    tip.hidden = !show
    portrait.setAttribute('aria-expanded', String(show))
    if (show) avatar.closest('.introduction').querySelector('.hero-links').open = false
  }
  let pinned = false
  const hide = () => { pinned=false; showTip(false) }
  avatar.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse') showTip(true)
  }, options)
  avatar.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse' && !pinned && !tip.contains(document.activeElement)) hide()
  }, options)
  portrait.addEventListener('click', () => {
    pinned = !pinned
    showTip(pinned)
  }, options)
  tip.addEventListener('click',hide,options)
  function dismiss(event) {
    if (!avatar.contains(event.target)) hide()
  }
  document.addEventListener('pointerdown', dismiss, options)
  document.addEventListener('focusin', dismiss, options)
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return
    if (tip.contains(document.activeElement)) portrait.focus()
    hide()
    if (location.open) {
      showLocation(false)
      summary.focus()
    }
  }, options)
  return () => {
    panelAnimation?.cancel()
    labels?.disconnect()
    clearInterval(timer)
    controller.abort()
  }
}

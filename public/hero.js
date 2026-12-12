const puneTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
})
const contactStart = 17
const contactEnd = 21
const isContactHour = hour => hour >= contactStart && hour < contactEnd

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
  const hours = location.querySelector('.local-hours')
  const controller = new AbortController()
  const options = {signal: controller.signal}

  function tick() {
    const now = new Date()
    const [hour, minute] = puneTime.format(now).split(':').map(Number)
    clock.dateTime = now.toISOString()
    clock.textContent = (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' am' : ' pm')
    location.querySelector('summary').setAttribute('aria-label', 'Pune, ' + clock.textContent + ' IST. Contact hours')
    location.classList.toggle('in-hours', isContactHour(hour))
    hours.querySelector('.current-hour')?.classList.remove('current-hour')
    hours.children[hour].classList.add('current-hour')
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
    if (show) { location.open = false; avatar.closest('.introduction').querySelector('.hero-links').open = false }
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
    if (!location.contains(event.target)) location.open = false
    if (!avatar.contains(event.target)) hide()
  }
  document.addEventListener('pointerdown', dismiss, options)
  document.addEventListener('focusin', dismiss, options)
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return
    if (tip.contains(document.activeElement)) portrait.focus()
    hide()
    if (location.open) {
      location.open = false
      location.querySelector('summary').focus()
    }
  }, options)
  return () => {
    labels?.disconnect()
    clearInterval(timer)
    controller.abort()
  }
}

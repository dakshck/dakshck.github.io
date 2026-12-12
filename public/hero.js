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
  const last = days.at(-1).dataset.date
  const date = new Date(last + 'T00:00:00Z').toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', timeZone: 'UTC'
  })
  avatar.querySelector('#activity-tip').textContent =
    total + (total === 1 ? ' contribution' : ' contributions') + ' · 30 days through ' + date
}

export function setupHero() {
  const location = document.querySelector('.kicker-location')
  if (!location) return
  const avatar = document.querySelector('.activity-avatar')
  const portrait = avatar.querySelector('button')
  const tip = avatar.querySelector('#activity-tip')
  const clock = location.querySelector('time')
  const sun = location.querySelector('circle')
  const hours = location.querySelector('.local-hours')
  const controller = new AbortController()
  const options = {signal: controller.signal}
  for (let hour = 0; hour < 24; hour++) {
    const tick = document.createElement('i')
    if (isContactHour(hour)) tick.className = 'contact-hour'
    hours.append(tick)
  }

  function tick() {
    const now = new Date()
    const [hour, minute] = puneTime.format(now).split(':').map(Number)
    clock.dateTime = now.toISOString()
    clock.textContent = (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' am' : ' pm')
    location.querySelector('summary').setAttribute('aria-label', 'Pune, ' + clock.textContent + ' IST. Contact hours')
    location.classList.toggle('in-hours', isContactHour(hour))
    const angle = (hour + minute / 60) * Math.PI / 24
    sun.setAttribute('cx', 17 - 15 * Math.cos(angle))
    sun.setAttribute('cy', 17 - 15 * Math.sin(angle))
    hours.querySelector('.current-hour')?.classList.remove('current-hour')
    hours.children[hour].classList.add('current-hour')
  }
  tick()
  const timer = setInterval(tick, 15000)
  location.addEventListener('toggle', tick, options)
  document.addEventListener('visibilitychange', tick, options)
  updateRing(avatar)
  document.querySelector('#calendar-app')?.addEventListener('calendar-ready', () => updateRing(avatar), options)

  function showTip(show) {
    tip.hidden = !show
    portrait.setAttribute('aria-expanded', String(show))
    if (show) location.open = false
  }
  portrait.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse') showTip(true)
  }, options)
  portrait.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse') showTip(false)
  }, options)
  portrait.addEventListener('focus', () => {
    if (portrait.matches(':focus-visible')) showTip(true)
  }, options)
  portrait.addEventListener('click', event => {
    if (event.pointerType !== 'mouse') showTip(tip.hidden)
    else showTip(true)
  }, options)
  portrait.addEventListener('blur', () => showTip(false), options)
  function dismiss(event) {
    if (!location.contains(event.target)) location.open = false
    if (!avatar.contains(event.target)) showTip(false)
  }
  document.addEventListener('pointerdown', dismiss, options)
  document.addEventListener('focusin', dismiss, options)
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return
    showTip(false)
    if (location.open) {
      location.open = false
      location.querySelector('summary').focus()
    }
  }, options)
  return () => {
    clearInterval(timer)
    controller.abort()
  }
}

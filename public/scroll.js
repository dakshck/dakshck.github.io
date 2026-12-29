const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const stepDuration = 165
let frame = 0
let start = 0
let target = 0
let startedAt = 0

function stop() {
  cancelAnimationFrame(frame)
  frame = 0
}

function advance(now) {
  const elapsed = Math.max(0, Math.min(1, (now - startedAt) / stepDuration))
  const eased = elapsed * (2 - elapsed)
  window.scrollTo({top:start + (target - start) * eased, behavior:'instant'})
  frame = elapsed < 1 ? requestAnimationFrame(advance) : 0
}

function onWheel(event) {
  const distance = Math.abs(event.deltaY)
  // Browsers with pixel-based wheel events report discrete mouse notches in fixed steps.
  // Leave precision deltas and their operating-system momentum entirely native.
  const notch = event.deltaMode !== 0 || (distance >= 80 && (distance % 40 === 0 || distance % 50 === 0))
  if (!notch || !event.cancelable || event.defaultPrevented || event.buttons || event.ctrlKey || event.metaKey ||
      event.shiftKey || event.deltaX || reducedMotion.matches || document.documentElement.dataset.motion !== 'full' ||
      event.target.closest?.('input,textarea,select,[contenteditable=true],dialog,[role=dialog],.article-contents,.calendar-scroll,.snake-board,.desktop-nav.is-open,pre,table')) {
    stop()
    return
  }
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1
  const delta = event.deltaY * unit
  const limit = Math.max(0, document.scrollingElement.scrollHeight - innerHeight)
  start = scrollY
  const base = frame && Math.sign(target - start) === Math.sign(delta) ? target : start
  target = Math.max(0, Math.min(limit, base + delta))
  if (Math.abs(target - start) < 1) {
    stop()
    return
  }
  event.preventDefault()
  startedAt = performance.now()
  if (!frame) frame = requestAnimationFrame(advance)
}

window.addEventListener('wheel',onWheel,{passive:false})
for (const event of ['touchstart','pointerdown','keydown','resize','pagehide']) {
  window.addEventListener(event,stop,{passive:true})
}
document.addEventListener('preferences-change',stop)
document.addEventListener('portfolio-leave',stop)
reducedMotion.addEventListener('change',stop)

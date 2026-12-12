// One label for the whole page, including controls that hydrate after first paint.
const bubble=document.createElement('div')
bubble.className='site-hint'
bubble.setAttribute('aria-hidden','true')
document.body.append(bubble)
let anchor, timer
function hide() {
  clearTimeout(timer)
  anchor=null
  bubble.classList.remove('visible')
}
function show() {
  if (!anchor?.isConnected || !anchor.dataset.tip) return hide()
  bubble.textContent=anchor.dataset.tip
  const rect=anchor.getBoundingClientRect()
  const x=rect.left+(rect.width-bubble.offsetWidth)/2
  const y=rect.top-bubble.offsetHeight-6
  bubble.style.left=Math.max(8,Math.min(x,document.documentElement.clientWidth-bubble.offsetWidth-8))+'px'
  bubble.style.top=(y>8?y:rect.bottom+6)+'px'
  bubble.classList.add('visible')
}
function enter(event) {
  if (event.pointerType==='touch') return
  const target=event.target.closest('[data-tip]')
  if (!target || target===anchor || (event.type==='focusin' && !event.target.matches(':focus-visible'))) return
  hide()
  anchor=target
  timer=setTimeout(show,event.type==='focusin'?0:240)
}
function leave(event) {
  if (anchor?.contains(event.target) && !anchor.contains(event.relatedTarget)) hide()
}
for (const type of ['pointerover','focusin']) document.addEventListener(type,enter)
for (const type of ['pointerout','focusout']) document.addEventListener(type,leave)
document.addEventListener('keydown',e=>{if (e.key==='Escape') hide()})
document.addEventListener('pointerdown',hide)
document.addEventListener('scroll',hide,true)
window.addEventListener('resize',hide)
window.addEventListener('blur',hide)

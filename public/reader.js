export function setupReader(article) {
  let progress=article.querySelector('.reading-progress')
  if (!progress) {
    progress=document.createElement('div')
    progress.className='reading-progress'
    progress.setAttribute('aria-hidden','true')
    article.prepend(progress)
  }
  const contents=article.querySelector('.article-contents'), body=article.querySelector('.story-text')
  const links=[...(contents?.querySelectorAll('nav a') || [])]
  const headings=links.map(link=>document.getElementById(decodeURIComponent(link.hash.slice(1))))
  const counter=contents?.querySelector('.section-position')
  const accents=article.querySelector('.reader-accents input')
  if (accents) {
    try { accents.checked=localStorage.getItem('dakshck-reader-accents')==='off' } catch {}
    accents.addEventListener('change',()=>{
      try { localStorage.setItem('dakshck-reader-accents',accents.checked?'off':'on') } catch {}
    })
  }
  const desktop=matchMedia('(min-width:1180px)')
  const life=new AbortController(), options={signal:life.signal}, passive={passive:true,...options}
  let frame=0, pinned=null, active=-1
  let scrollLimit=0, readingEnd=0

  function paint() {
    frame=0
    const fraction = readingEnd > 0 ? Math.min(1,Math.max(0,scrollY / readingEnd)) : 0
    progress.style.transform = 'scaleX(' + fraction + ')'
    if (!contents || !links.length) return
    const atEnd=scrollLimit>0 && scrollY>=scrollLimit-2
    const index=pinned ?? (atEnd ? links.length-1 : Math.max(0,headings.findLastIndex(h=>h && h.getBoundingClientRect().top<=innerHeight*.32)))
    if (index!==active) {
      active=index
      links.forEach((link,i)=>i===index?link.setAttribute('aria-current','location'):link.removeAttribute('aria-current'))
      counter.textContent=(index+1)+' / '+links.length
    }
    if (contents.open) {
      contents.style.setProperty('--marker-top',links[index].offsetTop+'px')
      contents.style.setProperty('--marker-height',links[index].offsetHeight+'px')
    }
  }
  function schedule() { if (!frame) frame=requestAnimationFrame(paint) }
  function resize() {
    if (contents && desktop.matches) {
      // A tall index travels with the page until its final link fits on screen.
      const space = innerHeight - contents.offsetHeight
      const top = space >= 48 ? space / 2 : space - 24
      contents.style.setProperty('--index-top',top + 'px')
    }
    scrollLimit = Math.max(0,document.scrollingElement.scrollHeight - innerHeight)
    const articleEnd = article.getBoundingClientRect().bottom + scrollY - innerHeight
    // A short article still starts at zero and advances as the reader moves through the page.
    readingEnd = Math.min(scrollLimit, Math.max(innerHeight, articleEnd))
    progress.hidden = scrollLimit === 0
    schedule()
  }
  function layout() { if (contents) contents.open=desktop.matches;resize() }
  function release() { pinned=null }
  layout()
  const observer=new ResizeObserver(resize)
  if (contents) observer.observe(contents)
  observer.observe(body)
  observer.observe(document.body)
  desktop.addEventListener('change',layout,options)
  window.addEventListener('resize',resize,passive)
  window.addEventListener('scroll',schedule,passive)
  for (const event of ['touchstart','keydown','pointerdown','wheel']) window.addEventListener(event,release,passive)
  contents?.addEventListener('toggle',schedule,options)
  contents?.addEventListener('click',event=>{
    const link=event.target.closest('a')
    if (!link) return
    pinned=links.indexOf(link)
    if (!desktop.matches) contents.open=false
    schedule()
  },options)
  document.addEventListener('portfolio-leave',()=>{
    observer.disconnect()
    life.abort()
    cancelAnimationFrame(frame)
  },{once:true})
}

// The audio loop and this read-only ListenBrainz widget have independent lifecycles.
export function observePresence(host) {
  let timer, intersecting=false, lastFetch=0
  const clock=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')
  function paint() {
    const time=host.querySelector('time[datetime]')
    if(time && !time.dataset.localized) {
      const date=new Date(time.dateTime)
      if(Number.isFinite(date.getTime())) time.textContent=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}).format(date)
      time.dataset.localized='true'
    }
    const bar=host.querySelector('.presence-timeline')
    if(!bar) return
    const ms=Math.min(Number(bar.dataset.duration),Number(bar.dataset.position)+Math.max(0,Date.now()-Number(bar.dataset.observed)))
    bar.querySelector('progress').value=ms
    bar.querySelector('.presence-elapsed').textContent=clock(ms)
  }
  function tick(force=false){
    paint()
    if(!lastFetch) lastFetch=Date.now()
    else if((force || Date.now()-lastFetch>=10000) && host.dataset.mounted){
      lastFetch=Date.now()
      window.dispatchEvent(new Event('spotify-refresh'))
    }
  }
  function sync(){
    clearInterval(timer)
    if(!document.hidden && intersecting){tick(true);timer=setInterval(tick,1000)}
  }
  const intersection=new IntersectionObserver(([entry])=>{intersecting=entry.isIntersecting;sync()})
  intersection.observe(host)
  document.addEventListener('visibilitychange',sync)
  return ()=>{intersection.disconnect();clearInterval(timer);document.removeEventListener('visibilitychange',sync)}
}

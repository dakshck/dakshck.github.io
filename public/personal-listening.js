import {lookup} from './presence.js'

const formatTime=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
const normalize=value=>(value||'').normalize('NFKC').trim().toLowerCase()
const recordKey=track=>JSON.stringify([track.title,track.artist,track.album,track.url])

async function playerFor(track) {
  const id=/^https:\/\/open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/([\da-zA-Z]{22})(?:[/?#]|$)/.exec(track.url||'')?.[1]
  if (id) return {src:'https://open.spotify.com/embed/track/'+id,provider:'Spotify'}
  // Scrobbles can carry just an artist and a title. Match a recording before embedding it.
  const songs=(await lookup(track.artist,track.title,'song'))
    .filter(song=>normalize(song.trackName)===normalize(track.title))
  const match=songs.find(song=>normalize(song.collectionName)===normalize(track.album)) || (songs.length===1?songs[0]:null)
  if (!match?.trackViewUrl) return
  const url=new URL(match.trackViewUrl)
  if (url.origin!=='https://music.apple.com' || !/^\/\w{2}\/(album|song)\//.test(url.pathname)) return
  url.hostname='embed.music.apple.com'
  url.searchParams.delete('uo')
  return {src:url.href,provider:'Apple Music'}
}

async function fetchHistory(listener) {
  try {
    const response=await fetch('/api/spotify/?history=1',{signal:AbortSignal.timeout(6500)})
    if (response.ok) {
      const data=await response.json()
      if (Array.isArray(data?.items)) return data.items
    }
  } catch { /* Try the profile directly if the server could not reach it. */ }
  const url='https://api.listenbrainz.org/1/user/'+encodeURIComponent(listener)+'/listens?count=5'
  const response=await fetch(url,{signal:AbortSignal.timeout(7000),referrerPolicy:'no-referrer'})
  if (!response.ok) throw Error('Listening history unavailable')
  const {payload}=await response.json()
  return payload.listens.map(({track_metadata:m,listened_at})=>({
    title:m.track_name,artist:m.artist_name,album:m.release_name,
    played_at:new Date(listened_at*1000).toISOString(),url:m.additional_info?.origin_url
  }))
}

export function setupListening(section) {
  const card=section.querySelector('#spotify-app')
  const player=section.querySelector('.track-player')
  const history=section.querySelector('.listen-history')
  const list=history.querySelector('ol')
  let latest=[],visible=false,disposed=false,loading=false,nextHistory=0
  let activeKey='',retryPlayer=0
  function currentTrack() {
    const cover=card.querySelector('.presence-cover')
    if (!cover) return latest[0]
    return {...cover.dataset,url:card.querySelector('.presence-open')?.href}
  }
  async function updatePlayer() {
    const track=currentTrack()
    if (disposed || !visible || document.hidden) return
    if (!track) {
      activeKey=''
      player.hidden=true
      player.replaceChildren()
      return
    }
    const key=recordKey(track)
    if (key===activeKey && Date.now()<retryPlayer) return
    if (key!==activeKey) {
      player.hidden=true
      player.replaceChildren()
    }
    activeKey=key
    retryPlayer=Infinity
    let match
    try {match=await playerFor(track)} catch { /* The source link stays available. */ }
    if (disposed || key!==activeKey) return
    if (!match) { retryPlayer=Date.now()+120000; return }
    const frame=document.createElement('iframe')
    frame.src=match.src
    frame.title=track.title+' by '+track.artist+' on '+match.provider
    frame.loading='lazy'
    frame.allow='encrypted-media; fullscreen; picture-in-picture'
    frame.referrerPolicy='strict-origin-when-cross-origin'
    frame.height=match.provider==='Spotify'?'152':'175'
    player.replaceChildren(frame)
    player.hidden=false
  }
  const cacheKey="dakshck:history:"+card.dataset.listener
  function showHistory(items) {
    latest=items
    const rows=items.map(track=>{
      const row=document.createElement('li')
      const title=document.createElement('strong')
      const artist=document.createElement('span')
      title.textContent=track.title
      artist.textContent=track.artist
      row.append(title,artist)
      if (track.played_at && Number.isFinite(Date.parse(track.played_at))) {
        const time=document.createElement('time')
        time.dateTime=track.played_at
        time.textContent=formatTime.format(new Date(track.played_at))
        row.append(time)
      }
      return row
    })
    list.replaceChildren(...rows)
    history.hidden=!rows.length
  }
  try {
    const cached=JSON.parse(sessionStorage.getItem(cacheKey))
    if (Array.isArray(cached?.items) && Date.now()-cached.at<86400000) showHistory(cached.items)
  } catch {}
  async function refresh() {
    if (!visible || disposed || document.hidden) return
    void updatePlayer()
    if (loading || Date.now()<nextHistory) return
    loading=true
    nextHistory=Date.now()+60000
    try {
      const items=await fetchHistory(card.dataset.listener)
      if (disposed) return
      showHistory(items)
      try { sessionStorage.setItem(cacheKey,JSON.stringify({at:Date.now(),items})) } catch {}
      void updatePlayer()
    } catch { nextHistory=Date.now()+15000 }
    finally {loading=false}
  }
  const tracks=new MutationObserver(updatePlayer)
  tracks.observe(card,{childList:true,subtree:true,attributeFilter:['href','data-title','data-artist','data-album']})
  const viewport=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;void refresh()})
  viewport.observe(section)
  const timer=setInterval(refresh,15000)
  document.addEventListener('visibilitychange',refresh)
  document.addEventListener('portfolio-leave',()=>{
    disposed=true
    tracks.disconnect()
    viewport.disconnect()
    clearInterval(timer)
    document.removeEventListener('visibilitychange',refresh)
  },{once:true})
}

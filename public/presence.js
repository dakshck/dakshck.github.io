// Live events announce new listens. The status endpoint also detects when a
// playing-now record expires without a corresponding event.
const covers = new Map()
const normalize = text => text?.normalize('NFKC').trim().toLowerCase().replace(/[’‘]/g, "'")
const release = text => normalize(text)?.replace(/\s+-\s+(single|ep)$/, '')
const credits = text => normalize(text)?.replace(/\s*[,&]\s*|\s+(?:and|feat\.?|ft\.?)\s+/g, ',')
const dateFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
})

function updateTime(host) {
  const time = host.querySelector('.presence-time')
  if (!time) return
  const date = new Date(time.dateTime)
  if (!Number.isFinite(date.getTime())) return
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000))
  let label = 'just now'
  if (minutes >= 1440) label = Math.floor(minutes / 1440) + 'd ago'
  else if (minutes >= 60) label = Math.floor(minutes / 60) + 'h ago'
  else if (minutes) label = minutes + 'm ago'
  if (host.closest('.personal-listening')) label=dateFormat.format(date)
  if (time.textContent !== label) {
    time.dataset.tip = dateFormat.format(date)
    time.textContent = label
  }
}

export async function lookup(artist, name, entity) {
  const params = new URLSearchParams({
    term: artist + ' ' + name, entity, limit: '12'
  })
  const response = await fetch('https://itunes.apple.com/search?' + params, {
    signal: AbortSignal.timeout(4500), referrerPolicy: 'no-referrer'
  })
  if (!response.ok) return []
  const {results} = await response.json()
  return results.filter(item => credits(item.artistName) === credits(artist))
}

async function catalogCover({ artist, title, album }) {
  // A single can appear under a soundtrack or another release in the catalogue.
  // Prefer its exact release, then match the recording by artist and title.
  let match
  if (album && release(album) !== release(title)) {
    const albums = await lookup(artist, album, 'album')
    match = albums.find(item => release(item.collectionName) === release(album))
  }
  if (!match) {
    const songs = (await lookup(artist, title, 'song'))
      .filter(item => normalize(item.trackName) === normalize(title))
    match = songs.find(item => release(item.collectionName) === release(album)) || songs[0]
  }
  const url = match?.artworkUrl100
  if (url && /^https:\/\/is\d+(-ssl)?\.mzstatic\.com\//.test(url)) {
    return url.replace('/100x100bb.', '/200x200bb.')
  }
}

function coverKey(cover) {
  const {artist, album, title, image} = cover.dataset
  return JSON.stringify([normalize(artist), normalize(album), normalize(title), image])
}

async function loadCover(cover, key) {
  const metadata = {...cover.dataset}
  const img = cover.querySelector('img')
  const cached = covers.get(key)

  async function decode(url) {
    if (!url) throw Error('No artwork')
    const candidate = new Image()
    candidate.referrerPolicy = 'no-referrer'
    candidate.src = url
    await candidate.decode()
    return url
  }

  // Use available metadata first. A slow archive redirect should not leave
  // the artwork empty on a new track.
  const primary = (cached || metadata.image) && decode(cached || metadata.image)
  let url
  try {
    if (primary) {
      url = await Promise.race([primary.catch(() => null), new Promise(resolve => setTimeout(resolve, 900))])
    }
    if (!url) {
      const fallback = catalogCover(metadata).then(decode)
      url = primary ? await Promise.any([primary, fallback]) : await fallback
    }
  } catch {
    // Keep the locally drawn record when the catalogue has no matching art.
    covers.delete(key)
    return
  }
  if (covers.size >= 24) covers.delete(covers.keys().next().value)
  covers.set(key, url)
  if (!cover.isConnected || coverKey(cover) !== key) return
  img.src = url
  cover.classList.add('has-cover')
}

export function observePresence(host) {
  let visible = false
  let stopped = false
  let timer, socket, currentCover, currentKey, retryAt
  const refresh = () => window.dispatchEvent(new Event('spotify-refresh'))
  const live = () => window.dispatchEvent(new Event('spotify-live'))

  function update() {
    const cover = host.querySelector('.presence-cover')
    if (cover) {
      // Leptos can reuse the same element across track changes.
      const key = coverKey(cover)
      if (cover !== currentCover || key !== currentKey) {
        currentCover = cover
        currentKey = key
        cover.classList.remove('has-cover')
        cover.querySelector('img').removeAttribute('src')
        retryAt = 0
      }
      if (!cover.classList.contains('has-cover') && Date.now() >= retryAt) {
        retryAt = Date.now() + 60000
        void loadCover(cover, key)
      }
    }
    updateTime(host)
  }

  const changes = new MutationObserver(update)
  changes.observe(host, {
    childList: true, subtree: true, attributeFilter: ['data-image', 'data-artist', 'data-title', 'data-album', 'datetime']
  })
  const active = () => visible && !document.hidden && !stopped

  async function connect() {
    try {
      const {io} = await import('/socket.io.js')
      if (!active() || socket) return
      socket = io('https://listenbrainz.org', {
        transports: ['websocket'], reconnectionAttempts: 3, timeout: 7000
      })
      socket.on('connect', () => socket.emit('json', {user: host.dataset.listener}))
      socket.on('playing_now', live)
      socket.on('listen', live)
    } catch {
      // Polling remains active if the event stream is unavailable.
    }
  }

  function sync() {
    clearInterval(timer)
    if (!active()) {
      socket?.disconnect()
      socket = null
      return
    }
    if (host.querySelector('.presence-track, .presence-message')) live()
    update()
    void connect()
    timer = setInterval(() => {
      update()
      refresh()
    }, host.dataset.webhook === 'on' ? 1200 : 2000)
  }

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    sync()
  })
  observer.observe(host)
  document.addEventListener('visibilitychange', sync)
  return () => {
    stopped = true
    sync()
    changes.disconnect()
    observer.disconnect()
    document.removeEventListener('visibilitychange', sync)
  }
}

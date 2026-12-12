import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { handle } from '../api/playback.js'

const cache = new Map()
const secret = randomBytes(32).toString('hex')
const endpoint = 'https://example.invalid/api/playback/'
const post = (eventName, time, key = secret) => handle(new Request(endpoint + '?key=' + key, {
  method: 'POST',
  body: JSON.stringify({
    eventName, time, data:{song:{
      parsed:{artist:'Artist', track:'Song', currentTime:51, duration:200,
        originUrl:'https://open.spotify.com/track/abc?si=private',
        trackArt:'https://i.scdn.co/image/cover'},
      metadata:{privateField:'omit'}
    }}
  })
}), cache, secret)
const get = () => handle(new Request(endpoint), cache, secret)

assert.equal((await get()).status,204)
const now = Date.now()
assert.equal((await post('nowplaying',now,'incorrect')).status,403)
assert.equal(cache.size,0)
assert.equal((await post('nowplaying',now)).status,200)
const playing = await (await get()).json()
assert.equal(playing.status,'playing')
assert.equal(playing.url,'https://open.spotify.com/track/abc')
assert.equal(playing.image,'https://i.scdn.co/image/cover')
assert.equal(playing.duration_ms,200000)
assert.ok(!JSON.stringify(playing).includes('private'))
await post('paused',now+100)
await post('nowplaying',now)
await post('scrobble',now+200)
assert.equal((await (await get()).json()).status,'recent')
await post('resumedplaying',now+300)
assert.equal((await (await get()).json()).status,'playing')
for (const item of cache.values())item.time=now-300000
assert.equal((await get()).status,204)
assert.equal((await handle(new Request(endpoint),cache,'')).status,404)
console.log('Webhook access, playback, pause, resume, event ordering, expiry and metadata checks passed.')

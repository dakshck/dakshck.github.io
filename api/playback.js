// Optional Web Scrobbler events. Vercel's regional Runtime Cache shares a
// short-lived snapshot between function instances. History stays in Rust.
import { timingSafeEqual } from 'node:crypto'
import { getCache } from '@vercel/functions'

const snapshot = 'playback-v1'
const noStore = { 'Cache-Control': 'private, no-store' }
const reply = (status, body) => body
  ? Response.json(body, { status, headers: noStore })
  : new Response(null, { status, headers: noStore })

function field(value) {
  return typeof value === 'string' ? value.trim().slice(0, 300) : ''
}

function playback({eventName, time, data}) {
  if (!['nowplaying', 'resumedplaying', 'paused'].includes(eventName)) return
  if (!Number.isSafeInteger(time) || Math.abs(Date.now() - time) > 90000) return
  const { parsed, processed, metadata } = data?.song || {}
  if (!parsed || parsed.isScrobblingAllowed === false) return
  const title = field(processed?.track) || field(parsed.track)
  const artist = field(processed?.artist) || field(parsed.artist)
  if (!title || !artist) return
  const album = field(processed?.album) || field(parsed.album)
  const duration = Number(parsed.duration || processed?.duration)
  const seconds = duration > 0 && duration < 86400 ? Math.round(duration) : null
  const stopped = eventName === 'paused'
  const elapsed = Math.max(0, Number(parsed.currentTime) || 0)
  const ttl = stopped ? Math.max(600, seconds || 0) : Math.max(2, Math.ceil((seconds || 240) - elapsed))
  const url = field(parsed.originUrl).match(/^https:\/\/open\.spotify\.com\/track\/[A-Za-z0-9]+/)?.[0]
  const image = [parsed.trackArt, metadata?.trackArtUrl].map(field).find(link =>
    /^https:\/\/(i\.scdn\.co\/image\/|coverartarchive\.org\/release\/)/.test(link))
  return {time, ttl, song: {
    title, artist, album, url, image,
    status: stopped ? 'recent' : 'playing',
    duration_ms: seconds ? seconds * 1000 : undefined,
    played_at: stopped ? new Date(time).toISOString() : undefined
  }}
}

export async function handle(request, cache, secret) {
  if (!secret || secret.length < 32) return reply(404)
  if (request.method === 'GET') {
    const state = await cache.get(snapshot)
    return state?.time + state?.ttl * 1000 > Date.now() ? reply(200, state.song) : reply(204)
  }
  if (request.method !== 'POST') return reply(405)
  const key = Buffer.from(new URL(request.url).searchParams.get('key') || '')
  const expected = Buffer.from(secret)
  if (key.length !== expected.length || !timingSafeEqual(key, expected)) return reply(403)
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return reply(400)
  const state = playback(body)
  if (state) {
    const current = await cache.get(snapshot)
    if (!current || state.time >= current.time) {
      await cache.set(snapshot, state, {ttl: state.ttl})
    }
  }
  return reply(200)
}

export default {
  async fetch(request) {
    return handle(request, getCache(), process.env.SCROBBLER_WEBHOOK_SECRET)
  }
}

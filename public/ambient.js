// After Rain. Load the recording only after a visitor asks to hear it.
export function createAmbientPlayer() {
  const context = new AudioContext()
  const volume = context.createGain()
  volume.gain.value = 0
  volume.connect(context.destination)
  let recording

  async function start() {
    const res = await fetch('/after-rain.mp3')
    if (!res.ok) throw Error('Could not load the guitar recording')
    const source = context.createBufferSource()
    source.buffer = await context.decodeAudioData(await res.arrayBuffer())
    source.loop = true
    source.connect(volume)
    source.start()
  }

  return {
    async play() {
      await context.resume()
      if (context.state !== 'running') throw Error('Audio could not start')
      recording ??= start()
      try {
        await recording
      } catch (error) {
        recording = null
        await context.suspend()
        throw error
      }
      volume.gain.setTargetAtTime(.34, context.currentTime, .12)
    },
    async pause() {
      volume.gain.setTargetAtTime(0, context.currentTime, .045)
      await new Promise(resolve => setTimeout(resolve, 260))
      await context.suspend()
    },
    dispose() { void context.close() }
  }
}

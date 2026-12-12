// After Rain. Fetch the recording only when the audio context is running.
export function createAmbientPlayer() {
  const context = new AudioContext()
  const volume = context.createGain()
  volume.gain.value = 0
  const analyser = context.createAnalyser()
  analyser.fftSize = 2048
  analyser.smoothingTimeConstant = .68
  const samples = new Uint8Array(analyser.frequencyBinCount)
  const bands = [70,140,210,320,470,740,1240,2350].map(hz=>Math.round(hz*analyser.fftSize/context.sampleRate))
  volume.connect(analyser)
  analyser.connect(context.destination)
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
      volume.gain.setTargetAtTime(.5, context.currentTime, .12)
    },
    async pause() {
      volume.gain.setTargetAtTime(0, context.currentTime, .045)
      await new Promise(resolve => setTimeout(resolve, 260))
      await context.suspend()
    },
    draw(bars) {
      analyser.getByteFrequencyData(samples)
      bars.forEach((bar,i)=>{
        let peak=0
        for (let j=bands[i];j<bands[i+1];j++) peak=Math.max(peak,samples[j])
        bar.style.height=(3+Math.round(16*Math.pow(peak/255,2)))+'px'
      })
    }
  }
}

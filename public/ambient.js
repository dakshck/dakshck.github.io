// After Rain — 16 bars of soft electric piano, with a sparse second voice.
const beat = 60 / 68
const bars = [
  // bass, chord voicing, [beat offset, melody note, velocity]
  [38, [54, 57, 61, 64], [[1.5, 69, .72], [2.75, 66, .50]]],
  [37, [52, 57, 59, 64], [[.5, 64, .60], [3.5, 61, .41]]],
  [35, [50, 54, 57, 61], [[1, 62, .64], [1.75, 64, .47], [3, 66, .56]]],
  [31, [50, 54, 57, 59], [[2.5, 62, .44]]],
  [38, [52, 54, 57, 61], [[.5, 66, .67], [2, 69, .54], [3.25, 73, .38]]],
  [33, [49, 52, 59, 64], [[.75, 71, .47], [2, 69, .61]]],
  [35, [50, 54, 57, 61], [[1.5, 66, .45], [2.25, 64, .54]]],
  [31, [50, 54, 57, 59], [[.5, 62, .60]]],
  [40, [55, 59, 62, 66], [[1, 71, .48], [2.5, 69, .42]]],
  [42, [54, 57, 61, 64], [[.5, 66, .59], [3.25, 64, .48]]],
  [31, [50, 54, 59, 62], [[1, 62, .67], [2.5, 69, .53]]],
  [33, [52, 55, 59, 62], [[.5, 67, .48], [2, 64, .48]]],
  [35, [50, 54, 57, 61], [[.75, 66, .64], [2, 64, .46], [3.5, 62, .43]]],
  [37, [52, 57, 59, 64], [[1, 61, .56], [2.5, 64, .46]]],
  [31, [50, 54, 57, 59], [[.5, 62, .68], [1.75, 59, .53], [3, 57, .44]]],
  [33, [52, 57, 59, 62], [[2, 64, .37]]],
]

function room(context) {
  const reverb = context.createConvolver()
  const impulse = context.createBuffer(2, context.sampleRate * 3, context.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const samples = impulse.getChannelData(channel)
    let previous = 0
    for (let i = 0; i < samples.length; i++) {
      previous = .82 * previous + .18 * (Math.random() * 2 - 1)
      samples[i] = previous * Math.min(1, i / 900) * (1 - i / samples.length) ** 4
    }
  }
  reverb.buffer = impulse
  return reverb
}

export function createAmbientPlayer() {
  const context = new AudioContext()
  const master = context.createGain()
  const keys = context.createBiquadFilter()
  const wet = context.createGain()
  const reverb = room(context)
  master.gain.value = 0
  keys.type = 'lowpass'
  keys.frequency.value = 2350
  keys.Q.value = .35
  wet.gain.value = .27
  keys.connect(master)
  keys.connect(reverb).connect(wet).connect(master)
  master.connect(context.destination)
  const warm = context.createPeriodicWave(
    new Float32Array(6), new Float32Array([0, 1, .27, .12, .038, .015])
  )

  function note(midi, start, level, length, pan) {
    const frequency = 440 * 2 ** ((midi - 69) / 12)
    const stereo = context.createStereoPanner()
    stereo.pan.value = pan
    stereo.connect(keys)
    // A short tine attack decays into the much softer body of each note.
    function voice(ratio, peak, attack, tail) {
      const oscillator = context.createOscillator()
      const volume = context.createGain()
      if (ratio === 1) oscillator.setPeriodicWave(warm)
      oscillator.frequency.value = frequency * ratio
      volume.gain.setValueAtTime(0, start)
      volume.gain.linearRampToValueAtTime(peak, start + attack)
      volume.gain.exponentialRampToValueAtTime(peak * .24, start + tail * .33)
      volume.gain.exponentialRampToValueAtTime(.00001, start + tail)
      oscillator.connect(volume).connect(stereo)
      oscillator.start(start)
      oscillator.stop(start + tail + .02)
    }
    voice(1, level, midi < 48 ? .08 : .018, length)
    voice(2.004, level * .20, .009, length * .43)
    voice(4.012, level * .045, .006, .38)
  }

  let bar = 0
  let next = 0
  let timer
  function schedule() {
    if (context.state !== 'running') return
    next = Math.max(next, context.currentTime + .045)
    while (next < context.currentTime + 8) {
      const [bass, chord, melody] = bars[bar]
      note(bass, next, .17, 4.2, 0)
      chord.forEach((tone, i) => {
        const stagger = bar % 2 === 0 ? [.04, .09, .14, .22] : [.04, .1, .56, .61]
        note(tone, next + stagger[i], .093 - i * .009, 4.7, -.32 + i * .17)
      })
      for (const [offset, tone, velocity] of melody) {
        note(tone, next + beat * offset, .17 * velocity, 3.6, .22)
      }
      next += 4 * beat
      bar = (bar + 1) % bars.length
    }
  }
  return {
    async play() {
      await context.resume()
      if (context.state !== 'running') throw Error('Audio could not start')
      schedule()
      timer = setInterval(schedule, 2000)
      master.gain.setTargetAtTime(.30, context.currentTime, .1)
    },
    async pause() {
      clearInterval(timer)
      master.gain.setTargetAtTime(0, context.currentTime, .045)
      await new Promise(resolve => setTimeout(resolve, 260))
      await context.suspend()
    },
    dispose() {
      clearInterval(timer)
      void context.close()
    },
  }
}

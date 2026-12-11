// An original, quiet four-chord ambient sketch. No sampled or streamed music.
// Scheduled against the audio clock, so route changes cannot restart the loop.
export function createAmbientPlayer() {
    const context = new AudioContext();
    const master = context.createGain();
    const filter = context.createBiquadFilter();
    const delay = context.createDelay(1);
    const feedback = context.createGain();
    filter.type = 'lowpass';
    filter.frequency.value = 1400;
    master.gain.value = 0;
    delay.delayTime.value = .48;
    feedback.gain.value = .22;
    filter.connect(master);
    filter.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(master);
    master.connect(context.destination);
    const chords = [[50, 57, 60, 64], [53, 60, 64, 69], [48, 55, 60, 67], [55, 62, 65, 69]];
    let next = context.currentTime + .08;
    let disposed = false;
    function tone(midi, start, duration, volume, type = 'sine') {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = type;
        oscillator.frequency.value = 440 * 2 ** ((midi - 69) / 12);
        gain.gain.setValueAtTime(.0001, start);
        gain.gain.exponentialRampToValueAtTime(volume, start + .8);
        gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
        oscillator.connect(gain);
        gain.connect(filter);
        oscillator.start(start);
        oscillator.stop(start + duration + .1);
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    }
    function schedule() {
        if (disposed || context.state !== 'running')
            return;
        while (next < context.currentTime + 26) {
            chords.forEach((chord, index) => {
                const start = next + index * 8;
                chord.forEach((note, voice) => tone(note, start + voice * .17, 8.2, .11));
                tone(chord[2] + 12, start + 2, 4, .10);
                tone(chord[1] + 12, start + 5, 3.6, .075);
            });
            next += 32;
        }
    }
    const timer = window.setInterval(schedule, 4000);
    return {
        async play() {
            await context.resume();
            schedule();
            master.gain.cancelScheduledValues(context.currentTime);
            master.gain.setTargetAtTime(.28, context.currentTime, .25);
            if (context.state !== 'running')
                throw new Error('Audio is not running');
        },
        async pause() {
            master.gain.cancelScheduledValues(context.currentTime);
            master.gain.setTargetAtTime(0, context.currentTime, .09);
            await new Promise(resolve => setTimeout(resolve, 350));
            if (!disposed)
                await context.suspend();
        },
        dispose() { disposed = true; clearInterval(timer); void context.close(); },
    };
}

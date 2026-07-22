let audio: AudioContext | null = null

function ctx(): AudioContext | null {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
    return audio
  } catch {
    return null
  }
}

function note(freq: number, at: number, dur: number, type: OscillatorType, vol: number) {
  const ac = ctx()
  if (!ac) return
  const osc = ac.createOscillator()
  const gain = ac.createGain()
  osc.type = type
  osc.frequency.value = freq
  const t = ac.currentTime + at
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.015)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  osc.connect(gain).connect(ac.destination)
  osc.start(t)
  osc.stop(t + dur + 0.05)
}

export function useSounds() {
  const muted = useState('sounds-muted', () => {
    if (import.meta.client) return localStorage.getItem('sounds-muted') === '1'
    return false
  })

  function toggle() {
    muted.value = !muted.value
    localStorage.setItem('sounds-muted', muted.value ? '1' : '0')
  }

  /** Little click for picking tools/colors. */
  function tap() {
    if (muted.value) return
    note(660, 0, 0.08, 'sine', 0.12)
    note(880, 0.04, 0.08, 'sine', 0.08)
  }

  /** Soft pop for stamps and fills. */
  function pop() {
    if (muted.value) return
    note(320, 0, 0.1, 'triangle', 0.16)
    note(180, 0.03, 0.12, 'triangle', 0.1)
  }

  /** Cheerful arpeggio for saving. */
  function success() {
    if (muted.value) return
    const notes = [523.25, 659.25, 783.99, 1046.5]
    notes.forEach((f, i) => note(f, i * 0.09, 0.22, 'triangle', 0.14))
  }

  /** Gentle "nope" for the grown-ups gate. */
  function uhoh() {
    if (muted.value) return
    note(220, 0, 0.15, 'sine', 0.12)
    note(165, 0.12, 0.2, 'sine', 0.12)
  }

  return { muted, toggle, tap, pop, success, uhoh }
}

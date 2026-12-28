// Segment on the audio thread, independent of rendering or network stalls.
// The AudioContext supplies 16 kHz mono. Keep 240 ms before speech.
class ContinuousRecorder extends AudioWorkletProcessor {
  constructor() {
    super()
    this.audio = new Int16Array(160000)
    this.count = this.voiced = this.last = this.peak = this.frames = 0
    this.stopped = false
    this.port.onmessage = () => {
      this.stopped = true
      if (this.started) this.emit('manual')
      this.port.postMessage({event:'stopped'})
    }
  }

  emit(reason) {
    const end = Math.min(this.count, this.last + 3200)
    const audio = this.audio.slice(0, end)
    if (audio.length >= 3200) this.port.postMessage({event:reason, audio}, [audio.buffer])
    this.count = this.last = this.voiced = 0
    this.started = false
  }

  process(inputs) {
    if (this.stopped) return false
    const frame = inputs[0][0]
    if (!frame) return true
    let power = 0
    for (const x of frame) {
      this.audio[this.count++] = Math.round(Math.max(-1,Math.min(1,x))*32767)
      this.peak = Math.max(this.peak, Math.abs(x))
      power += x*x
    }
    if (++this.frames % 10 === 0) {
      this.port.postMessage({event:'level', peak:this.peak})
      this.peak = 0
    }
    if (Math.sqrt(power/frame.length) > .009) {
      this.last = this.count
      this.voiced += frame.length
      if (!this.started && this.voiced >= 1536) {
        this.started = true
        this.port.postMessage({event:'onset'})
      }
    } else if (!this.started) {
      this.voiced = Math.max(0, this.voiced-frame.length)
    }
    if (!this.started && this.count >= 7680) {
      this.audio.copyWithin(0, this.count-3840, this.count)
      this.count = 3840
      this.last = 0
    }
    if (this.started) {
      const quiet = this.count - this.last
      if (quiet >= 19200 || (this.count >= 128000 && quiet >= 9600)) this.emit('pause')
      else if (this.count >= this.audio.length) this.emit('limit')
    }
    return true
  }
}
registerProcessor('continuous', ContinuousRecorder)

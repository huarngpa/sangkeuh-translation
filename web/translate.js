const button = document.querySelector('#record')
const message = document.querySelector('#status')
const result = document.querySelector('section')
const bars = Array.from({length: 33}, () =>
  document.querySelector('#wave').appendChild(document.createElement('i')))
let active

function wave(level = 0) {
  bars.forEach((bar, index) => {
    const shape = Math.sin(Math.PI * index / 32) ** 2
    bar.style.height = 4 + shape * (0.25 + 0.75 * Math.sin(index * 1.9) ** 2) *
      (16 + level * 60) + 'px'
  })
}
wave()

function state(text, label, disabled = false) {
  message.textContent = text
  button.querySelector('span').textContent = label
  button.disabled = disabled
}

async function send(path, body) {
  const response = await fetch(path, {
    method: 'POST',
    headers: {'X-Studio':'1','X-Provider':displayedProvider, 'Content-Type':path === '/speech' ? 'application/octet-stream' : 'application/json'},
    body, signal: AbortSignal.timeout(90000)
  })
  const data = await response.json()
  if (response.status === 422) throw Error('Couldn’t translate that. Try a shorter phrase.')
  if (!response.ok) throw Error(data.detail)
  return data.text
}

function release(session) {
  clearTimeout(session.timer)
  if (session.node) session.node.port.onmessage = null
  session.stream?.getTracks().forEach(track => track.stop())
  session.context?.close()
  active = null
  document.body.classList.remove('listening')
  wave()
}

async function finish(session, error) {
  if (active !== session) return
  release(session)
  if (error || !session.started) {
    state(error || 'No speech detected. Try speaking closer to the microphone.', 'Try again')
    return
  }
  state('Recognizing Falam…', 'Working…', true)
  try {
    const end = Math.min(session.count, session.lastVoice + 3200)
    const falam = await send('/speech', session.audio.slice(0, end))
    if (!falam) throw Error('No words recognized. Try speaking a little more clearly.')
    state('Translating to English…', 'Working…', true)
    const english = await send('/translate', JSON.stringify({text:falam}))
    document.querySelector('#english').textContent = english
    document.querySelector('#falam').textContent = falam
    result.hidden = false
    state('Translation ready', 'Record again')
  } catch (err) {
    state(err.name === 'TimeoutError' ? 'Translation timed out. Please retry.' : err.message, 'Try again')
  }
}

// Recorder sends 16 kHz mono frames and separate peak readings.
function capture(session, frame) {
  if (session !== active || typeof frame === 'number') return
  let energy = 0
  for (const sample of frame) {
    if (session.count === session.audio.length) break
    session.audio[session.count++] = Math.round(Math.max(-1, Math.min(1, sample)) * 32767)
    energy += sample * sample
  }
  const rms = Math.sqrt(energy / frame.length)
  if (session.count % 1024 === 0) wave(Math.min(1, rms * 18))
  if (rms > 0.009) {
    session.voiced += frame.length
    session.lastVoice = session.count
    if (!session.started && session.voiced >= 1600) {
      session.started = true
      message.textContent = 'Listening… Pause when you’re done.'
    }
  } else if (!session.started) {
    session.voiced = Math.max(0, session.voiced - frame.length)
  }
  // Allow a brief pause within the phrase and trim trailing silence.
  if (session.count >= session.audio.length ||
      (session.started && session.count - session.lastVoice >= 16000)) finish(session)
}

async function start() {
  result.hidden = true
  const session = active = {audio:new Int16Array(160000), count:0, voiced:0, lastVoice:0}
  state('Allow microphone access if prompted.', 'Starting…', true)
  session.timer = setTimeout(() => finish(session, 'Microphone setup timed out. Check browser permissions.'), 30000)
  try {
    session.context = new AudioContext({sampleRate:16000})
    await session.context.resume()
    await session.context.audioWorklet.addModule('/web/recorder.js')
    if (session !== active) return
    const stream = await navigator.mediaDevices.getUserMedia({audio:{channelCount:1}})
    if (session !== active) return stream.getTracks().forEach(track => track.stop())
    session.stream = stream
    stream.getAudioTracks()[0].onended = () => finish(session, 'Microphone disconnected. Please reconnect it.')
    session.node = new AudioWorkletNode(session.context, 'recorder')
    session.node.port.onmessage = ({data}) => capture(session, data)
    session.context.createMediaStreamSource(stream).connect(session.node).connect(session.context.destination)
    session.node.port.postMessage(true)
    clearTimeout(session.timer)
    session.timer = setTimeout(() => finish(session), 10000)
    document.body.classList.add('listening')
    state('Listening… Speak a short phrase in Falam.', 'Stop')
  } catch (err) {
    finish(session, err.name === 'NotAllowedError' ? 'Allow microphone access in your browser, then retry.' :
      'Couldn’t start the microphone. Check your input device and try Chrome.')
  }
}

button.onclick = () => active ? finish(active) : start()
window.addEventListener('pagehide', () => {
  if (active) {
    release(active)
    state('Record a short phrase. Pause to translate.', 'Record')
  }
})

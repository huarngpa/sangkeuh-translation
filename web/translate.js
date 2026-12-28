const engine = document.querySelector('#engine')
const title = document.querySelector('h1')
const normalTitle = title.cloneNode(true)
if (new URLSearchParams(location.search).get('compare') === '1') engine.value = 'compare'
function configure() {
  const compare = engine.value === 'compare'
  document.body.classList.toggle('compare',compare)
  if (compare) title.textContent = 'Compare Falam transcripts'
  else title.replaceChildren(...normalTitle.cloneNode(true).childNodes)
  result.replaceChildren()
  result.hidden = true
  progress.textContent = ''
  document.querySelector('#trace').textContent = ''
  state(compare?'One recording, two local transcripts. No English translation.':
    'Press Record once. Keep speaking until you’re done.', 'Record')
}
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

const progress = document.querySelector('#progress')
const pending = s => s.audio.length + Number(s.recognizing) + s.jobs.length + s.translating + Number(!!s.group)
const elapsed = s => Math.round(performance.now() - s.begin)
const clock = ms => [Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60]
  .map(x=>String(x).padStart(2,'0')).join(':')

function report(s, event, segment = s.seq, samples = 0) {
  fetch('/diagnostics', {
    method:'POST', keepalive:true,
    headers:{'X-Studio':'1','X-Trace':s.trace,'Content-Type':'application/json'},
    body:JSON.stringify({event, segment, pending:pending(s), elapsed_ms:elapsed(s),
      captured_ms:Math.round(samples/16), peak_db:Math.round(20*Math.log10(Math.min(1,Math.max(.00001,s.peak))))})
  }).catch(()=>{})
}

async function send(s, id, path, body, recognizer = s.engine || "omni") {
  const response = await fetch(path, {
    method:'POST', headers:{'X-Studio':'1','X-Trace':s.trace,'X-Segment':String(id),'X-Recognizer':recognizer,'X-Compare':s.engine==='compare'?'1':'0',
      'X-Provider':s.provider,'Content-Type':path==='/speech'?'application/octet-stream':'application/json'},
    body, signal:AbortSignal.timeout(90000)
  })
  const data = await response.json()
  if (!response.ok) {
    const error = Error(typeof data.detail==='string'?data.detail:'Invalid phrase length.')
    error.canRevise = response.status === 422 && typeof data.detail === 'string'
    throw error
  }
  return data.text
}

function update(s) {
  if (active !== s) return
  const count = pending(s)
  progress.textContent = clock(s.duration ?? elapsed(s)) + ' · ' + s.seq + ' segments · ' + count +
    ' pending' + (s.gaps?' · '+s.gaps+' missed':'')
  if (s.closed && !count) {
    active = null
    engine.disabled = false
    state(s.failure || (s.seq?'Session complete':'No speech detected.'), 'Record again')
  }
}

function render(change) {
  const follow = result.scrollHeight - result.scrollTop - result.clientHeight < 60
  change()
  if (follow) result.scrollTop = result.scrollHeight
}

function row(s) {
  const article = document.createElement('article')
  const stamp = document.createElement('small')
  stamp.textContent = clock(elapsed(s))+' · '+s.seq
  const source = document.createElement('p')
  const target = document.createElement('p')
  source.className = 'falam'
  target.className = 'english pending'
  source.textContent = 'Recognizing Falam…'
  if (s.engine === 'compare') {
    article.className = 'pair'
    source.textContent = 'Recognizing…'
    target.textContent = 'Waiting…'
    target.className = 'baseline'
  }
  article.append(stamp, source, target)
  render(()=>{
    result.hidden = false
    result.append(article)
    if (result.childElementCount > 100) result.firstElementChild.remove()
  })
  return {source,target,id:s.seq,stamp,article,at:elapsed(s)}
}

function missed(s, item, why, event) {
  s.gaps++
  if (!item.text) item.source.textContent = 'Speech unavailable'
  item.target.textContent = why
  item.target.className = 'english error'
  report(s,event,item.id)
}

// A failed fragment can be reinterpreted once when the next group arrives.
// Keep a single previous item. Never retry a provider outage or displace fresh work.
function revise(s, item) {
  if (!item.retryable || !item.next || s.jobs.length || s.translating >= 3) return
  item.retryable = false
  item.following = item.next
  item.target.className = 'english pending'
  item.target.textContent = 'Checking the next line…'
  s.gaps--
  s.jobs.push(item)
  pump(s)
}

function pump(s) {
  const parallel = s.provider==='ollama'?1:3
  while (s.jobs.length && s.translating < parallel) {
    const item = s.jobs.shift()
    s.translating++
    send(s,item.id,'/translate',JSON.stringify({text:item.text,context:item.context,following:item.following}))
      .then(english=>{
        render(()=>{
          item.target.textContent = english
          item.target.className = 'english'
        })
        report(s,'ready',item.id)
      })
      .catch(err=>{
        missed(s,item,err.message,err.name==='TimeoutError'?'timeout':'request_failed')
        item.retryable = err.canRevise && !item.following && s.provider==='openai' && s.contextLimit===5
      })
      .finally(()=>{
        s.translating--
        if (item.retryable) revise(s,item)
        pump(s)
        update(s)
      })
  }
}

// Keep recognition independent of translation. Wait briefly on short fragments,
// extending the wait only if another utterance is already being captured.
function flush(s) {
  const item = s.group
  if (!item) return
  clearTimeout(s.flushTimer)
  s.group = null
  item.context = s.history
  s.history = [...s.history,item.text].slice(-(s.contextLimit || 5))
  item.target.textContent = 'Translating…'
  if (s.jobs.length >= 12) missed(s,s.jobs.shift(),'Translation backlog. Skipped.','translation_drop')
  s.jobs.push(item)
  pump(s)
  if (s.previous && item.at - s.previous.endAt < 15000) {
    s.previous.next = item.text
    revise(s,s.previous)
  }
  s.previous = item
  update(s)
}

function addText(s, item) {
  const group = s.group
  if (group && (item.at-group.endAt-item.ms > 3500 ||
      group.ms+item.ms > 10000 || group.text.length+item.text.length+1 > 400)) flush(s)
  if (s.group) {
    group.text += ' '+item.text
    group.ms += item.ms
    group.endAt = item.at
    group.stamp.textContent = clock(group.at)+' · '+group.id+'–'+item.id
    item.article.remove()
  } else {
    item.endAt = item.at
    s.group = item
  }
  const line = s.group
  line.source.textContent = line.text
  line.target.textContent = 'Listening for the rest…'
  clearTimeout(s.flushTimer)
  if (line.ms >= 4000 || (s.closed && !s.audio.length)) return flush(s)
  const deadline = line.at + 10000
  function checkPause() {
    const remaining = deadline-elapsed(s)
    if (remaining > 0 && (s.speaking || s.recognizing || s.audio.length)) {
      s.flushTimer = setTimeout(checkPause,Math.min(remaining,250))
    } else flush(s)
  }
  s.flushTimer = setTimeout(checkPause,Math.max(0,Math.min(1800,deadline-elapsed(s))))
}

function breakContext(s) {
  flush(s)
  s.history = []
  s.previous = null
}

async function compareModels(s,item) {
  let failed = false
  for (const [name,cell] of [['omni',item.source],['mms',item.target]]) {
    cell.textContent = 'Recognizing…'
    try {
      const text = await send(s,item.id,'/speech',item.audio,name)
      render(()=>{ cell.textContent = text || 'No words recognized.' })
      if (!text) failed = true
    } catch (error) {
      cell.textContent = error.message
      failed = true
    }
  }
  delete item.audio
  if (failed) s.gaps++
  report(s,failed?'request_failed':'ready',item.id)
}

async function recognize(s) {
  if (s.recognizing) return
  s.recognizing = true
  while (s.audio.length) {
    const item = s.audio.shift()
    if (s.engine === 'compare') {
      await compareModels(s,item)
      continue
    }
    if (item.id !== s.last+1) breakContext(s)
    try {
      item.text = await send(s,item.id,'/speech',item.audio)
      delete item.audio
      if (!item.text) {
        breakContext(s)
        missed(s,item,'No words recognized.','no_words')
        continue
      }
      render(()=>addText(s,item))
      s.last = item.id
    } catch (err) {
      breakContext(s)
      missed(s,item,err.message,err.name==='TimeoutError'?'timeout':'request_failed')
    }
  }
  s.recognizing = false
  if (s.closed) flush(s)
  update(s)
}

function receive(s, data) {
  if (active !== s || s.closed) return
  if (data.event==='stopped') return release(s)
  if (data.event==='onset') {s.speaking = true; return}
  if (data.event==='level') {
    s.peak = Math.max(s.peak,data.peak)
    wave(Math.min(1,data.peak*5))
    return
  }
  s.speaking = false
  s.seq++
  const item = row(s)
  item.audio = data.audio
  item.ms = data.audio.length/16
  if (s.audio.length >= 12) missed(s,s.audio.shift(),'Recognition backlog. Skipped.','audio_drop')
  s.audio.push(item)
  report(s,data.event,item.id,data.audio.length)
  s.peak = 0
  recognize(s)
  update(s)
}

function release(s) {
  if (s.closed) return
  s.closed = true
  if (!s.recognizing) flush(s)
  s.duration = elapsed(s)
  clearTimeout(s.timer)
  clearInterval(s.tick)
  if (s.node) s.node.port.onmessage = null
  s.stream?.getTracks().forEach(track=>track.stop())
  s.ctx?.close()
  s.wake?.release().catch(()=>{})
  document.body.classList.remove('listening')
  wave()
  report(s,'stopped')
  state('Microphone off. Finishing pending lines…','Finishing…',true)
  update(s)
}

function stop(s, reason='manual', error='') {
  if (s.stopping || s.closed) return
  s.stopping = true
  s.failure = error
  if (reason !== 'manual') report(s,reason)
  clearTimeout(s.timer)
  if (!s.node || s.ctx.state!=='running') return release(s)
  button.disabled = true
  s.node.port.postMessage('flush')
  s.timer = setTimeout(()=>release(s),1000)
}

async function keepAwake(s) {
  if (!navigator.wakeLock || document.hidden || s.closed) return
  try {
    const lock = await navigator.wakeLock.request('screen')
    if (s.closed) await lock.release()
    else s.wake = lock
  } catch { /* Wake lock is optional. */ }
}

async function start() {
  if (displayedProvider==='unavailable') return state('Check the server connection and reload.','Retry')
  engine.disabled = true
  const s = active = {engine:engine.value,trace:crypto.randomUUID().replaceAll('-','').slice(0,16),
    provider:displayedProvider, contextLimit:providerContext, begin:performance.now(), seq:0, peak:0, last:0, history:[],
    jobs:[], audio:[], recognizing:false, translating:0, gaps:0}
  result.replaceChildren()
  result.hidden = true
  document.querySelector('#trace').textContent = ' · Session '+s.trace.slice(0,8)
  report(s,'start')
  state('Allow microphone access if prompted.','Starting…',true)
  s.timer = setTimeout(()=>stop(s,'mic_timeout','Microphone setup timed out.'),30000)
  try {
    s.ctx = new AudioContext({sampleRate:16000})
    await s.ctx.resume()
    await s.ctx.audioWorklet.addModule('/web/continuous.js')
    if (s.closed) return
    const stream = await navigator.mediaDevices.getUserMedia({audio:{channelCount:1}})
    if (s.closed) return stream.getTracks().forEach(track=>track.stop())
    s.stream = stream
    stream.getAudioTracks()[0].onended = ()=>stop(s,'disconnected','Microphone disconnected.')
    s.node = new AudioWorkletNode(s.ctx,'continuous')
    s.node.port.onmessage = ({data})=>receive(s,data)
    s.node.onprocessorerror = ()=>stop(s,'mic_error','Audio processing stopped.')
    s.ctx.createMediaStreamSource(stream).connect(s.node).connect(s.ctx.destination)
    clearTimeout(s.timer)
    document.body.classList.add('listening','session')
    report(s,'listening')
    state(s.engine==='compare'?'Listening · Comparing both models locally':'Listening continuously · Falam above English','Stop')
    update(s)
    keepAwake(s)
    let ticks = 0
    s.tick = setInterval(()=>{
      update(s)
      if (++ticks%30===0) report(s,'heartbeat')
      if (s.ctx.state!=='running') stop(s,'suspended','Audio was interrupted. Please restart.')
    },1000)
  } catch (err) {
    if (err.name==='NotAllowedError') stop(s,'permission_denied','Allow microphone access in your browser, then retry.')
    else stop(s,'mic_error','Couldn’t start the microphone. Check your device and try Chrome.')
  }
}

engine.onchange = configure
configure()
button.onclick = ()=>active?stop(active):start()
document.addEventListener('visibilitychange',()=>{if(active && !document.hidden)keepAwake(active)})
window.addEventListener('pagehide',()=>{
  if (active) {
    report(active,'cancelled')
    clearTimeout(active.flushTimer)
    active.group = null
    active.audio.length = active.jobs.length = 0
    release(active)
  }
})

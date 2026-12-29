const $ = id=>document.getElementById(id)
const player = document.querySelector('audio')
const record = $('record')
const notify = text=>$('notice').textContent=text
let session, current

$('rules').value=vocabulary.read()
$('apply').onclick=()=>{
  try {
    vocabulary.save($('rules').value)
    $('feedback').textContent='Saved for new live captions.'
  } catch (e) { $('feedback').textContent=e.message }
}

function wav(samples) {
  const bytes = new Uint8Array(44+samples.byteLength)
  const view = new DataView(bytes.buffer)
  const tag = (pos,name)=>bytes.set(new TextEncoder().encode(name),pos)
  tag(0,'RIFF')
  view.setUint32(4,bytes.length-8,true)
  tag(8,'WAVEfmt ')
  view.setUint32(16,16,true)
  view.setUint16(20,1,true)
  view.setUint16(22,1,true)
  view.setUint32(24,16000,true)
  view.setUint32(28,32000,true)
  view.setUint16(32,2,true)
  view.setUint16(34,16,true)
  tag(36,'data')
  view.setUint32(40,samples.byteLength,true)
  bytes.set(new Uint8Array(samples.buffer,samples.byteOffset,samples.byteLength),44)
  return bytes
}

function enable(){
  record.disabled=!$('consent').checked || !!current
  $('save').disabled=!current || !$('permission').checked || !$('reference').value.trim() ||
    !/^[a-zA-Z0-9_-]{1,32}$/.test($('speaker').value)
}
for(const id of ['consent','permission','reference','speaker']) $(id).oninput=enable
$('discard').onclick=()=>{
  current?.controller.abort()
  current=null
  player.pause()
  URL.revokeObjectURL(player.src)
  player.removeAttribute('src')
  $('clip').hidden=true
  $('reference').value=''
  $('saved').textContent=$('omni').textContent=$('auto').textContent=''
  $('permission').checked=false
  notify('')
  enable()
}
$('save').onclick=()=>{
  const bytes=wav(current.samples)
  let binary=''
  for(let offset=0;offset<bytes.length;offset+=8192)
    binary+=String.fromCharCode(...bytes.subarray(offset,offset+8192))
  const data={id:current.id, speaker:$('speaker').value, reference:$('reference').value.trim().normalize('NFC'),
    hypotheses:current.outputs, permission:'local-training-and-evaluation', wav_base64:btoa(binary)}
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
  link.download='sangkeuh-clip-'+current.id+'.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),3000)
  $('saved').textContent='Download requested. Store this file outside the project.'
}

async function finish(s, error){
  if(session!==s)return
  session=null
  clearTimeout(s.timer)
  if(s.node)s.node.port.onmessage=null
  s.stream?.getTracks().forEach(t=>t.stop())
  s.ctx?.close()
  record.textContent='Record'
  $('consent').disabled=false
  if(error || s.count<3200){
    notify(error || 'Try a longer sentence.')
    enable()
    return
  }
  const clip=current={samples:s.audio.slice(0,s.count),id:crypto.randomUUID(),controller:new AbortController(),outputs:{}}
  player.src=URL.createObjectURL(new Blob([wav(clip.samples)],{type:'audio/wav'}))
  $('clip').hidden=false
  enable()
  notify('Checking both language settings locally…')
  for(const mode of ['omni','auto']){
    if(current!==clip)return
    $(mode).textContent='Recognizing…'
    try {
      const res=await fetch('/speech',{method:'POST',body:clip.samples,
        headers:{'X-Studio':'1','X-Recognizer':mode,'X-Trace':clip.id.replaceAll('-','').slice(0,16)},
        signal:AbortSignal.any([clip.controller.signal,AbortSignal.timeout(90000)])})
      const data=await res.json()
      if(current!==clip)return
      if(!res.ok)throw Error()
      clip.outputs[mode]=data.text
      $(mode).textContent=data.text || 'No words recognized.'
    } catch {
      if(current===clip)$(mode).textContent='Recognition unavailable.'
    }
  }
  if(current===clip)notify('Listen and check each spelling. Discard to record another sentence.')
}

record.onclick=async()=>{
  if(session)return finish(session)
  const s=session={audio:new Int16Array(160000),count:0}
  record.disabled=$('consent').disabled=true
  notify('Allow microphone access if prompted.')
  s.timer=setTimeout(()=>finish(s,'Microphone setup timed out.'),30000)
  try {
    s.ctx=new AudioContext({sampleRate:16000})
    await s.ctx.resume()
    await s.ctx.audioWorklet.addModule('/web/recorder.js')
    if(session!==s)return
    const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1}})
    if(session!==s)return stream.getTracks().forEach(t=>t.stop())
    s.stream=stream
    stream.getAudioTracks()[0].onended=()=>finish(s,'Microphone disconnected.')
    s.node=new AudioWorkletNode(s.ctx,'recorder')
    s.node.port.onmessage=({data})=>{
      if(typeof data==='number'||session!==s)return
      for(const x of data){
        if(s.count===s.audio.length)break
        s.audio[s.count++]=Math.round(32767*Math.max(-1,Math.min(1,x)))
      }
      if(s.count===s.audio.length)finish(s)
    }
    s.ctx.createMediaStreamSource(stream).connect(s.node).connect(s.ctx.destination)
    s.node.port.postMessage(true)
    clearTimeout(s.timer)
    s.timer=setTimeout(()=>finish(s),10000)
    record.disabled=false
    record.textContent='Stop'
    notify('Recording…')
  } catch {finish(s,'Check microphone permissions and try again.')}
}
window.addEventListener('pagehide',()=>{
  if(session)finish(session,'Cancelled')
  if(current)$('discard').click()
})

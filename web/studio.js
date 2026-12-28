const $=id=>document.getElementById(id)
const source=$('source'), draft=$('draft'), device=$('device'), record=$('record')
const notice=text=>$('notice').textContent=text
let stream, context, node, chunks, timer, busy=false, revision=0

async function post(path,body){
  const binary=body instanceof Int16Array
  const response=await fetch('/'+path,{
    method:'POST',headers:{'X-Studio':'1','X-Provider':displayedProvider,'Content-Type':binary?'application/octet-stream':'application/json'},
    body:binary?body:JSON.stringify({text:body})
  })
  const data=await response.json()
  if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:'Request failed.')
  return data.text
}

window.addEventListener('message',event=>{
  if(event.source!==document.querySelector('iframe').contentWindow || event.origin!==location.origin)return
  $('state').textContent=event.data.offline?'Disconnected':event.data.live?'● Live':'Blank'
  $('state').classList.toggle('live',!!event.data.live)
})
$('sample').onclick=()=>{
  revision++
  draft.value='Welcome, everyone. Thank you for joining us today.'
}
source.oninput=()=>{
  revision++
  draft.value=''
}
draft.oninput=()=>revision++
async function publish(text){
  try{
    await post('caption',text)
    $('output').textContent=text?'Sent live for 10 seconds.':'Screen cleared.'
  }catch{
    $('output').textContent='Cannot reach display server. Check the audience screen.'
  }
}
$('take').onclick=()=>draft.value.trim()?publish(draft.value.trim()):$('output').textContent='Enter an English caption first.'
$('clear').onclick=()=>publish('')
document.onkeydown=e=>{if(e.key==='Escape')$('clear').click()}

function controls(){
  record.disabled=!stream||busy
  $('translate').disabled=busy||!!chunks
  record.textContent=chunks?'Stop & transcribe':'Record phrase'
}
async function infer(audio){
  if(!audio&&!source.value.trim())return notice('Enter a Falam phrase first.')
  const current=++revision
  busy=true
  controls()
  draft.value=''
  try{
    if(audio){
      source.value=''
      notice('Transcribing Falam… First use may take a minute.')
      const text=await post('speech',audio)
      if(current!==revision)return
      if(!text)return notice('No words recognized. Check the signal and try again.')
      source.value=text
    }
    notice('Drafting English…')
    const text=await post('translate',source.value.trim())
    if(current===revision){
      draft.value=text
      notice('Experimental draft. Check both languages before sending live.')
    }
  }catch(error){
    if(current===revision)notice(error.message)
  }finally{
    if(current!==revision)notice('Kept your edits. Draft again when ready.')
    busy=false
    controls()
  }
}
$('translate').onclick=()=>infer()
function stop(){
  clearTimeout(timer)
  chunks=null
  if(node)node.port.onmessage=null
  stream?.getTracks().forEach(track=>track.stop())
  context?.close()
  stream=context=node=null
  $('mic').textContent='Enable audio'
  $('signal').textContent='Mic off'
  document.querySelector('i').style.width='0'
  controls()
}
async function connect(){
  $('mic').disabled=device.disabled=true
  try{
    notice("Waiting for microphone access…")
    const request=navigator.mediaDevices.getUserMedia({audio:{
      deviceId:device.value?{exact:device.value}:undefined,
      echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1
    }})
    let expired=false
    let deadline
    try{
      stream=await Promise.race([request,new Promise((_,reject)=>{
        deadline=setTimeout(()=>{
          expired=true
          reject(Error('Permission timed out.'))
        },20000)
      })])
    }finally{
      clearTimeout(deadline)
      if(expired)request.then(s=>s.getTracks().forEach(t=>t.stop())).catch(()=>{})
    }
    const track=stream.getAudioTracks()[0]
    context=new AudioContext({sampleRate:16000})
    notice("Starting audio context…")
    await context.resume()
    notice("Loading audio processor…")
    await context.audioWorklet.addModule('/web/recorder.js')
    node=new AudioWorkletNode(context,'recorder')
    context.createMediaStreamSource(stream).connect(node).connect(context.destination)
    node.port.onmessage=({data})=>{
      if(typeof data!=='number'){
        if(chunks)chunks.push(data)
        return
      }
      const db=Math.round(20*Math.log10(Math.max(data,0.00001)))
      const bar=document.querySelector('i')
      bar.style.width=Math.max(0,100+db*100/60)+'%'
      bar.style.background=data>=.99?'#ff846b':''
      $('signal').textContent=data>=.99?'Clipping':db+' dBFS'
    }
    notice("Checking devices…")
    const inputs=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput')
    device.replaceChildren(...inputs.map(d=>new Option(d.label,d.deviceId)))
    device.value=track.getSettings().deviceId||inputs[0]?.deviceId
    track.onended=()=>{stop();notice('Input disconnected. Reconnect and enable audio.')}
    $('mic').textContent='Disable audio'
    notice('Ready. Record one short phrase, then stop to translate.')
    controls()
  }catch(error){
    stop()
    notice('Audio unavailable. Check microphone permission and input. '+error.message)
  }finally{
    $('mic').disabled=device.disabled=false
  }
}
$('mic').onclick=()=>stream?stop():connect()
device.onchange=()=>{if(stream){stop();connect()}}
record.onclick=()=>{
  if(!chunks){
    chunks=[]
    node.port.postMessage(true)
    notice('Recording… Stops automatically at 10 seconds.')
    timer=setTimeout(()=>record.click(),10000)
    controls()
    return
  }
  clearTimeout(timer)
  node.port.postMessage(false)
  const pcm=new Int16Array(Math.min(160000,chunks.reduce((n,c)=>n+c.length,0)))
  let i=0
  for(const chunk of chunks)for(const x of chunk)pcm[i++]=Math.round(Math.max(-1,Math.min(1,x))*32767)
  chunks=null
  controls()
  if(pcm.length<3200)return notice('Phrase too short. Try again.')
  if(!pcm.some(x=>Math.abs(x)>100))return notice('No signal. Check the selected input.')
  infer(pcm)
}

class Recorder extends AudioWorkletProcessor {
  constructor(){
    super()
    this.recording=false
    this.peak=0
    this.port.onmessage=({data})=>{this.recording=data}
  }
  process(inputs){
    const channel=inputs[0][0]
    if(channel){
      for(const sample of channel)this.peak=Math.max(this.peak,Math.abs(sample))
      if(this.recording)this.port.postMessage(channel)
      if(currentFrame%1024===0){
        this.port.postMessage(this.peak)
        this.peak=0
      }
    }
    return true
  }
}
registerProcessor('recorder',Recorder)

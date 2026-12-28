// Run the actual worklet at accelerated speed without a browser or microphone.
const assert = require('node:assert/strict')
const sizes = []
global.AudioWorkletProcessor = class {
  constructor() {
    this.port = {postMessage: data=>{
      if (data.audio) sizes.push(data.audio.length)
    }}
  }
}
let recorder
global.registerProcessor = (_, Recorder)=>{recorder = new Recorder()}
require('./web/continuous.js')
const voice = [[new Float32Array(128).fill(.2)]]
const silence = [[new Float32Array(128)]]
const feed = (input, frames)=>{
  for (let i=0;i<frames;i++) recorder.process(input)
}
feed(silence,125*60)
assert.equal(sizes.length,0)
feed(voice,125)
feed(silence,90)
assert.equal(sizes.length,0)
feed(voice,125)
feed(silence,155)
assert.equal(sizes.length,1)
feed(voice,125)
recorder.port.onmessage()
assert.equal(sizes.length,2)
recorder = new recorder.constructor()
sizes.length = 0
feed(voice,125*3600*3)
assert.equal(sizes.length,1080)
assert.ok(sizes.every(n=>n===160000))
console.log('Silence, pause, stop flush and three simulated hours of uninterrupted audio passed.')

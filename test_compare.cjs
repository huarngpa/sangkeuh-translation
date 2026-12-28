// Optional live local test. Pass a path to an authorized recording at least 4s long.
const {chromium} = require('playwright')
const fs = require('node:fs')
const assert = require('node:assert/strict')
;(async()=>{
  const browser = await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']})
  try {
    const page = await browser.newPage()
    const calls = []
    let translationRequests = 0
    await page.route('**/translate',route=>{translationRequests++;return route.abort()})
    page.on('request',req=>{
      if (req.url().endsWith('/speech')) calls.push([req.headers()['x-recognizer'],req.postDataBuffer()])
    })
    await page.goto('http://127.0.0.1:8766/?compare=1')
    await page.waitForFunction(()=>displayedProvider==='openai')
    await page.evaluate(async ({data,start})=>{
      const ctx=new AudioContext()
      const buffer=await ctx.decodeAudioData(Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer)
      navigator.mediaDevices.getUserMedia=async()=>{
        const sink=ctx.createMediaStreamDestination()
        const src=ctx.createBufferSource()
        src.buffer=buffer
        src.connect(sink)
        src.start(ctx.currentTime+.3,start,3.4)
        return sink.stream
      }
    },{data:fs.readFileSync(process.argv[2]).toString('base64'),start:Number(process.argv[3]||0)})
    await page.click('#record')
    await page.waitForTimeout(4200)
    await page.click('#record')
    await page.waitForFunction(()=>document.querySelector('#record').innerText==='Record again',null,{timeout:180000})
    assert.equal(translationRequests,0)
    assert.deepEqual(calls.map(c=>c[0]),['omni','mms'])
    assert.ok(calls[0][1].equals(calls[1][1]))
    for (const cell of ['.falam','.baseline']) {
      const line=await page.locator(cell).innerText()
      assert.ok(line.length && !line.includes('failed') && !line.includes('No words'))
    }
    assert.equal(await page.locator('#engine').isEnabled(),true)
    console.log('Comparison passed with identical audio and zero translation requests.')
  } finally { await browser.close() }
})()

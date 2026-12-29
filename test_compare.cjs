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
    await page.locator('#consent').check()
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
    await page.waitForFunction(()=>document.querySelector('#record').innerText==='Stop')
    await page.waitForTimeout(4200)
    await page.click('#record')
    await page.waitForFunction(()=>document.querySelector('#notice').innerText.includes('Listen and check'),null,{timeout:180000})
    assert.equal(translationRequests,0)
    assert.deepEqual(calls.map(c=>c[0]),['omni','auto'])
    assert.ok(calls[0][1].equals(calls[1][1]))
    for (const cell of ['#omni','#auto']) {
      const line=await page.locator(cell).innerText()
      assert.ok(line.length && !line.includes('unavailable') && !line.includes('No words'))
    }
    assert.equal(await page.isDisabled('#save'),true)
    await page.fill('#reference','Synthetic test reference')
    await page.fill('#speaker','spk-01')
    await page.check('#permission')
    const downloaded=page.waitForEvent('download')
    await page.click('#save')
    const file=await downloaded
    const saved=JSON.parse(fs.readFileSync(await file.path()))
    assert.equal(saved.reference,'Synthetic test reference')
    assert.ok(Buffer.from(saved.wav_base64,'base64').subarray(44).equals(calls[0][1]))
    await file.delete()
    await page.click('#discard')
    assert.equal(await page.locator('#record').isEnabled(),true)
    await page.fill('#rules','test word => ṭest')
    await page.click('#apply')
    assert.equal(await page.evaluate(()=>vocabulary.apply('test word, test words t\u0323 o ò')),'ṭest, test words ṭ o ò')
    console.log('One model, identical audio, no translation, private export, discard and spelling rules passed.')
  } finally { await browser.close() }
})()
